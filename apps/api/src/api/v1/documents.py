from typing import Any, Dict, List, Optional
from fastapi import APIRouter, File, HTTPException, Request, UploadFile
from pydantic import BaseModel
from src.services.document_parser import parse_uploaded_correspondence
from src.services.scoring import compute_safety_score

router = APIRouter(prefix="/documents", tags=["documents"])

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB
SUPPORTED_EXTENSIONS = (".png", ".jpg", ".jpeg", ".pdf", ".eml", ".txt")


class DocumentCheckRequest(BaseModel):
    document_text: str
    filename: str = "manual_input.txt"
    metadata: Optional[Dict[str, Any]] = None


def _build_actions(verdict_band: str, is_hard_block: int, text_confidence: float) -> List[Dict[str, Any]]:
    if verdict_band == "Unsafe":
        actions = [
            {
                "step": 1,
                "action": (
                    "Blocked by deterministic pre-check (threat hash, active payload, or DMARC p=reject failure)."
                    if is_hard_block == 1
                    else "Do not transfer money, scan QR codes, or share OTP/Aadhaar/PAN credentials."
                ),
                "urgency": "High",
            },
            {
                "step": 2,
                "action": (
                    "Confirm independently with the claimed issuing body using official contact numbers "
                    "or .gov.in portals—never use phone numbers or links printed inside this letter."
                ),
                "urgency": "High",
            },
            {
                "step": 3,
                "action": "If fraud is suspected or money was requested under threat, report at cybercrime.gov.in or dial 1930.",
                "urgency": "Medium",
            },
        ]
        return actions

    if verdict_band == "Suspicious":
        actions = [
            {
                "step": 1,
                "action": (
                    "Low OCR text-extraction confidence (< 0.50); re-upload a clearer scan or photograph before acting."
                    if text_confidence < 0.50
                    else "Treat this correspondence with caution and avoid paying or sharing PII until verified."
                ),
                "urgency": "High",
            },
            {
                "step": 2,
                "action": "Verify the reference/DIN/CNR number directly on e-Courts, Income Tax, or the issuing agency's official portal.",
                "urgency": "Medium",
            },
        ]
        return actions

    return [
        {
            "step": 1,
            "action": "No critical hazards or layout/authority failures detected—still confirm any payment or deadline via the issuing body's official portal.",
            "urgency": "Low",
        },
        {
            "step": 2,
            "action": "Note: A Safe rating indicates low heuristic risk, not cryptographic proof that a letter is genuine.",
            "urgency": "Low",
        },
    ]


def _format_response(filename: str, extracted_text: str, scoring_result: Dict[str, Any], parse_meta: Dict[str, Any]) -> Dict[str, Any]:
    verdict = scoring_result["verdict_band"]
    return {
        "filename": filename,
        "extracted_text": extracted_text,
        "safety_score": scoring_result["safety_score"],
        "verdict_band": verdict,
        "is_hard_block": scoring_result["is_hard_block"],
        "precheck_reasons": scoring_result["precheck_reasons"],
        "text_extraction_confidence": scoring_result["text_extraction_confidence"],
        "variables": scoring_result["variables"],
        "highlights": scoring_result["highlights"],
        "actions": _build_actions(
            verdict_band=verdict,
            is_hard_block=scoring_result["is_hard_block"],
            text_confidence=scoring_result["text_extraction_confidence"],
        ),
        "preprocessing": parse_meta.get("preprocessing"),
        "file_type": parse_meta.get("file_type", "text"),
        "retention_policy": "volatile_ram_deleted",
        "safe_notice": (
            "A Safe rating does not constitute legal proof that a document is genuine."
            if verdict == "Safe"
            else None
        ),
    }


@router.post("/check")
async def check_document(request: Request, payload: DocumentCheckRequest):
    """
    Service 2 (text/metadata path): deterministic pre-checks + Equations (1)-(12)
    scoring in volatile memory with zero retention.
    """
    if not payload.document_text.strip():
        raise HTTPException(status_code=400, detail="Please enter or upload document text to verify.")

    meta = payload.metadata or {}
    scoring_result = compute_safety_score(payload.document_text, metadata=meta)
    return _format_response(payload.filename, payload.document_text, scoring_result, meta)


@router.post("/upload")
async def upload_document(
    request: Request,
    file: UploadFile = File(...),
):
    """
    Service 2 (file upload path, Section 3.2 & 3.5):
    Accepts PNG, JPEG, PDF, EML, or TXT up to 10 MB; runs pre-checks, local deskew +
    histogram equalization + layout-aware OCR in volatile RAM, and deletes bytes immediately.
    """
    filename = file.filename or "uploaded_document"
    if not filename.lower().endswith(SUPPORTED_EXTENSIONS):
        raise HTTPException(
            status_code=400,
            detail="Unsupported file format. Accepted formats: PNG, JPEG, PDF, EML, TXT.",
        )

    raw_bytes = await file.read()
    try:
        if not raw_bytes:
            raise HTTPException(status_code=400, detail="Uploaded file is empty.")
        if len(raw_bytes) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="File exceeds 10 MB limit.")

        parsed = parse_uploaded_correspondence(raw_bytes, filename)
        scoring_result = compute_safety_score(
            parsed["text"],
            metadata=parsed["metadata"],
            raw_bytes=raw_bytes,
        )
        return _format_response(filename, parsed["text"], scoring_result, parsed["metadata"])
    finally:
        # Volatile memory no-retention guarantee
        del raw_bytes
