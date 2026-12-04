import re
from typing import Dict, Any, List

def compute_safety_score(doc_text: str, metadata: Dict[str, Any] = None) -> Dict[str, Any]:
    """
    Computes deterministic Safety Score (0-100) and verdict band based on 6 risk factors:
    1. Sender/domain authenticity (25%)
    2. Link & URL safety (20%)
    3. Payment/credential requests (20%)
    4. Urgency & threat language (15%)
    5. Official-marker consistency (10%)
    6. Legal/format validity (10%)

    Safety Score = 100 - sum(weight_i * risk_i) where risk_i in [0, 1]
    """
    if metadata is None:
        metadata = {}

    text_lower = doc_text.lower()

    # Factor 1: Sender / domain authenticity (Weight: 0.25)
    # Check for free webmail claiming government status or suspicious domains
    free_webmail = any(domain in text_lower for domain in ["@gmail.com", "@yahoo.com", "@outlook.com", "@hotmail.com"])
    claimed_gov = any(term in text_lower for term in ["government of india", "cyber cell", "income tax department", "supreme court", "police commissioner", "rbi notice"])
    lookalike = any(term in text_lower for term in [".gov.in.co", ".nic-in.org", "gov-in.org", "cyber-police-gov.com"])

    risk_sender = 0.0
    if lookalike:
        risk_sender = 1.0
    elif free_webmail and claimed_gov:
        risk_sender = 0.9
    elif free_webmail:
        risk_sender = 0.4
    elif not claimed_gov:
        risk_sender = 0.1
    else:
        risk_sender = 0.0

    # Factor 2: Link & URL safety (Weight: 0.20)
    # Check for URL shorteners, IP URLs, non-gov domains claiming gov status
    has_shortener = any(short in text_lower for short in ["bit.ly", "tinyurl", "goo.gl", "t.co", "is.gd", "wa.me"])
    has_ip_url = bool(re.search(r'https?://\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}', text_lower))
    suspicious_link = any(term in text_lower for term in ["pay-tm", "sbi-verify", "cyber-crime-portal-update", "rbi-kyc-update"])

    risk_links = 0.0
    if has_ip_url or has_shortener:
        risk_links = 1.0
    elif suspicious_link:
        risk_links = 0.8
    elif "http" in text_lower and not (".gov.in" in text_lower or ".nic.in" in text_lower) and claimed_gov:
        risk_links = 0.7
    else:
        risk_links = 0.0

    # Factor 3: Payment & credential requests (Weight: 0.20)
    # Check for UPI, bank transfer, OTP, Aadhaar, PAN demands, crypto, gift cards
    payment_terms = ["upi id", "paytm", "google pay", "phonepe", "neft", "rtgs", "crypto", "bitcoin", "gift card", "pay now", "fine amount"]
    credential_terms = ["otp", "one time password", "pin", "password", "aadhaar number", "pan card number", "cvv", "bank account number"]

    has_payment = any(term in text_lower for term in payment_terms)
    has_credentials = any(term in text_lower for term in credential_terms)

    risk_payment = 0.0
    if has_payment and has_credentials:
        risk_payment = 1.0
    elif has_payment or has_credentials:
        risk_payment = 0.6
    else:
        risk_payment = 0.0

    # Factor 4: Urgency & threat language (Weight: 0.15)
    # Check for arrest threats, 24-hour pressure, legal consequences
    threat_terms = ["arrest warrant", "police action", "court summons", "frozen account", "block your number", "immediate suspension", "within 24 hours", "within 2 hours", "last warning"]
    threat_matches = sum(1 for term in threat_terms if term in text_lower)

    risk_urgency = 0.0
    if threat_matches >= 3:
        risk_urgency = 1.0
    elif threat_matches >= 1:
        risk_urgency = 0.6
    else:
        risk_urgency = 0.0

    # Factor 5: Official-marker consistency (Weight: 0.10)
    # Check reference numbers, seals, dates
    has_ref_no = bool(re.search(r'(ref|reference|case|notice|memo|file)[\s\.:#]+[a-zA-Z0-9\-/]+', text_lower))
    risk_markers = 0.0 if has_ref_no or not claimed_gov else 0.5

    # Factor 6: Legal / format validity (Weight: 0.10)
    # Check cited sections (e.g., Section 66C IT Act, Section 318 BNS)
    has_legal_citation = bool(re.search(r'section\s+\d+', text_lower))
    risk_legal = 0.0 if has_legal_citation or not claimed_gov else 0.4

    # Weighted Sum of Risks
    weights = {
        "sender": 0.25,
        "links": 0.20,
        "payment": 0.20,
        "urgency": 0.15,
        "markers": 0.10,
        "legal": 0.10
    }

    risks = {
        "sender": risk_sender,
        "links": risk_links,
        "payment": risk_payment,
        "urgency": risk_urgency,
        "markers": risk_markers,
        "legal": risk_legal
    }

    total_risk_penalty = sum(weights[k] * risks[k] for k in weights)
    safety_score = round(max(0.0, min(100.0, 100.0 * (1.0 - total_risk_penalty))), 1)

    # Verdict Band
    if safety_score >= 85:
        verdict_band = "Safe"
    elif safety_score >= 60:
        verdict_band = "Caution"
    elif safety_score >= 30:
        verdict_band = "Suspicious"
    else:
        verdict_band = "Likely Fraudulent"

    return {
        "safety_score": safety_score,
        "verdict_band": verdict_band,
        "breakdown": {
            k: {
                "risk_score": risks[k],
                "weight": weights[k],
                "penalty": round(weights[k] * risks[k] * 100, 1)
            }
            for k in weights
        }
    }
