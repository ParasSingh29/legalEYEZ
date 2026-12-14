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
            r"\b(?i:my name is|i am|this is|mr\.?|mrs\.?|ms\.?)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})"
        ),
        "[REDACTED_NAME]",
    ),
]


def sanitize_pii(text: str) -> Dict[str, Any]:
    """
    Section 3.3 PII sanitization filter:
    Strips names, telephone numbers, home addresses, emails, government IDs,
    and payment-card details in volatile memory before external LLM calls.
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
        else:
            if pattern.search(sanitized):
                redacted_types.append(pii_type)
                sanitized = pattern.sub(replacement, sanitized)

    return {
        "sanitized_text": sanitized,
        "redaction_count": len(redacted_types),
        "redacted_types": sorted(set(redacted_types)),
    }
