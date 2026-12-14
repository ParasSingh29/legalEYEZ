import email
from email import policy
import math
import re
from typing import Any, Dict, List, Tuple
import cv2
import pymupdf
import numpy as np

_ocr_engine: Any = None


def _get_ocr_engine() -> Any:
    global _ocr_engine
    if _ocr_engine is None:
        from rapidocr_onnxruntime import RapidOCR
        _ocr_engine = RapidOCR()
    return _ocr_engine


def _preprocess_image_volatile(image_bytes: bytes) -> Tuple[np.ndarray, Dict[str, Any]]:
    """
    Section 3.2 Image Preprocessing:
    Decodes PNG/JPEG in volatile memory, applies histogram equalization to normalize
    lighting, and deskews tilted scans before layout-aware OCR.
    """
    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Unable to decode image file.")

    # Histogram equalization on luminance channel (YCrCb)
    ycrcb = cv2.cvtColor(img, cv2.COLOR_BGR2YCrCb)
    ycrcb[:, :, 0] = cv2.equalizeHist(ycrcb[:, :, 0])
    equalized = cv2.cvtColor(ycrcb, cv2.COLOR_YCrCb2BGR)

    # Estimate skew angle from foreground ink coordinates
    gray = cv2.cvtColor(equalized, cv2.COLOR_BGR2GRAY)
    thresh = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY_INV | cv2.THRESH_OTSU)[1]
    coords = np.column_stack(np.where(thresh > 0))
    skew_angle = 0.0
    if len(coords) > 100:
        rect = cv2.minAreaRect(coords)
        angle = rect[-1]
        if angle < -45:
            angle = -(90 + angle)
        else:
            angle = -angle
        if 0.5 <= abs(angle) <= 25.0:
            skew_angle = float(angle)
            h, w = equalized.shape[:2]
            center = (w // 2, h // 2)
            rot_mat = cv2.getRotationMatrix2D(center, skew_angle, 1.0)
            equalized = cv2.warpAffine(
                equalized,
                rot_mat,
                (w, h),
                flags=cv2.INTER_CUBIC,
                borderMode=cv2.BORDER_REPLICATE,
            )

    return equalized, {
        "histogram_equalized": True,
        "deskew_angle_deg": round(skew_angle, 2),
        "dimensions": [int(equalized.shape[1]), int(equalized.shape[0])],
    }


def _compute_layout_discrepancy(boxes: List[Tuple[float, float, float, float]], page_width: float) -> Tuple[float, bool]:
    """
    Estimates layout discrepancy D in [0, 1] and detects potential seal/logo regions
    from OCR/PDF bounding boxes (left-margin alignment consistency + height variance).
    """
    if len(boxes) < 3 or page_width <= 0:
        return 0.12, False

    left_margins = [b[0] / page_width for b in boxes]
    heights = [max(1.0, b[3] - b[1]) for b in boxes]

    # Check margin alignment dispersion around median margin
    med_left = float(np.median(left_margins))
    margin_dev = float(np.mean([abs(x - med_left) for x in left_margins]))

    med_h = float(np.median(heights))
    rel_h_std = float(np.std(heights) / max(1.0, med_h))

    discrepancy = min(0.85, max(0.03, 0.04 + margin_dev * 0.45 + max(0.0, rel_h_std - 0.35) * 0.25))

    # Seal/logo/signature blocks often appear in top or bottom quadrants with compact aspect
    has_header_or_footer_block = any(
        (b[2] - b[0]) < page_width * 0.45 for b in (boxes[:2] + boxes[-2:])
    )
    return round(discrepancy, 3), has_header_or_footer_block


def _run_ocr_on_image(img: np.ndarray) -> Dict[str, Any]:
    engine = _get_ocr_engine()
    result, _ = engine(img)
    if not result:
        return {
            "text": "",
            "text_extraction_confidence": 0.0,
            "layout_discrepancy": 0.35,
            "seal_present": False,
            "ocr_blocks": 0,
        }

    lines: List[str] = []
    confs: List[float] = []
    boxes: List[Tuple[float, float, float, float]] = []

    for item in result:
        box, text, conf = item[0], item[1], float(item[2])
        lines.append(str(text))
        confs.append(conf)
        xs = [pt[0] for pt in box]
        ys = [pt[1] for pt in box]
        boxes.append((min(xs), min(ys), max(xs), max(ys)))

    mean_conf = float(np.mean(confs)) if confs else 0.0
    discrepancy, seal_hint = _compute_layout_discrepancy(boxes, float(img.shape[1]))

    return {
        "text": "\n".join(lines),
        "text_extraction_confidence": round(mean_conf, 3),
        "layout_discrepancy": discrepancy,
        "seal_present": seal_hint,
        "ocr_blocks": len(lines),
    }


def parse_uploaded_correspondence(raw_bytes: bytes, filename: str) -> Dict[str, Any]:
    """
    Parses PNG/JPEG scans, PDFs, EML emails, or plain text strictly in volatile memory.
    Returns extracted text, layout discrepancy, OCR confidence, and email header metadata.
    """
    lower_name = filename.lower()
    metadata: Dict[str, Any] = {}

    if lower_name.endswith((".png", ".jpg", ".jpeg")):
        processed_img, preproc_info = _preprocess_image_volatile(raw_bytes)
        ocr_out = _run_ocr_on_image(processed_img)
        del processed_img
        metadata.update({
            "file_type": "image",
            "preprocessing": preproc_info,
            "text_extraction_confidence": ocr_out["text_extraction_confidence"],
            "layout_discrepancy": ocr_out["layout_discrepancy"],
            "seal_present": ocr_out["seal_present"],
            "ocr_blocks": ocr_out["ocr_blocks"],
        })
        return {"text": ocr_out["text"], "metadata": metadata}

    if lower_name.endswith(".pdf"):
        doc = pymupdf.open(stream=raw_bytes, filetype="pdf")
        try:
            texts: List[str] = []
            all_boxes: List[Tuple[float, float, float, float]] = []
            page_width = 595.0
            for page in doc[:5]:
                page_width = max(page_width, float(page.rect.width))
                blocks = page.get_text("blocks")
                for b in blocks:
                    if len(b) >= 5 and isinstance(b[4], str) and b[4].strip():
                        texts.append(b[4].strip())
                        all_boxes.append((float(b[0]), float(b[1]), float(b[2]), float(b[3])))

            extracted_text = "\n".join(texts).strip()
            if len(extracted_text) >= 25:
                discrepancy, seal_hint = _compute_layout_discrepancy(all_boxes, page_width)
                metadata.update({
                    "file_type": "pdf_text",
                    "text_extraction_confidence": 0.98,
                    "layout_discrepancy": discrepancy,
                    "seal_present": seal_hint,
                    "pages_parsed": len(doc),
                })
                return {"text": extracted_text, "metadata": metadata}

            # Fallback to OCR on rendered PDF page for scanned PDFs
            if len(doc) > 0:
                pix = doc[0].get_pixmap(dpi=180)
                png_bytes = pix.tobytes("png")
                processed_img, preproc_info = _preprocess_image_volatile(png_bytes)
                ocr_out = _run_ocr_on_image(processed_img)
                del processed_img, png_bytes
                metadata.update({
                    "file_type": "pdf_scanned_ocr",
                    "preprocessing": preproc_info,
                    "text_extraction_confidence": ocr_out["text_extraction_confidence"],
                    "layout_discrepancy": ocr_out["layout_discrepancy"],
                    "seal_present": ocr_out["seal_present"],
                    "pages_parsed": len(doc),
                })
                return {"text": ocr_out["text"], "metadata": metadata}
        finally:
            doc.close()

    if lower_name.endswith(".eml"):
        msg = email.message_from_bytes(raw_bytes, policy=policy.default)
        auth_results = str(msg.get("Authentication-Results", ""))
        from_hdr = str(msg.get("From", ""))
        subject_hdr = str(msg.get("Subject", ""))
        dkim_sig = str(msg.get("DKIM-Signature", ""))

        body_parts: List[str] = [f"From: {from_hdr}", f"Subject: {subject_hdr}"]
        if auth_results:
            body_parts.append(f"Authentication-Results: {auth_results}")
        if msg.is_multipart():
            for part in msg.walk():
                if part.get_content_type() == "text/plain":
                    body_parts.append(part.get_content())
        else:
            content = msg.get_content()
            if isinstance(content, str):
                body_parts.append(content)

        auth_lower = auth_results.lower()
        if "dmarc=fail" in auth_lower and "p=reject" in auth_lower:
            metadata["dmarc_result"] = "fail"
            metadata["dmarc_policy"] = "reject"
        if "dkim=pass" in auth_lower or ("s/mime" in str(msg.get_content_type()).lower() and dkim_sig):
            metadata["s_dkim"] = 1.0
        elif "dkim=fail" in auth_lower:
            metadata["s_dkim"] = 0.0

        metadata.update({
            "file_type": "email",
            "text_extraction_confidence": 1.0,
        })
        return {"text": "\n".join(body_parts), "metadata": metadata}

    # Plain text fallback
    text = raw_bytes.decode("utf-8", errors="replace")
    metadata.update({
        "file_type": "text",
        "text_extraction_confidence": 1.0,
    })
    return {"text": text, "metadata": metadata}
