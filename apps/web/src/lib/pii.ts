export interface PIIRedactionResult {
  sanitizedText: string;
  redactedTypes: string[];
}

const PII_PATTERNS: Array<{ type: string; regex: RegExp; replacement: string }> = [
  {
    type: 'email',
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    replacement: '[REDACTED_EMAIL]',
  },
  {
    type: 'phone',
    regex: /(?:\+91[-\s]?|0)?[6-9]\d{9}\b|\+\d{1,3}[-\s]\d{6,14}\b/g,
    replacement: '[REDACTED_PHONE]',
  },
  {
    type: 'payment_card',
    regex: /\b(?:\d{4}[-\s]?){3}\d{4}\b/g,
    replacement: '[REDACTED_CARD]',
  },
  {
    type: 'aadhaar',
    regex: /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g,
    replacement: '[REDACTED_AADHAAR]',
  },
  {
    type: 'pan',
    regex: /\b[A-Z]{5}\d{4}[A-Z]\b/g,
    replacement: '[REDACTED_PAN]',
  },
  {
    type: 'address',
    regex: /\b(?:house|flat|plot|apt|apartment|sector|block|street|road|lane|colony|nagar|pin(?:\s*code)?)\s*(?:no\.?|#|:)?\s*[A-Za-z0-9,-/\s]{3,35}?(?=(?:\s+and\s+|\.|,|;|$))/gi,
    replacement: '[REDACTED_ADDRESS]',
  },
];

const NAME_PATTERN = /\b(my name is|i am|this is|mr\.?|mrs\.?|ms\.?)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})/gi;

/**
 * Client-side PII sanitization filter (Section 3.3):
 * Strips names, telephone numbers, home addresses, and payment-card details
 * before text leaves the user's device.
 */
export function sanitizePIILocally(input: string): PIIRedactionResult {
  let sanitized = input;
  const redacted = new Set<string>();

  sanitized = sanitized.replace(NAME_PATTERN, (full, prefix: string, namePart: string) => {
    if (!/^[A-Z]/.test(namePart)) return full;
    redacted.add('name');
    return `${prefix} [REDACTED_NAME]`;
  });

  for (const rule of PII_PATTERNS) {
    if (rule.regex.test(sanitized)) {
      redacted.add(rule.type);
      rule.regex.lastIndex = 0;
      sanitized = sanitized.replace(rule.regex, rule.replacement);
    }
  }

  return {
    sanitizedText: sanitized,
    redactedTypes: Array.from(redacted),
  };
}
