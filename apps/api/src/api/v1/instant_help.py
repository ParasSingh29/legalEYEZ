import time
from typing import Optional
from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel
from src.services.gis import find_nearest_authorities
from src.services.privacy import sanitize_pii
from src.services.rag import compose_action_plan, rag_index
from src.services.speech import transcribe_audio_volatile

router = APIRouter(prefix="/instant-help", tags=["instant-help"])

EMERGENCY_TERMS = [
    "attack", "accident", "suicide", "threat", "violence", "assault",
    "cyber crime", "fraud", "extortion", "lockout", "evict", "dhamki", "dhoka",
]


class InstantHelpRequest(BaseModel):
    query_text: str
    language: str = "en"
    consent_hosted_llm: bool = False
    latitude: Optional[float] = None
    longitude: Optional[float] = None


async def _run_triage_pipeline(
    query_text: str,
    language: str,
    consent_hosted_llm: bool,
    latitude: Optional[float],
    longitude: Optional[float],
    started_at: float,
    transcript_meta: Optional[dict] = None,
) -> dict:
    """Service 1 pipeline: PII sanitization -> RAG -> action plan -> GIS routing.
    Top-level exception guard: never leaks raw tracebacks; always returns safe fallback."""
    try:
        pii_result = sanitize_pii(query_text)
        sanitized_query = pii_result["sanitized_text"]

        text_lower = sanitized_query.lower()
        is_emergency = any(term in text_lower for term in EMERGENCY_TERMS)

        emergency_flags = {
            "is_emergency": is_emergency,
            "banner": (
                "EMERGENCY DETECTED: Immediate danger or fraud indicators found. "
                "Call 112 (National Emergency) or 1930 (Cyber Helpline)."
                if is_emergency
                else None
            ),
        }

        retrieved_clauses = rag_index.retrieve(sanitized_query, top_k=3)
        plan = await compose_action_plan(
            sanitized_query=sanitized_query,
            retrieved_clauses=retrieved_clauses,
            language=language,
            is_emergency=is_emergency,
            consent_hosted_llm=consent_hosted_llm,
        )
        authorities = await find_nearest_authorities(latitude=latitude, longitude=longitude)

        latency_seconds = round(time.perf_counter() - started_at, 3)

        response = {
            "summary": plan["summary"],
            "applicable_laws": retrieved_clauses,
            "assessment": {
                "lawful_status": plan["lawful_status"],
                "confidence": "High" if retrieved_clauses and retrieved_clauses[0]["similarity"] >= 0.15 else "Moderate",
                "key_facts": plan["key_facts"],
            },
            "roadmap": plan["roadmap"],
            "authorities": authorities,
            "emergency_flags": emergency_flags,
            "privacy": {
                "sanitized_query": sanitized_query,
                "redacted_types": pii_result["redacted_types"],
                "retention_policy": "volatile_ram_deleted",
                "hosted_llm_used": plan["llm_used"],
            },
            "latency_seconds": latency_seconds,
            "disclaimer": (
                "Information and emergency triage only — not formal legal advice. "
                "Consult an enrolled Advocate or Legal Services Authority (15100) before taking irreversible steps."
            ),
        }
        if transcript_meta is not None:
            response["transcription"] = transcript_meta
        return response
    except Exception as e:
        # Fail-safe: return explicit error verdict rather than 500 / raw traceback
        import traceback as _tb
        tb_str = _tb.format_exc()
        # Log the full traceback server-side (omitted here for brevity; attach to monitoring)
        return {
            "summary": "Error during triage — please try again or contact support.",
            "applicable_laws": [],
            "assessment": {
                "lawful_status": "Error",
                "confidence": "Low",
                "key_facts": [f"Triage pipeline error: {str(e)[:200]}"],
            },
            "roadmap": [],
            "authorities": [],  # fallback: no GIS routing on error
            "emergency_flags": {"is_emergency": False, "banner": None},
            "privacy": {
                "sanitized_query": sanitize_pii(query_text)["sanitized_text"],
                "redacted_types": [],
                "retention_policy": "volatile_ram_deleted",
                "hosted_llm_used": False,
            },
            "latency_seconds": round(time.perf_counter() - started_at, 3),
            "disclaimer": (
                "Information and emergency triage only — not formal legal advice. "
                "Consult an enrolled Advocate or Legal Services Authority (15100) before taking irreversible steps."
            ),
        }


@router.post("/analyze")
async def analyze_incident(request: Request, payload: InstantHelpRequest):
    """
    Service 1 (text path): PII sanitization -> cosine-similarity statutory RAG ->
    action roadmap -> GIS authority routing in volatile memory.
    """
    started_at = time.perf_counter()
    if not payload.query_text.strip():
        raise HTTPException(status_code=400, detail="Please describe the situation or provide audio.")

    return await _run_triage_pipeline(
        query_text=payload.query_text,
        language=payload.language,
        consent_hosted_llm=payload.consent_hosted_llm,
        latitude=payload.latitude,
        longitude=payload.longitude,
        started_at=started_at,
    )


@router.post("/analyze-audio")
async def analyze_incident_audio(
    request: Request,
    audio: UploadFile = File(...),
    language: str = Form("auto"),
    consent_hosted_llm: bool = Form(False),
    latitude: Optional[float] = Form(None),
    longitude: Optional[float] = Form(None),
):
    """
    Service 1 (voice path, Section 3.2 & 3.4):
    Accepts WAV or FLAC audio, transcribes locally with Whisper in volatile RAM,
    sanitizes PII, retrieves Indian statutory clauses, and generates roadmap + GIS routing.
    """
    started_at = time.perf_counter()
    filename = (audio.filename or "").lower()
    if not filename.endswith((".wav", ".flac")):
        raise HTTPException(status_code=400, detail="Only WAV or FLAC audio formats are supported.")

    audio_bytes = await audio.read()
    try:
        if not audio_bytes:
            raise HTTPException(status_code=400, detail="Uploaded audio file is empty.")
        asr_result = await transcribe_audio_volatile(audio_bytes, language=language)
    finally:
        # Volatile RAM no-retention guarantee
        del audio_bytes

    transcript = asr_result["transcript"]
    if not transcript:
        raise HTTPException(status_code=422, detail="Could not recognize speech from the audio recording.")

    return await _run_triage_pipeline(
        query_text=transcript,
        language=asr_result["detected_language"],
        consent_hosted_llm=consent_hosted_llm,
        latitude=latitude,
        longitude=longitude,
        started_at=started_at,
        transcript_meta=asr_result,
    )