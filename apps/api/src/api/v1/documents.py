from fastapi import APIRouter, Request, HTTPException
from pydantic import BaseModel
from src.services.scoring import compute_safety_score

router = APIRouter(prefix="/documents", tags=["documents"])

class DocumentCheckRequest(BaseModel):
    document_text: str
    filename: str = "uploaded_document.pdf"

@router.post("/check")
async def check_document(request: Request, payload: DocumentCheckRequest):
    """
    Analyzes document text, computes deterministic safety score, verdict band,
    breakdown, highlights, and recommended actions.
    """
    scoring_result = compute_safety_score(payload.document_text)

    # Generate mock highlights & actions based on score
    highlights = [
        {"start": 0, "end": 45, "risk": scoring_result["verdict_band"], "reason": "Claimed issuer / authority marker"}
    ]

    actions = [
        {"step": 1, "action": "Do not pay any money or share sensitive OTP/credentials.", "urgency": "High"},
        {"step": 2, "action": "Verify document authenticity through official government portals.", "urgency": "Medium"}
    ]

    return {
        "filename": payload.filename,
        "safety_score": scoring_result["safety_score"],
        "verdict_band": scoring_result["verdict_band"],
        "score_breakdown": scoring_result["breakdown"],
        "highlights": highlights,
        "actions": actions
    }
