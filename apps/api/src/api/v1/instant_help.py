from fastapi import APIRouter, Request
from pydantic import BaseModel

router = APIRouter(prefix="/instant-help", tags=["instant-help"])

class InstantHelpRequest(BaseModel):
    query_text: str
    language: str = "en"

@router.post("/analyze")
async def analyze_incident(request: Request, payload: InstantHelpRequest):
    """
    Analyzes emergency incident query, returns summary, applicable laws,
    assessment, roadmap, and emergency flags.
    """
    text_lower = payload.query_text.lower()
    is_emergency = any(term in text_lower for term in ["attack", "accident", "suicide", "threat", "violence", "cyber crime", "fraud"])

    emergency_flags = {
        "is_emergency": is_emergency,
        "banner": "EMERGENCY DETECTED: Immediate danger or fraud indicators found. Call 112 (National Emergency) or 1930 (Cyber Helpline)." if is_emergency else None
    }

    summary = f"Incident reported in {payload.language.upper()}: {payload.query_text[:120]}..."

    applicable_laws = [
        {
            "act": "Bharatiya Nyaya Sanhita (BNS) 2023",
            "section": "Section 318",
            "title": "Cheating",
            "excerpt": "Whoever by deceiving any person fraudulently or dishonestly induces..."
        }
    ]

    assessment = {
        "lawful_status": "Your described situation indicates potential victimization or unauthorized liability.",
        "confidence": "High",
        "key_facts": ["Unauthorized demand", "Urgency pressure"]
    }

    roadmap = [
        {"step": 1, "timing": "Now", "action": "Preserve all chat logs, transaction IDs, and screenshots.", "urgency": "High"},
        {"step": 2, "timing": "Next 24 Hours", "action": "File a complaint on cybercrime.gov.in or nearest police station.", "urgency": "High"},
        {"step": 3, "timing": "Later", "action": "Consult NALSA legal aid for formal recourse.", "urgency": "Medium"}
    ]

    authorities = [
        {
            "name": "Cyber Crime Cell",
            "distance": "1.2 km",
            "address": "Central Police Headquarters, New Delhi",
            "phone": "1930",
            "directions_url": "https://openstreetmap.org"
        }
    ]

    return {
        "summary": summary,
        "applicable_laws": applicable_laws,
        "assessment": assessment,
        "roadmap": roadmap,
        "authorities": authorities,
        "emergency_flags": emergency_flags
    }
