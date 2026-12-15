/**
 * Client-side Gemini action-plan generation for static (GitHub Pages) deployments.
 *
 * In static mode there is no backend, so the PII-scrubbed query plus the
 * on-device-retrieved statutes are sent directly to Google Gemini.
 *
 * Key sources, in order:
 * 1. A visitor-supplied key (localStorage) — highest priority, if set.
 * 2. A built-in backup key pool (BUILTIN_KEY_POOL), populated at CI build
 *    time from GitHub repository secrets VITE_GEMINI_KEY_1/2/3. Keys are
 *    rotated across model attempts so one rate-limited/overloaded key
 *    does not block the request.
 *
 * Mirrors the backend pipeline (apps/api/src/services/rag.py, compose_action_plan):
 * same prompt shape, same JSON contract, and the same post-generation grounding
 * check — every section number cited in the plan must appear in the retrieved
 * clauses, otherwise the result is rejected and the deterministic fallback is used.
 *
 * Privacy model:
 * - Only PII-scrubbed text is sent (scrubbing happens on-device in pii.ts).
 * - The call is consent-gated by the UI.
 * - Keys embedded in the bundle are readable by visitors: restrict each key
 *   via Google Cloud / AI Studio quota and usage limits so they cannot be
 *   abused or billed at scale. Rotate the pool when limits are approached.
 */

const GEMINI_MODELS = [
  'gemini-3.8-flash',
  'gemini-flash-lite-latest',
  'gemini-3.1-flash-lite-preview',
];

const STORAGE_KEY = 'legaleyze_gemini_key';
const REQUEST_TIMEOUT_MS = 15_000;

/**
 * Built-in backup key pool, injected at CI build time from GitHub
 * repository secrets (VITE_GEMINI_KEY_1/2/3 in .github/workflows/static.yml).
 * A visitor-supplied key (localStorage) always takes priority; these are
 * used when the visitor has set none, and are rotated across model attempts
 * so a rate-limited key/model combination does not block the whole request.
 *
 * NOTE: Vite inlines VITE_* values into the public JS bundle, so any key
 * used this way is extractable by visitors. Keep the keys' request quotas
 * low (per-key/day limits in AI Studio / Google Cloud) so they cannot be
 * billed or abused at scale.
 */
const BUILTIN_KEY_POOL: string[] = [
  import.meta.env.VITE_GEMINI_KEY_1,
  import.meta.env.VITE_GEMINI_KEY_2,
  import.meta.env.VITE_GEMINI_KEY_3,
]
  .filter((k): k is string => typeof k === 'string' && k.trim().length >= 10)
  .map((k) => k.trim());

export function getStoredApiKey(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

/**
 * Resolve the effective key pool: the visitor's own localStorage key first
 * (highest priority), then the built-in backup pool injected at build time
 * (VITE_GEMINI_KEY_1/2/3). Deduplicated, non-empty only.
 */
export function getKeyPool(): string[] {
  const keys = new Set<string>([getStoredApiKey(), ...BUILTIN_KEY_POOL]);
  keys.delete('');
  return [...keys];
}

export function setStoredApiKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) {
      localStorage.setItem(STORAGE_KEY, trimmed);
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    /* private browsing mode — key simply won't persist */
  }
}

export interface RetrievedStatute {
  act: string;
  section: string;
  title: string;
  excerpt: string;
  guidance?: string;
}

export interface LlmActionPlan {
  summary: string;
  lawful_status: string;
  key_facts: string[];
  roadmap: Array<{ step: number; timing: string; action: string; urgency: string }>;
}

/**
 * Distinguishes "no key configured" from "key present but every model
 * attempt failed" so the UI can show the right error message.
 */
export type LlmOutcome =
  | { plan: LlmActionPlan }
  | { plan: null; reason: 'no_key' | 'rejected' };

/**
 * Thrown by the triage pipeline when the AI service was requested
 * (consent on) but is unavailable — so the UI surfaces an error instead of
 * silently substituting the scripted rule-based plan.
 */
export class TriageServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TriageServiceError';
  }
}

export interface GenerateOptions {
  sanitizedQuery: string;
  language: string;
  isEmergency: boolean;
  retrieved: RetrievedStatute[];
}

function buildClausesText(retrieved: RetrievedStatute[]): string {
  return retrieved
    .map((c) => `- ${c.act} (${c.section} — ${c.title}): ${c.excerpt}${c.guidance ? ` Guidance: ${c.guidance}` : ''}`)
    .join('\n');
}

function buildPrompt(opts: GenerateOptions, clausesText: string): string {
  return (
    "You are LegalEYEZ, an emergency legal triage assistant for India. " +
    "Respond STRICTLY using valid JSON with keys: " +
    '{"summary": string, "lawful_status": string, "key_facts": [string], ' +
    '"roadmap": [{"step": int, "timing": string, "action": string, "urgency": "High"|"Medium"}]}. ' +
    "Only cite provisions provided below. Do not give definitive legal verdicts; provide safe triage steps.\n\n" +
    `User language hint: ${opts.language}\n` +
    `Emergency detected: ${opts.isEmergency}\n` +
    `Anonymized situation: ${opts.sanitizedQuery}\n` +
    `Retrieved Indian statutes:\n${clausesText}`
  );
}

/**
 * Validate + normalize a parsed LLM response, including the grounding check.
 * Returns null when the response is unusable or cites sections outside the
 * retrieved clauses (hallucinated citations).
 */
