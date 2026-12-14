import re
from typing import Any, Dict, List, Tuple

PII_RULES: List[Tuple[str, re.Pattern[str], str]] = [
    ("email", re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"), "[REDACTED_EMAIL]"),
    ("phone", re.compile(r"(?:\+91[\-\s]?|0)?[6-9]\d{9}\b|\+\d{1,3}[\-\s]\d{6,14}\b"), "[REDACTED_PHONE]"),
    ("payment_card", re.compile(r"\b(?:\d{4}[\-\s]?){3}\d{4}\b"), "[REDACTED_CARD]"),
    ("aadhaar", re.compile(r"\b\d{4}[\s\-]?\d{4}[\s\-]?\d{4}\b"), "[REDACTED_AADHAAR]"),
    ("pan", re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b"), "[REDACTED_PAN]"),
    (
        "address",
        re.compile(
            r"\b(?:house|flat|plot|apt|apartment|sector|block|street|road|lane|colony|nagar|pin(?:\s*code)?)\s*(?:no\.?|#|:)?\s*[A-Za-z0-9,\-/\s]{3,35}?(?=(?:\s+and\s+|\.|,|;|$))",
            re.IGNORECASE,
        ),
        "[REDACTED_ADDRESS]",
    ),
    (
        "name",
        re.compile(
            r"\b(?i:my name is|i am|this is|mera naam|main naam|main [a-zA-Z]+|mr\.?|mrs\.?|ms\.?)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})"
        ),
        "[REDACTED_NAME]",
    ),
    (
        "case_ref",
        re.compile(
            r"\b(ref|reference|case|notice|memo|din|cnr|file)\s*(no\.?|number|id|:|#)\s*[:#\-]?\s*[a-z0-9\-/]{3,}\b",
            re.IGNORECASE,
        ),
        "[REDACTED_CASE_REF]",
    ),
    (
        "din_cin",
        re.compile(
            r"\b(din|cin)\s*[:#\-]?\s*[a-z0-9]{3,}\b",
            re.IGNORECASE,
        ),
        "[REDACTED_DIN_CIN]",
    ),
]


def sanitize_pii(text: str) -> Dict[str, Any]:
    """
    Section 3.3 PII sanitization filter:
    Strips names, telephone numbers, home addresses, emails, government IDs,
    and payment-card details in volatile memory before external LLM calls.
    Also scrubs case references, DIN/CIN numbers, and Hinglish name patterns.
    """
    redacted_types: List[str] = []
    sanitized = text

    for pii_type, pattern, replacement in PII_RULES:
        if pii_type == "name":
            def _replace_name(match: re.Match[str]) -> str:
                full = match.group(0)
                name_part = match.group(1)
                redacted_types.append("name")
                return full.replace(name_part, replacement)

            sanitized = pattern.sub(_replace_name, sanitized)
        elif pii_type == "case_ref":
            if pattern.search(sanitized):
                redacted_types.append("case_ref")
                sanitized = pattern.sub(replacement, sanitized)
        elif pii_type == "din_cin":
            if pattern.search(sanitized):
                redacted_types.append("din_cin")
                sanitized = pattern.sub(replacement, sanitized)
        else:
            if pattern.search(sanitized):
                redacted_types.append(pii_type)
                sanitized = pattern.sub(replacement, sanitized)

    return {
        "sanitized_text": sanitized,
        "redaction_count": len(redacted_types),
        "redacted_types": sorted(set(redacted_types)),
    }
