/**
 * Client-side Gemini action-plan generation for static (GitHub Pages) deployments.
 *
 * In static mode there is no backend, so the PII-scrubbed query plus the
 * on-device-retrieved statutes are sent directly to Google Gemini using a
 * user-supplied API key that is stored only in this browser (localStorage).
 *
 * Mirrors the backend pipeline (apps/api/src/services/rag.py, compose_action_plan):
 * same prompt shape, same JSON contract, and the same post-generation grounding
 * check — every section number cited in the plan must appear in the retrieved
 * clauses, otherwise the result is rejected and the deterministic fallback is used.
 *
 * Privacy model:
 * - Only PII-scrubbed text is sent (scrubbing happens on-device in pii.ts).
 * - The call is consent-gated by the UI.
 * - No key is committed to the repo; keys live per-browser in localStorage.
 *   A build-time VITE_GEMINI_API_KEY is honoured if set, but it becomes part of
 *   the public JS bundle — restrict such a key via Google Cloud quotas.
 */

const GEMINI_MODELS = [
  'gemini-3.8-flash',
  'gemini-flash-lite-latest',
  'gemini-3.1-flash-lite-preview',
];

const STORAGE_KEY = 'legaleyze_gemini_key';
const REQUEST_TIMEOUT_MS = 15_000;

export function getStoredApiKey(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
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

/**
 * Resolve the effective API key: localStorage first, then build-time env.
 * Note: any key returned here will be visible to the user's browser.
 */
export function getGeminiApiKey(): string {
  return getStoredApiKey() || ((import.meta.env.VITE_GEMINI_API_KEY as string | undefined) ?? '');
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

  // Grounding: every cited section reference must exist in the retrieved clauses.
  const cited: string[] = [];
  for (const fact of keyFacts) {
    const trimmed = fact.trim();
    if (trimmed) cited.push(trimmed);
  }
  for (const s of roadmap) {
    const matches = s.action.match(/[Ss]ection\s+\d+[A-Z]?/g);
    if (matches) cited.push(...matches);
  }
  const groundingOk =
    cited.length === 0 || cited.every((c) => clausesText.includes(c));
  if (!groundingOk) return null;

  return {
    summary,
    lawful_status: lawfulStatus,
    key_facts: keyFacts,
    roadmap,
  };
}

/**
 * Generate an AI action plan via Gemini.
 *
 * - no key available            → { plan: null, reason: 'no_key' }
 * - key present, all attempts
 *   failed or grounding rejected → { plan: null, reason: 'rejected' }
 * - success                     → { plan: LlmActionPlan }
 *
 * Callers that *requested* AI (consent on) must surface a service error when
 * plan is null — never silently substitute the scripted fallback.
 */
export async function generateActionPlan(opts: GenerateOptions): Promise<LlmOutcome> {
  const key = getGeminiApiKey();
  if (!key || key.length < 10) return { plan: null, reason: 'no_key' };

  const clausesText = buildClausesText(opts.retrieved);
  const prompt = buildPrompt(opts, clausesText);

  for (const model of GEMINI_MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    let parsed: unknown = null;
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
      }
    } catch {
      /* network/timeout/CORS — try the next model */
    } finally {
      clearTimeout(timer);
    }

    const plan = parsed !== null ? normalizeAndGround(parsed, clausesText) : null;
    if (plan) return { plan };
  }

  return { plan: null, reason: 'rejected' };
}
