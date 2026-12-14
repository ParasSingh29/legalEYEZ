import io
import cv2
import numpy as np
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw
from src.main import app
from src.services.document_parser import parse_uploaded_correspondence
from src.services.privacy import sanitize_pii
from src.services.rag import rag_index

client = TestClient(app)


def test_pii_sanitizer_strips_sensitive_fields():
    raw = (
        "My name is Rajesh Kumar. Call me at 9876543210 or email rajesh@example.com. "
        "I live at Flat 402 Sector 14 Noida and paid via card 4111-2222-3333-4444."
    )
    res = sanitize_pii(raw)
    assert "Rajesh Kumar" not in res["sanitized_text"]
    assert "9876543210" not in res["sanitized_text"]
    assert "rajesh@example.com" not in res["sanitized_text"]
    assert "4111-2222-3333-4444" not in res["sanitized_text"]
    assert "[REDACTED_NAME]" in res["sanitized_text"]
    assert "[REDACTED_PHONE]" in res["sanitized_text"]
    assert "[REDACTED_CARD]" in res["sanitized_text"]


def test_rag_retrieves_paper_scenarios():
    landlord_clauses = rag_index.retrieve("landlord withholding security deposit and threatening eviction")
    assert any("Transfer of Property" in c["act"] or "Tenancy" in c["act"] for c in landlord_clauses)

    wage_clauses = rag_index.retrieve("employer committing wage theft and unpaid salary")
    assert any("Wages" in c["act"] for c in wage_clauses)

    safety_clauses = rag_index.retrieve("workplace safety hazard injury in factory")
    assert any("Safety" in c["act"] or "Factories" in c["act"] for c in safety_clauses)


def test_image_preprocessing_and_ocr_pipeline():
    # Generate a clean synthetic notice PNG in volatile memory and tilt slightly
    img = Image.new("RGB", (900, 260), color=(245, 245, 245))
    draw = ImageDraw.Draw(img)
    draw.text((40, 40), "OFFICIAL NOTICE REF NO RTI/2026/8891", fill=(10, 10, 10))
    draw.text((40, 95), "Verify online at https://rtionline.gov.in", fill=(10, 10, 10))
    arr = cv2.cvtColor(np.array(img), cv2.COLOR_RGB2BGR)
    h, w = arr.shape[:2]
    rot = cv2.getRotationMatrix2D((w // 2, h // 2), 2.5, 1.0)
    tilted = cv2.warpAffine(arr, rot, (w, h), borderMode=cv2.BORDER_REPLICATE)
    ok, encoded = cv2.imencode(".png", tilted)
    assert ok

    parsed = parse_uploaded_correspondence(encoded.tobytes(), "notice_scan.png")
    assert parsed["metadata"]["preprocessing"]["histogram_equalized"] is True
    assert parsed["metadata"]["file_type"] == "image"
    assert parsed["metadata"]["text_extraction_confidence"] > 0.5


def test_fastapi_endpoints_end_to_end():
    h = client.get("/api/v1/health")
    assert h.status_code == 200
    assert h.json()["app"] == "LegalEYEZ API"
    assert h.json()["retention_policy"] == "volatile_ram_no_retention"

    triage = client.post(
        "/api/v1/instant-help/analyze",
        json={
            "query_text": "My name is Amit Verma, phone 9811122233. Landlord threatened lockout over unpaid deposit.",
            "language": "en",
            "consent_hosted_llm": False,
        },
    )
    assert triage.status_code == 200
    triage_data = triage.json()
    assert triage_data["emergency_flags"]["is_emergency"] is True
    assert triage_data["privacy"]["retention_policy"] == "volatile_ram_deleted"
    assert triage_data["privacy"]["hosted_llm_used"] is False
    assert "9811122233" not in triage_data["privacy"]["sanitized_query"]
    assert len(triage_data["applicable_laws"]) == 3

    # Upload an EML with DMARC reject failure -> hard block
    eml_bytes = (
        b"From: tax@fake-gov.com\r\n"
        b"Subject: Tax Notice\r\n"
        b"Authentication-Results: mx.mail; dkim=fail; dmarc=fail (p=reject)\r\n\r\n"
        b"Pay fine immediately."
    )
    upload = client.post(
        "/api/v1/documents/upload",
        files={"file": ("notice.eml", io.BytesIO(eml_bytes), "message/rfc822")},
    )
    assert upload.status_code == 200
    up_data = upload.json()
    assert up_data["is_hard_block"] == 1
    assert up_data["verdict_band"] == "Unsafe"
    assert up_data["safety_score"] == 0.0
