import hashlib
import math
import re
from typing import Any, Dict, List, Optional

W1_AUTHORITY = 0.75
W2_LAYOUT = 0.25

# Known malicious SHA-256 test hashes (e.g. standard EICAR test string SHA-256)
THREAT_SHA256_HASHES = {
    "275a021bbfb6489e54d471899f7db9d1663fc695ec2fe2a2c4538aabf651fd0f",  # EICAR test file
}

ACTIVE_PAYLOAD_PATTERNS = [
    (re.compile(rb"X5O!P%@AP\[4\\PZX54\(P\^\)7CC\)7\}\$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!\$H\+H\*"), "EICAR antivirus test payload detected"),
    (re.compile(rb"/JavaScript\b|/JS\b|/OpenAction\b|/Launch\b|/AA\b", re.IGNORECASE), "Active PDF script or auto-launch action detected"),
    (re.compile(rb"<script\b|javascript:|onerror\s*=|onload\s*=", re.IGNORECASE), "Embedded active script payload detected"),
    (re.compile(rb"powershell\s+-e(nc|ncodedcommand)?\b|cmd\.exe\s+/c\b", re.IGNORECASE), "Suspicious command execution payload detected"),
]


def clamp01(value: float) -> float:
    return max(0.0, min(1.0, float(value)))


def _safe_float(value: Any, default: float = 0.0) -> float:
    """Coerce to float safely; return default for None, NaN, or inf."""
    try:
        v = float(value)
        if math.isnan(v) or math.isinf(v):
            return default
        return v
    except (TypeError, ValueError):
        return default