function normalizeAndGround(
  raw: unknown,
  clausesText: string
): LlmActionPlan | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const p = raw as Record<string, unknown>;

  const summary = typeof p.summary === 'string' ? p.summary.trim() : '';
  const lawfulStatus = typeof p.lawful_status === 'string' ? p.lawful_status.trim() : '';
  if (!summary || !lawfulStatus) return null;

  const keyFacts = Array.isArray(p.key_facts) ? p.key_facts.map(String).slice(0, 4) : [];

  const roadmap: LlmActionPlan['roadmap'] = Array.isArray(p.roadmap)
    ? p.roadmap.slice(0, 4).map((entry, i) => {
        const s = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<string, unknown>;
        return {
          step: typeof s.step === 'number' ? s.step : i + 1,
          timing: typeof s.timing === 'string' ? s.timing : '',
          action: typeof s.action === 'string' ? s.action : '',
          urgency: typeof s.urgency === 'string' ? s.urgency : 'Medium',
        };
      })
    : [];
  if (roadmap.length === 0) return null;

  // Grounding: any section reference the model cites must correspond to a
  // section code present in the retrieved clauses. We check the section
  // *code* (digits + optional letter), not the verbatim string, because
  // the corpus uses irregular labels ("Sections 66C & 66D",
  // "Section 115 & Section 351") and models rephrase ("Section 66C").
  const SECTION_REF_RE = /[Ss]ections?\s+(\d+[A-Z]?)/g;
  const citedCodes: string[] = [];
  const collectCodes = (text: string) => {
    for (const m of text.matchAll(SECTION_REF_RE)) {
      citedCodes.push(m[1]);
    }
  };
  for (const fact of keyFacts) collectCodes(fact);
  for (const s of roadmap) collectCodes(s.action);

  const groundingOk =
    citedCodes.length === 0 ||
    citedCodes.every((code) => {
      const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      // Require the code with digit boundaries so e.g. "63" does not
      // accidentally satisfy a citation of "Section 635".
      return new RegExp(`(?<!\\d)${escaped}(?!\\d)`).test(clausesText);
    });
  if (!groundingOk) return null;

  return {
    summary,
    lawful_status: lawfulStatus,
    key_facts: keyFacts,
    roadmap,
  };
}

/**
 * Generate an AI action plan via Gemini, rotating a pool of keys.
 *
 * Attempts run model-first with key rotation: each model is tried with
 * every key in the pool before moving to the next model, so a rate-limited
 * key or an overloaded model (503 "high demand") is skipped in favour of
 * the next key/model combination. Total attempts are capped so a fully
 * degraded service fails fast rather than hammering the API.
 *
 * Outcomes:
 * - no keys available at all            → { plan: null, reason: 'no_key' }
 * - all attempts failed / grounding
 *   rejected                            → { plan: null, reason: 'rejected' }
 * - success                             → { plan: LlmActionPlan }
 *
 * Callers that *requested* AI (consent on) must surface a service error when
 * plan is null — never silently substitute the scripted fallback.
 */
export async function generateActionPlan(opts: GenerateOptions): Promise<LlmOutcome> {
  const pool = getKeyPool();
  if (pool.length === 0) return { plan: null, reason: 'no_key' };

  const clausesText = buildClausesText(opts.retrieved);
  const prompt = buildPrompt(opts, clausesText);

  const MAX_ATTEMPTS = 9;
  let attempts = 0;

  outer: for (const model of GEMINI_MODELS) {
    let modelUnusable = false;
    for (const key of pool) {
      if (attempts >= MAX_ATTEMPTS) break outer;
      attempts += 1;

      // A 4xx means this model+key combo can never succeed for this request
      // (bad model alias, missing access): skip the remaining keys for this
      // model so the attempt budget reaches the next model.
      if (modelUnusable) break;
      const result = await tryModelCall(model, key, prompt, clausesText);
      if (result.plan) return { plan: result.plan };
      if (result.unusable) modelUnusable = true;
    }
  }

  return { plan: null, reason: 'rejected' };
}

/**
 * One model + one key attempt.
 * - plan: the grounded plan on success
 * - unusable: true when the HTTP 4xx makes this model permanently unusable
 *   for this request (skip remaining keys for the model); false for
 *   retryable 5xx/429/network failures (try the next key).
 */
async function tryModelCall(
  model: string,
  key: string,
  prompt: string,
  clausesText: string
): Promise<{ plan: LlmActionPlan | null; unusable: boolean }> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let parsed: unknown = null;
  let unusable = false;
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.2,
          thinkingConfig: { thinkingBudget: 0 },
        },
      }),
      signal: controller.signal,
    });
    if (resp.ok) {
      const data = await resp.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (typeof text === 'string') {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = null;
        }
      }
    } else if (resp.status >= 400 && resp.status < 500) {
      // 4xx (bad model alias / no access / malformed request) won't succeed
      // on retry with a different key — mark the model unusable.
      unusable = resp.status !== 429; // 429 is throttling: retryable with next key
    }
    // 5xx (503 high demand / 500) → retryable, fall through to next key/model.
  } catch {
    /* network/timeout/CORS — try the next key/model */
  } finally {
    clearTimeout(timer);
  }

  const plan = parsed !== null ? normalizeAndGround(parsed, clausesText) : null;
  return { plan, unusable: unusable && plan === null };
}
