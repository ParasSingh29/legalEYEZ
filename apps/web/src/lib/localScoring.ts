import { ScoringVariables } from '@/components/LedgerTable';

export interface HighlightSpan {
  start: number;
  end: number;
  risk: string;
  reason: string;
}

export interface LocalDocumentResult {
  filename: string;
  extracted_text: string;
  safety_score: number;
  verdict_band: 'Safe' | 'Suspicious' | 'Unsafe';
  is_hard_block: number;
  precheck_reasons: string[];
  text_extraction_confidence: number;
  variables: ScoringVariables;
  highlights: HighlightSpan[];
  actions: Array<{ step: number; action: string; urgency: string }>;
  file_type: string;
  retention_policy: string;
  safe_notice: string | null;
}

const W1_AUTHORITY = 0.75;
const W2_LAYOUT = 0.25;

const ACTIVE_PAYLOAD_PATTERNS: Array<[RegExp, string]> = [
  [/X5O!P%@AP\[4\\PZX54\(P\^\)7CC\)7\}\$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!\$H\+H\*/, 'EICAR antivirus test payload detected'],
  [/\/JavaScript\b|\/JS\b|\/OpenAction\b|\/Launch\b|\/AA\b/i, 'Active PDF script or auto-launch action detected'],
  [/<script\b|javascript:|onerror\s*=|onload\s*=/i, 'Embedded active script payload detected'],
  [/powershell\s+-e(nc|ncodedcommand)?\b|cmd\.exe\s+\/c\b/i, 'Suspicious command execution payload detected'],
];

function clamp01(val: number): number {
  return Math.max(0, Math.min(1, val));
}

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