def run_deterministic_prechecks(
    raw_bytes: Optional[bytes] = None,
    doc_text: str = "",
    metadata: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Section 3.5 Pre-checks:
    - Compare file SHA-256 hash against known threat hashes
    - Scan for active malware / script payloads (including PE/ELF binaries)
    - Check email headers/metadata for DMARC fail under a published p=reject policy
    """
    metadata = metadata or {}
    reasons: List[str] = []

    payload_bytes = raw_bytes if raw_bytes is not None else doc_text.encode("utf-8", errors="ignore")
    sha256_hex = hashlib.sha256(payload_bytes).hexdigest()

    if sha256_hex in THREAT_SHA256_HASHES:
        reasons.append("File hash matched known threat signature database")

    if raw_bytes is not None and (raw_bytes.startswith(b"MZ") or raw_bytes.startswith(b"\x7fELF")):
        reasons.append("Executable binary header detected inside correspondence attachment")

    for pattern, reason in ACTIVE_PAYLOAD_PATTERNS:
        if pattern.search(payload_bytes):
            reasons.append(reason)

    # Email DMARC fail + published p=reject check
    text_lower = doc_text.lower()
    dmarc_fail_header = ("dmarc=fail" in text_lower) and (
        "p=reject" in text_lower or "policy.dmarc=reject" in text_lower or "action=reject" in text_lower
    )
    dmarc_fail_meta = (
        str(metadata.get("dmarc_result", "")).lower() == "fail"
        and str(metadata.get("dmarc_policy", "")).lower() == "reject"
    )
    if dmarc_fail_header or dmarc_fail_meta:
        reasons.append("DMARC authentication failed under a published p=reject policy")

    return {
        "is_hard_block": 1 if reasons else 0,
        "sha256": sha256_hex,
        "reasons": reasons,
    }


def compute_score_from_signals(
    *,
    s_dkim: float,
    s_dom: float,
    s_seal: float = 0.0,
    seal_present: bool = False,
    brand_match: float = 1.0,
    layout_discrepancy: float = 0.05,
    urgency_score: float = 0.0,
    h_max: float = 0.0,
    excess_hazard: float = 0.0,
    text_extraction_confidence: float = 1.0,
    is_hard_block: int = 0,
    precheck_reasons: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """
    Implements Equations (1)-(12) and the three-tier alert gate (Section 3.6 & 3.7):
      Eq (1):  S = 100 * (C_auth^0.75 * C_layout^0.25) * P_ling * P_int
      Eq (2):  C_raw = 0.40 * s_dkim + 0.40 * s_dom + 0.20 * (s_seal * M)
      Eq (3):  C_auth = C_raw * (0.25 + 0.75 * M) if seal_present else C_raw
      Eq (4):  C_layout = 1 - clamp01(D)
      Eq (5):  H = clamp01(h_max + 0.15 * (1 - h_max) * min(1, e))
      Eq (6):  C_int = 1 - H
      Eq (7):  R_raw = clamp01((U - 0.20) / 0.80)
      Eq (8):  A = 1 - 0.65 * C_auth * C_int
      Eq (9):  R_ling = R_raw * A
      Eq (10): P_ling = (1 - 0.75 * R_ling) * exp(-0.75 * R_ling)
      Eq (11): R_int = clamp01((H - 0.12) / 0.88)
      Eq (12): P_int = (1 - R_int)^1.3 * exp(-1.2 * R_int)
    """
    precheck_reasons = precheck_reasons or []
    # ---- Strict input guards (F6, F11) ----
    s_dkim = _safe_float(s_dkim, 0.0)
    s_dom = _safe_float(s_dom, 0.0)
    s_seal = _safe_float(s_seal, 0.0) if seal_present else 0.0
    brand_match = _safe_float(brand_match, 1.0) if seal_present else 1.0
    d_val = _safe_float(layout_discrepancy, 0.0)
    u_val = _safe_float(urgency_score, 0.0)
    h_max_val = _safe_float(h_max, 0.0)
    e_val = max(0.0, _safe_float(excess_hazard, 0.0))
    conf = _safe_float(text_extraction_confidence, 1.0)

    if is_hard_block == 1:
        return {
            "safety_score": 0.0,
            "verdict_band": "Unsafe",
            "is_hard_block": 1,
            "precheck_reasons": precheck_reasons,
            "text_extraction_confidence": round(conf, 3),
            "variables": {
                "s_dkim": round(s_dkim, 4),
                "s_dom": round(s_dom, 4),
                "s_seal": round(s_seal, 4),
                "seal_present": seal_present,
                "brand_match": round(brand_match, 4),
                "c_raw": 0.0,
                "c_auth": 0.0,
                "layout_discrepancy": round(d_val, 4),
                "c_layout": 0.0,
                "base_score": 0.0,
                "urgency_score": round(u_val, 4),
                "h_max": round(h_max_val, 4),
                "excess_hazard": round(e_val, 4),
                "action_hazard": 1.0,
                "c_int": 0.0,
                "r_raw": 0.0,
                "attenuation": 1.0,
                "r_ling": 0.0,
                "p_ling": 0.0,
                "r_int": 1.0,
                "p_int": 0.0,
            },
        }

    # Eq (2) & Eq (3): Sender authority
    c_raw = 0.40 * s_dkim + 0.40 * s_dom + 0.20 * (s_seal * brand_match)
    c_auth = c_raw * (0.25 + 0.75 * brand_match) if seal_present else c_raw
    c_auth = clamp01(c_auth)

    # Eq (4): Layout consistency
    c_layout = 1.0 - d_val

    # Base score (from Eq 1)
    base_score = (c_auth ** W1_AUTHORITY) * (c_layout ** W2_LAYOUT)

    # Eq (5) & Eq (6): Action hazard & intent integrity
    # Updated Eq (5) per research paper (Revision 2027)
    h_val = clamp01(h_max_val + 0.15 * (1.0 - h_max_val) * min(1.0, e_val))
    c_int = 1.0 - h_val

    # Eq (7)-(10): Linguistic coercion penalty
    r_raw = clamp01((u_val - 0.20) / 0.80)
    attenuation = 1.0 - 0.65 * c_auth * c_int
    r_ling = r_raw * attenuation
    p_ling = (1.0 - 0.75 * r_ling) * math.exp(-0.75 * r_ling)

    # Eq (11)-(12): Action hazard penalty
    # Updated Eq (12) per research paper (Revision 2027)
    r_int = clamp01((h_val - 0.12) / 0.88)
    p_int = ((1.0 - r_int) ** 1.3) * math.exp(-1.2 * r_int)

    # Eq (1): Final safety score S in [0, 100]
    raw_s = max(0.0, min(100.0, 100.0 * base_score * p_ling * p_int))
    safety_score = round(raw_s, 2) if raw_s < 10.0 else round(raw_s, 1)

    # Section 3.7 Three-tier Alert Gate
    if raw_s < 50.0:
        verdict_band = "Unsafe"
    elif raw_s < 75.0 or conf < 0.50:
        verdict_band = "Suspicious"
    else:
        verdict_band = "Safe"

    return {
        "safety_score": safety_score,
        "verdict_band": verdict_band,
        "is_hard_block": 0,
        "precheck_reasons": precheck_reasons,
        "text_extraction_confidence": round(conf, 3),
        "variables": {
            "s_dkim": round(s_dkim, 4),
            "s_dom": round(s_dom, 4),
            "s_seal": round(s_seal, 4),
            "seal_present": seal_present,
            "brand_match": round(brand_match, 4),
            "c_raw": round(c_raw, 4),
            "c_auth": round(c_auth, 4),
            "layout_discrepancy": round(d_val, 4),
            "c_layout": round(c_layout, 4),
            "base_score": round(base_score, 4),
            "urgency_score": round(u_val, 4),
            "h_max": round(h_max_val, 4),
            "excess_hazard": round(e_val, 4),
            "action_hazard": round(h_val, 4),
            "c_int": round(c_int, 4),
            "r_raw": round(r_raw, 4),
            "attenuation": round(attenuation, 4),
            "r_ling": round(r_ling, 4),
            "p_ling": round(p_ling, 4),
            "r_int": round(r_int, 4),
            "p_int": round(p_int, 4),
        },
    }


def extract_signals_from_text(
    doc_text: str,
    metadata: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Maps document text, email headers, and OCR/layout metadata into normalized
    model variables for Equations (1)-(12), plus inline anomaly highlights.
    """
    metadata = metadata or {}
    text_lower = doc_text.lower()
    highlights: List[Dict[str, Any]] = []

    def add_highlight(term: str, risk: str, reason: str) -> None:
        idx = text_lower.find(term.lower())
        if idx != -1:
            highlights.append({
                "start": idx,
                "end": idx + len(term),
                "risk": risk,
                "reason": reason,
            })

    # --- Sender & Domain Signals ---
    claimed_gov = any(
        term in text_lower
        for term in [
            "government of india", "cyber cell", "cyber crime", "income tax",
            "supreme court", "police commissioner", "rbi", "reserve bank",
            "municipal", "court registry", "enforcement directorate", "cbi",
            "right to information", "ministry", "tax assessment",
        ]
    )
    free_webmail = [
        d for d in ["@gmail.com", "@yahoo.com", "@outlook.com", "@hotmail.com", "@proton.me"]
        if d in text_lower
    ]
    lookalike_domains = [
        d for d in [
            ".gov.in.co", ".nic-in.org", "gov-in.org", "cyber-police-gov.com",
            "incometax-india-gov.com", "rbi-kyc-update", "sbi-verify", "pay-tm",
            "cyber-crime-portal-update", ".tk", ".xyz",
        ]
        if d in text_lower
    ]
    official_domains = [
        d for d in [".gov.in", ".nic.in", "ecourts.gov.in", "incometax.gov.in", "rbi.org.in"]
        if d in text_lower
    ]
    has_ref_no = bool(
        re.search(r"\b(ref|reference|case|notice|memo|din|cnr|file)\s*(no\.?|number|id|:|#)\s*[:#\-]?\s*[a-z0-9\-/]{3,}", text_lower)
    )
    has_email_headers = ("dkim=" in text_lower) or ("authentication-results:" in text_lower) or ("s/mime" in text_lower)

    # Signature evidence s_dkim
    if "s_dkim" in metadata and metadata["s_dkim"] is not None:
        s_dkim = float(metadata["s_dkim"])
    elif "dkim=pass" in text_lower or "s/mime" in text_lower or "digitally signed" in text_lower:
        s_dkim = 1.0
    elif "dkim=fail" in text_lower or "unsigned" in text_lower or lookalike_domains or free_webmail:
        s_dkim = 0.0
    elif official_domains and has_ref_no:
        s_dkim = 0.90
    elif has_ref_no:
        s_dkim = 0.60
    elif has_email_headers:
        s_dkim = 0.25
    else:
        s_dkim = 0.45

    # Domain evidence s_dom
    if "s_dom" in metadata and metadata["s_dom"] is not None:
        s_dom = float(metadata["s_dom"])
    elif lookalike_domains:
        s_dom = 0.15
        add_highlight(lookalike_domains[0], "Unsafe", "Look-alike or non-official domain impersonating authority")
    elif free_webmail and claimed_gov:
        s_dom = 0.20
        add_highlight(free_webmail[0], "Unsafe", "Free webmail address used for an official claim")
    elif official_domains:
        s_dom = 0.95
    elif free_webmail:
        s_dom = 0.45
        add_highlight(free_webmail[0], "Suspicious", "Unverified free webmail sender")
    elif has_ref_no:
        s_dom = 0.85
    else:
        s_dom = 0.55

    # Seal & Brand-match evidence
    seal_markers = any(
        term in text_lower
        for term in ["seal", "emblem", "ashoka", "stamp", "official logo", "signature", "tax assessment", "police", "court"]
    )
    seal_present = bool(metadata.get("seal_present", seal_markers or bool(lookalike_domains)))
    if "s_seal" in metadata and metadata["s_seal"] is not None:
        s_seal = float(metadata["s_seal"])
    elif seal_present:
        s_seal = 0.90 if official_domains or has_ref_no else 0.75
    else:
        s_seal = 0.0

    if "brand_match" in metadata and metadata["brand_match"] is not None:
        brand_match = float(metadata["brand_match"])
    elif seal_present:
        if lookalike_domains or (free_webmail and claimed_gov):
            brand_match = 0.10
        elif official_domains or (has_ref_no and not free_webmail):
            brand_match = 0.95
        else:
            brand_match = 0.65
    else:
        brand_match = 1.0

    # --- Layout Discrepancy D ---
    if "layout_discrepancy" in metadata and metadata["layout_discrepancy"] is not None:
        layout_discrepancy = float(metadata["layout_discrepancy"])
    else:
        line_count = max(1, len([ln for ln in doc_text.splitlines() if ln.strip()]))
        excessive_caps = sum(1 for ch in doc_text if ch.isupper()) / max(1, len(doc_text))
        exclamations = doc_text.count("!")
        d_est = 0.05
        if excessive_caps > 0.25:
            d_est += 0.10
        if exclamations >= 2:
            d_est += 0.06
        if line_count == 1 and len(doc_text) > 160:
            d_est += 0.08
        if lookalike_domains:
            d_est += 0.07
        layout_discrepancy = clamp01(d_est)

    # --- Linguistic Urgency U (Sigmoid over coercive signals) ---
    urgency_phrases = [
        "arrest warrant", "within 2 hours", "within 24 hours", "immediate suspension",
        "last warning", "final notice", "urgent", "immediately", "frozen account",
        "account is frozen", "are frozen", "block your number", "police action",
        "legal action", "court summons", "non-bailable", "seize",
    ]
    matched_urgency = [p for p in urgency_phrases if p in text_lower]
    for phrase in matched_urgency[:3]:
        add_highlight(phrase, "Unsafe" if len(matched_urgency) >= 2 else "Suspicious", "Coercive urgency or intimidation phrasing")

    if "urgency_score" in metadata and metadata["urgency_score"] is not None:
        urgency_score = float(metadata["urgency_score"])
    else:
        caps_ratio = sum(1 for ch in doc_text if ch.isupper()) / max(1, len(doc_text))
        raw_u = len(matched_urgency) * 1.15 + (0.8 if caps_ratio > 0.2 else 0.0) + min(1.0, doc_text.count("!") * 0.35) - 2.2
        urgency_score = 1.0 / (1.0 + math.exp(-raw_u)) if matched_urgency or doc_text.count("!") >= 2 else 0.05

    # --- Action Hazard H (h_max & excess e) ---
    hazard_signals: List[tuple[str, float, str]] = []

    payment_terms = [
        "upi id", "upi", "paytm", "google pay", "phonepe", "neft", "rtgs",
        "wire transfer", "crypto", "bitcoin", "gift card", "pay now",
        "fine amount", "pay inr", "bank transfer",
    ]
    for term in payment_terms:
        if term in text_lower:
            hazard_signals.append((term, 0.88, "Direct payment or transfer demand"))
            break

    credential_terms = [
        "otp", "one time password", "pin", "password", "aadhaar number",
        "pan card", "cvv", "bank account", "kyc update",
    ]
    for term in credential_terms:
        if term in text_lower:
            hazard_signals.append((term, 0.90, "Request for sensitive credentials or PII"))
            break

    shortener_or_ip = (
        [s for s in ["bit.ly", "tinyurl", "goo.gl", "t.co", "is.gd", "wa.me", "qr code", "scan qr"] if s in text_lower]
    )
    ip_match = re.search(r"https?://\d{1,3}(?:\.\d{1,3}){3}", text_lower)
    if shortener_or_ip:
        hazard_signals.append((shortener_or_ip[0], 0.85, "Obfuscated short link or deceptive QR/redirect"))
    elif ip_match:
        hazard_signals.append((ip_match.group(0), 0.92, "Raw IP address link instead of official domain"))
    elif "http" in text_lower and not official_domains and claimed_gov:
        hazard_signals.append(("http", 0.78, "Non-government URL in alleged official notice"))

    if len(matched_urgency) >= 2 and any(t in text_lower for t in ["arrest", "frozen", "warrant", "seize"]):
        hazard_signals.append((matched_urgency[0], 0.72, "Threat of arrest or asset freeze"))

    for term, _score, reason in hazard_signals:
        add_highlight(term, "Unsafe", reason)

    if "h_max" in metadata and metadata["h_max"] is not None:
        h_max = float(metadata["h_max"])
        excess_hazard = float(metadata.get("excess_hazard", 0.0))
    elif hazard_signals:
        scores = sorted((s[1] for s in hazard_signals), reverse=True)
        h_max = scores[0]
        excess_hazard = sum(scores[1:]) * 0.5
    else:
        h_max = 0.05
        excess_hazard = 0.0

    # Deduplicate overlapping/duplicate highlights preserving order
    seen_spans = set()
    unique_highlights = []
    for h in sorted(highlights, key=lambda x: x["start"]):
        key = (h["start"], h["end"])
        if key not in seen_spans:
            seen_spans.add(key)
            unique_highlights.append(h)

    return {
        "s_dkim": s_dkim,
        "s_dom": s_dom,
        "s_seal": s_seal,
        "seal_present": seal_present,
        "brand_match": brand_match,
        "layout_discrepancy": layout_discrepancy,
        "urgency_score": urgency_score,
        "h_max": h_max,
        "excess_hazard": excess_hazard,
        "highlights": unique_highlights,
    }


def compute_safety_score(
    doc_text: str,
    metadata: Optional[Dict[str, Any]] = None,
    raw_bytes: Optional[bytes] = None,
) -> Dict[str, Any]:
    """
    Full Service 2 pipeline: pre-checks -> signal extraction -> Equations (1)-(12) ->
    three-tier alert gate (Safe / Suspicious / Unsafe) + explainable highlights & actions.
    """
    metadata = metadata or {}
    precheck = run_deterministic_prechecks(raw_bytes=raw_bytes, doc_text=doc_text, metadata=metadata)

    extracted = extract_signals_from_text(doc_text, metadata=metadata)
    text_conf = float(metadata.get("text_extraction_confidence", 1.0))

    scored = compute_score_from_signals(
        s_dkim=extracted["s_dkim"],
        s_dom=extracted["s_dom"],
        s_seal=extracted["s_seal"],
        seal_present=extracted["seal_present"],
        brand_match=extracted["brand_match"],
        layout_discrepancy=extracted["layout_discrepancy"],
        urgency_score=extracted["urgency_score"],
        h_max=extracted["h_max"],
        excess_hazard=extracted["excess_hazard"],
        text_extraction_confidence=text_conf,
        is_hard_block=precheck["is_hard_block"],
        precheck_reasons=precheck["reasons"],
    )
    scored["highlights"] = extracted["highlights"]
    scored["sha256"] = precheck["sha256"]
    return scored