export function runLocalDocumentCheck(
  docText: string,
  filename: string,
  metadata?: Record<string, unknown> | null
): LocalDocumentResult {
  const meta = metadata || {};
  const textLower = docText.toLowerCase();
  const precheckReasons: string[] = [];

  for (const [pattern, reason] of ACTIVE_PAYLOAD_PATTERNS) {
    if (pattern.test(docText)) {
      precheckReasons.push(reason);
    }
  }

  const dmarcFailHeader =
    textLower.includes('dmarc=fail') &&
    (textLower.includes('p=reject') || textLower.includes('policy.dmarc=reject') || textLower.includes('action=reject'));
  const dmarcFailMeta =
    String(meta.dmarc_result ?? '').toLowerCase() === 'fail' &&
    String(meta.dmarc_policy ?? '').toLowerCase() === 'reject';

  if (dmarcFailHeader || dmarcFailMeta) {
    precheckReasons.push('DMARC authentication failed under a published p=reject policy');
  }

  const isHardBlock = precheckReasons.length > 0 ? 1 : 0;
  const highlights: HighlightSpan[] = [];
  const addHighlight = (term: string, risk: string, reason: string) => {
    const idx = textLower.indexOf(term.toLowerCase());
    if (idx !== -1) {
      highlights.push({ start: idx, end: idx + term.length, risk, reason });
    }
  };

  const claimedGov = [
    'government of india', 'cyber cell', 'cyber crime', 'income tax',
    'supreme court', 'police commissioner', 'rbi', 'reserve bank',
    'municipal', 'court registry', 'enforcement directorate', 'cbi',
    'right to information', 'ministry', 'tax assessment',
  ].some((t) => textLower.includes(t));

  const freeWebmail = ['@gmail.com', '@yahoo.com', '@outlook.com', '@hotmail.com', '@proton.me'].filter((d) =>
    textLower.includes(d)
  );
  const lookalikeDomains = [
    '.gov.in.co', '.nic-in.org', 'gov-in.org', 'cyber-police-gov.com',
    'incometax-india-gov.com', 'rbi-kyc-update', 'sbi-verify', 'pay-tm',
    'cyber-crime-portal-update', '.tk', '.xyz',
  ].filter((d) => textLower.includes(d));
  const officialDomains = ['.gov.in', '.nic.in', 'ecourts.gov.in', 'incometax.gov.in', 'rbi.org.in'].filter((d) =>
    textLower.includes(d)
  );
  const hasRefNo = /\b(ref|reference|case|notice|memo|din|cnr|file)\s*(no\.?|number|id|:|#)\s*[:#-]?[a-z0-9-/]{3,}/i.test(textLower);
  const hasEmailHeaders = textLower.includes('dkim=') || textLower.includes('authentication-results:') || textLower.includes('s/mime');

  let sDkim: number;
  if (typeof meta.s_dkim === 'number') {
    sDkim = meta.s_dkim;
  } else if (textLower.includes('dkim=pass') || textLower.includes('s/mime') || textLower.includes('digitally signed')) {
    sDkim = 1.0;
  } else if (textLower.includes('dkim=fail') || textLower.includes('unsigned') || lookalikeDomains.length > 0 || freeWebmail.length > 0) {
    sDkim = 0.0;
  } else if (officialDomains.length > 0 && hasRefNo) {
    sDkim = 0.9;
  } else if (hasRefNo) {
    sDkim = 0.6;
  } else if (hasEmailHeaders) {
    sDkim = 0.25;
  } else {
    sDkim = 0.45;
  }

  let sDom: number;
  if (typeof meta.s_dom === 'number') {
    sDom = meta.s_dom;
  } else if (lookalikeDomains.length > 0) {
    sDom = 0.15;
    addHighlight(lookalikeDomains[0], 'Unsafe', 'Look-alike or non-official domain impersonating authority');
  } else if (freeWebmail.length > 0 && claimedGov) {
    sDom = 0.2;
    addHighlight(freeWebmail[0], 'Unsafe', 'Free webmail address used for an official claim');
  } else if (officialDomains.length > 0) {
    sDom = 0.95;
  } else if (freeWebmail.length > 0) {
    sDom = 0.45;
    addHighlight(freeWebmail[0], 'Suspicious', 'Unverified free webmail sender');
  } else if (hasRefNo) {
    sDom = 0.85;
  } else {
    sDom = 0.55;
  }

  const sealMarkers = ['seal', 'emblem', 'ashoka', 'stamp', 'official logo', 'signature', 'tax assessment', 'police', 'court'].some((t) =>
    textLower.includes(t)
  );
  const sealPresent = Boolean(meta.seal_present ?? (sealMarkers || lookalikeDomains.length > 0));
  const sSeal =
    typeof meta.s_seal === 'number'
      ? meta.s_seal
      : sealPresent
      ? officialDomains.length > 0 || hasRefNo
        ? 0.9
        : 0.75
      : 0.0;

  let brandMatch = 1.0;
  if (typeof meta.brand_match === 'number') {
    brandMatch = meta.brand_match;
  } else if (sealPresent) {
    if (lookalikeDomains.length > 0 || (freeWebmail.length > 0 && claimedGov)) {
      brandMatch = 0.1;
    } else if (officialDomains.length > 0 || (hasRefNo && freeWebmail.length === 0)) {
      brandMatch = 0.95;
    } else {
      brandMatch = 0.65;
    }
  }

  let layoutDiscrepancy = 0.05;
  if (typeof meta.layout_discrepancy === 'number') {
    layoutDiscrepancy = meta.layout_discrepancy;
  } else {
    const lines = docText.split('\n').filter((l) => l.trim()).length || 1;
    const upperRatio = (docText.match(/[A-Z]/g)?.length ?? 0) / Math.max(1, docText.length);
    const excl = (docText.match(/!/g)?.length ?? 0);
    let dEst = 0.05;
    if (upperRatio > 0.25) dEst += 0.1;
    if (excl >= 2) dEst += 0.06;
    if (lines === 1 && docText.length > 160) dEst += 0.08;
    if (lookalikeDomains.length > 0) dEst += 0.07;
    layoutDiscrepancy = clamp01(dEst);
  }

  const urgencyPhrases = [
    'arrest warrant', 'within 2 hours', 'within 24 hours', 'immediate suspension',
    'last warning', 'final notice', 'urgent', 'immediately', 'frozen account',
    'account is frozen', 'are frozen', 'block your number', 'police action',
    'legal action', 'court summons', 'non-bailable', 'seize',
  ];
  const matchedUrgency = urgencyPhrases.filter((p) => textLower.includes(p));
  matchedUrgency.slice(0, 3).forEach((p) =>
    addHighlight(p, matchedUrgency.length >= 2 ? 'Unsafe' : 'Suspicious', 'Coercive urgency or intimidation phrasing')
  );

  let urgencyScore: number;
  if (typeof meta.urgency_score === 'number') {
    urgencyScore = meta.urgency_score;
  } else {
    const capsRatio = (docText.match(/[A-Z]/g)?.length ?? 0) / Math.max(1, docText.length);
    const excl = docText.match(/!/g)?.length ?? 0;
    const rawU = matchedUrgency.length * 1.15 + (capsRatio > 0.2 ? 0.8 : 0.0) + Math.min(1.0, excl * 0.35) - 2.2;
    urgencyScore = matchedUrgency.length > 0 || excl >= 2 ? 1.0 / (1.0 + Math.exp(-rawU)) : 0.05;
  }

  const hazardSignals: Array<[string, number, string]> = [];
  const paymentTerms = [
    'upi id', 'upi', 'paytm', 'google pay', 'phonepe', 'neft', 'rtgs',
    'wire transfer', 'crypto', 'bitcoin', 'gift card', 'pay now',
    'fine amount', 'pay inr', 'bank transfer',
  ];
  const payMatch = paymentTerms.find((t) => textLower.includes(t));
  if (payMatch) hazardSignals.push([payMatch, 0.88, 'Direct payment or transfer demand']);

  const credTerms = ['otp', 'one time password', 'pin', 'password', 'aadhaar number', 'pan card', 'cvv', 'bank account', 'kyc update'];
  const credMatch = credTerms.find((t) => textLower.includes(t));
  if (credMatch) hazardSignals.push([credMatch, 0.9, 'Request for sensitive credentials or PII']);

  const shortMatch = ['bit.ly', 'tinyurl', 'goo.gl', 't.co', 'is.gd', 'wa.me', 'qr code', 'scan qr'].find((s) => textLower.includes(s));
  const ipMatch = textLower.match(/https?:\/\/\d{1,3}(?:\.\d{1,3}){3}/);
  if (shortMatch) {
    hazardSignals.push([shortMatch, 0.85, 'Obfuscated short link or deceptive QR/redirect']);
  } else if (ipMatch) {
    hazardSignals.push([ipMatch[0], 0.92, 'Raw IP address link instead of official domain']);
  } else if (textLower.includes('http') && officialDomains.length === 0 && claimedGov) {
    hazardSignals.push(['http', 0.78, 'Non-government URL in alleged official notice']);
  }

  if (matchedUrgency.length >= 2 && ['arrest', 'frozen', 'warrant', 'seize'].some((t) => textLower.includes(t))) {
    hazardSignals.push([matchedUrgency[0], 0.72, 'Threat of arrest or asset freeze']);
  }

  hazardSignals.forEach(([term, , reason]) => addHighlight(term, 'Unsafe', reason));

  let hMax = 0.05;
  let excessHazard = 0.0;
  if (typeof meta.h_max === 'number') {
    hMax = meta.h_max;
    excessHazard = typeof meta.excess_hazard === 'number' ? meta.excess_hazard : 0.0;
  } else if (hazardSignals.length > 0) {
    const scores = hazardSignals.map((s) => s[1]).sort((a, b) => b - a);
    hMax = scores[0];
    excessHazard = scores.slice(1).reduce((sum, s) => sum + s, 0) * 0.5;
  }

  const conf = clamp01(typeof meta.text_extraction_confidence === 'number' ? meta.text_extraction_confidence : 1.0);

  // Deduplicate highlights
  const seen = new Set<string>();
  const uniqueHighlights = highlights
    .sort((a, b) => a.start - b.start)
    .filter((h) => {
      const k = `${h.start}:${h.end}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });

  if (isHardBlock === 1) {
    return {
      filename,
      extracted_text: docText,
      safety_score: 0.0,
      verdict_band: 'Unsafe',
      is_hard_block: 1,
      precheck_reasons: precheckReasons,
      text_extraction_confidence: roundTo(conf, 3),
      variables: {
        s_dkim: roundTo(clamp01(sDkim), 4),
        s_dom: roundTo(clamp01(sDom), 4),
        s_seal: roundTo(sealPresent ? clamp01(sSeal) : 0, 4),
        seal_present: sealPresent,
        brand_match: roundTo(sealPresent ? clamp01(brandMatch) : 1, 4),
        c_raw: 0,
        c_auth: 0,
        layout_discrepancy: roundTo(clamp01(layoutDiscrepancy), 4),
        c_layout: 0,
        base_score: 0,
        urgency_score: roundTo(clamp01(urgencyScore), 4),
        h_max: roundTo(clamp01(hMax), 4),
        excess_hazard: roundTo(Math.max(0, excessHazard), 4),
        action_hazard: 1,
        c_int: 0,
        r_raw: 0,
        attenuation: 1,
        r_ling: 0,
        p_ling: 0,
        r_int: 1,
        p_int: 0,
      },
      highlights: uniqueHighlights,
      actions: [
        { step: 1, action: 'Blocked by deterministic pre-check (threat hash, active payload, or DMARC p=reject failure).', urgency: 'High' },
        { step: 2, action: 'Confirm independently with the claimed issuing body using official .gov.in contacts—never via links inside this letter.', urgency: 'High' },
      ],
      file_type: filename.toLowerCase().endsWith('.eml') ? 'email' : 'text',
      retention_policy: 'volatile_ram_deleted',
      safe_notice: null,
    };
  }

  // Equations (1)-(12)
  const sDkimC = clamp01(sDkim);
  const sDomC = clamp01(sDom);
  const sSealC = sealPresent ? clamp01(sSeal) : 0.0;
  const mC = sealPresent ? clamp01(brandMatch) : 1.0;
  const dC = clamp01(layoutDiscrepancy);
  const uC = clamp01(urgencyScore);
  const hMaxC = clamp01(hMax);
  const eC = Math.max(0.0, excessHazard);

  const cRaw = 0.4 * sDkimC + 0.4 * sDomC + 0.2 * (sSealC * mC);
  const cAuth = clamp01(sealPresent ? cRaw * (0.25 + 0.75 * mC) : cRaw);
  const cLayout = 1.0 - dC;
  const baseScore = Math.pow(cAuth, W1_AUTHORITY) * Math.pow(cLayout, W2_LAYOUT);

  const hVal = clamp01(hMaxC + 0.15 * (1.0 - hMaxC) * Math.min(1.0, eC));
  const cInt = 1.0 - hVal;

  const rRaw = clamp01((uC - 0.2) / 0.8);
  const attenuation = 1.0 - 0.65 * cAuth * cInt;
  const rLing = rRaw * attenuation;
  const pLing = (1.0 - 0.75 * rLing) * Math.exp(-0.75 * rLing);

  const rInt = clamp01((hVal - 0.12) / 0.88);
  const pInt = Math.pow(1.0 - rInt, 1.3) * Math.exp(-1.2 * rInt);

  const rawS = Math.max(0, Math.min(100, 100.0 * baseScore * pLing * pInt));
  const safetyScore = rawS < 10 ? roundTo(rawS, 2) : roundTo(rawS, 1);

  let verdict: 'Safe' | 'Suspicious' | 'Unsafe';
  if (rawS < 50) {
    verdict = 'Unsafe';
  } else if (rawS < 75 || conf < 0.5) {
    verdict = 'Suspicious';
  } else {
    verdict = 'Safe';
  }

  const actions =
    verdict === 'Unsafe'
      ? [
          { step: 1, action: 'Do not transfer money, scan QR codes, or share OTP/Aadhaar/PAN credentials.', urgency: 'High' },
          { step: 2, action: 'Confirm independently with the claimed issuing body using official .gov.in portals—never use links inside this letter.', urgency: 'High' },
          { step: 3, action: 'Report suspected cyber fraud at cybercrime.gov.in or dial 1930.', urgency: 'Medium' },
        ]
      : verdict === 'Suspicious'
      ? [
          { step: 1, action: 'Treat this correspondence with caution and avoid paying or sharing PII until verified.', urgency: 'High' },
          { step: 2, action: 'Verify the reference/DIN/CNR number directly on e-Courts, Income Tax, or official portals.', urgency: 'Medium' },
        ]
      : [
          { step: 1, action: 'No critical hazards detected—still confirm any payment or deadline via the issuing body portal.', urgency: 'Low' },
          { step: 2, action: 'Note: A Safe rating indicates low heuristic risk, not cryptographic proof that a letter is genuine.', urgency: 'Low' },
        ];

  return {
    filename,
    extracted_text: docText,
    safety_score: safetyScore,
    verdict_band: verdict,
    is_hard_block: 0,
    precheck_reasons: [],
    text_extraction_confidence: roundTo(conf, 3),
    variables: {
      s_dkim: roundTo(sDkimC, 4),
      s_dom: roundTo(sDomC, 4),
      s_seal: roundTo(sSealC, 4),
      seal_present: sealPresent,
      brand_match: roundTo(mC, 4),
      c_raw: roundTo(cRaw, 4),
      c_auth: roundTo(cAuth, 4),
      layout_discrepancy: roundTo(dC, 4),
      c_layout: roundTo(cLayout, 4),
      base_score: roundTo(baseScore, 4),
      urgency_score: roundTo(uC, 4),
      h_max: roundTo(hMaxC, 4),
      excess_hazard: roundTo(eC, 4),
      action_hazard: roundTo(hVal, 4),
      c_int: roundTo(cInt, 4),
      r_raw: roundTo(rRaw, 4),
      attenuation: roundTo(attenuation, 4),
      r_ling: roundTo(rLing, 4),
      p_ling: roundTo(pLing, 4),
      r_int: roundTo(rInt, 4),
      p_int: roundTo(pInt, 4),
    },
    highlights: uniqueHighlights,
    actions,
    file_type: filename.toLowerCase().endsWith('.eml') ? 'email' : 'text',
    retention_policy: 'volatile_ram_deleted',
    safe_notice: verdict === 'Safe' ? 'A Safe rating does not constitute legal proof that a document is genuine.' : null,
  };
}
