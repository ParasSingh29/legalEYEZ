import type { FeatureExtractionPipeline, Tensor } from '@xenova/transformers';
import { TriageServiceError, generateActionPlan } from '@/lib/llm';
import type { LlmActionPlan } from '@/lib/llm';
import corpusData from '@/data/indian_statutes.json';
import { sanitizePIILocally } from '@/lib/pii';

/**
 * Keywords that indicate an immediate physical-safety or fraud/cybercrisis
 * situation, triggering the emergency banner and raised urgency.
 */
const EMERGENCY_TERMS: string[] = [
  '112', '911', '1930',
  'attack', 'assault', 'violence', 'beaten', 'bleeding', 'accident',
  'threat', 'threaten', 'threatened', 'threats',
  'emergency', 'kidnap', 'kidnapped', 'abduction', 'abducted',
  'injury', 'hurt', 'injured',
  'fraud', 'scam', 'cheat', 'cheating', 'cyber', 'phishing', 'extortion',
  'stalking', 'harassment', 'domestic violence', 'physical safety',
];

const DIALECT_SYNONYMS: Record<string, string> = {
  kiraya: 'rent landlord tenant',
  makaan: 'house flat landlord tenant',
  ghar: 'house flat home landlord',
  malik: 'landlord owner',
  tankha: 'salary wages unpaid',
  vetan: 'salary wages',
  kamai: 'wages salary',
  paise: 'money payment unpaid refund',
  paisa: 'money payment refund',
  dhoka: 'fraud cheating scam',
  dhamki: 'threat extortion intimidation',
  chot: 'injury hurt assault',
  maar: 'assault violence hurt',
  thana: 'police station fir',
  vakil: 'lawyer advocate legal aid',
  khabar: 'notice complaint',
  naukri: 'employer workplace salary termination',
};

/**
 * Embed a text string using Xenova all-MiniLM-L6-v2 model.
 * Returns a float32 array embedding vector.
 */
let extractor: FeatureExtractionPipeline | null = null;

async function getExtractor() {
  if (extractor) return extractor;
  const { pipeline } = await import('@xenova/transformers');
  extractor = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
  return extractor;
}

async function embedText(text: string): Promise<Float32Array> {
  // Use the Xenova Transformers model for semantic embeddings
  const model = await getExtractor();

  // Encode the text - v2 feature-extraction returns a Tensor
  const result: Tensor = await model(text, {
    pooling: 'mean',
    normalize: true, // L2 normalization for cosine similarity
  });

  // @xenova/transformers v2 tensor.data is a Float32Array
  return result.data as Float32Array;
}

/**
 * Pre-compute and cache statute embeddings.
 * This runs once and keeps embeddings in memory only (zero-retention).
 * Embeddings are NOT persisted to disk or database.
 */
const statuteEmbeddingsCache: Map<string, { embedding: Float32Array; statute: any }> = new Map();

async function getOrComputeStatuteEmbedding(statute: any): Promise<{ embedding: Float32Array; statute: any }> {
  const cacheKey = statute.id;
  if (statuteEmbeddingsCache.has(cacheKey)) {
    return statuteEmbeddingsCache.get(cacheKey)!;
  }

  // Build rich text from statute fields for embedding
  const textForEmbedding = [
    statute.act,
    statute.section,
    statute.title,
    statute.category.replace('_', ' '),
    ...(statute.keywords || []),
    statute.excerpt,
    statute.guidance,
  ].join(' ');

  const embedding = await embedText(textForEmbedding);

  // Store in memory only - will be garbage collected when process exits
  const result = { embedding, statute };
  statuteEmbeddingsCache.set(cacheKey, result);

  return result;
}

/**
 * Compute cosine similarity between two L2-normalized vectors.
 */
function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
  }
  // Both vectors are L2-normalized (from the model's normalize:true option),
  // so cosine similarity = dot product
  return dot;
}

/**
 * Run semantic-accurate triage using embeddings-based retrieval.
 *
 * Replaces the existing TF-IDF/n-gram logic with an embedding-based pipeline
 * using Xenova/all-MiniLM-L6-v2 model.
 *
 * Zero-retention guarantee: Embeddings are computed in-memory only and
 * are NOT stored persistently on the server. They are garbage collected
 * when the process exits.
 */
export async function runLocalTriage(
  queryText: string,
  language: string,
  latitude: number | null,
  longitude: number | null,
  consentHostedLlm: boolean = true
) {
  const started = performance.now();
  const pii = sanitizePIILocally(queryText);
  const sanitized = pii.sanitizedText;
  const lower = sanitized.toLowerCase();
  const isEmergency = EMERGENCY_TERMS.some((term) => lower.includes(term));

  // Sanitize query for embedding (same preprocessing as statutes)
  const queryForEmbedding = lower;

  // Get top 3 statutes via semantic similarity
  const statutes = corpusData.statutes;

  // Compute query embedding once
  const queryEmbedding = await embedText(queryForEmbedding);

  // Score each statute against the query
  const similarities: Array<{ statute: any; similarity: number }> = [];

  for (const statute of statutes) {
    const { embedding } = await getOrComputeStatuteEmbedding(statute);
    const sim = cosineSimilarity(queryEmbedding, embedding);
    similarities.push({ statute, similarity: sim });
  }

  // Sort by similarity descending
  similarities.sort((a, b) => b.similarity - a.similarity);

  // Apply confidence score gate: if top similarity < 0.35, flag low confidence
  const topSimilarity = similarities[0]?.similarity ?? 0;
  const confidenceGateTriggered = topSimilarity < 0.35;

  const ranked = similarities.slice(0, 3);
  const primary = ranked[0]?.statute;

  // AI-generated narrative (Gemini, visitor's key, consent-gated).
  // On-device retrieval above provides the grounding: the model may only cite
  // the retrieved statutes, and any cited section is re-checked against them
  // (see llm.ts).
  //
  // Policy: when the user opts into AI (consent on) but the AI service is
  // unavailable (no key, or all model attempts / grounding failed), we DO NOT
  // silently substitute the scripted rule-based plan. Instead we surface an
  // explicit "AI service unavailable" error so the user knows the AI answer
  // did not arrive. The rule-based plan is used only when consent is off.
  let llmPlan: LlmActionPlan | null = null;
  if (consentHostedLlm) {
    const outcome = await generateActionPlan({
      sanitizedQuery: sanitized,
      language,
      isEmergency,
      retrieved: ranked.map((r) => ({
        act: r.statute.act,
        section: r.statute.section,
        title: r.statute.title,
        excerpt: r.statute.excerpt,
        guidance: r.statute.guidance,
      })),
    });
    if (outcome.plan) {
      llmPlan = outcome.plan;
    } else if (outcome.reason === 'no_key') {
      throw new TriageServiceError(
        'AI service not available: no API keys are configured (all backup keys unavailable). Add a Gemini key in the key field below, or retry shortly.'
      );
    } else {
      throw new TriageServiceError(
        'AI service currently unavailable due to heavy load or a failed response. Please try again in a moment.'
      );
    }
  }
  const llmUsed = llmPlan !== null;

  let authorities = [
    {
      name: 'National Emergency Response (Police / Medical)',
      distance: 'Emergency Dispatch',
      address: 'Pan-India Toll-Free Emergency Response (Dial 112)',
      phone: '112',
      directions_url: 'https://www.openstreetmap.org/search?query=police%20station%20India',
    },
    {
      name: 'National Cyber Crime Helpline & Cell',
      distance: '24x7 Desk',
      address: 'National Cyber Crime Reporting Portal (cybercrime.gov.in)',
      phone: '1930',
      directions_url: 'https://www.openstreetmap.org/search?query=cyber%20crime%20police%20station%20India',
    },
    {
      name: 'District Legal Services Authority (NALSA)',
      distance: 'Nearest Court Complex',
      address: 'Free Legal Aid Desk — District Court Complex',
      phone: '15100',
      directions_url: 'https://www.openstreetmap.org/search?query=district%20court%20India',
    },
  ];

  if (latitude !== null && longitude !== null) {
    try {
      const overpassQuery =
        `[out:json][timeout:3];(` +
        `node["amenity"="police"](around:5000,${latitude},${longitude});` +
        `node["amenity"="courthouse"](around:8000,${latitude},${longitude});` +
        `node["office"="lawyer"](around:6000,${latitude},${longitude}););out center 4;`;
      const resp = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        body: new URLSearchParams({ data: overpassQuery }),
      });
      if (resp.ok) {
        const data = await resp.json();
        const mapped = (data.elements ?? [])
          .slice(0, 4)
          .map((el: any) => {
            const lat = el.lat ?? el.center?.lat;
            const lon = el.lon ?? el.center?.lon;
            if (lat == null || lon == null) return null;
            const amenity = el.tags?.amenity || el.tags?.office || 'authority';
            return {
              name: el.tags?.name || `Nearest ${amenity}`,
              distance: 'Nearby (<5 km)',
              address: [el.tags?.['addr:street'], el.tags?.['addr:city']].filter(Boolean).join(', ') || `Lat ${lat.toFixed(4)}, Lon ${lon.toFixed(4)}`,
              phone: el.tags?.phone || (amenity === 'police' ? '112' : '15100'),
              directions_url: `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${latitude}%2C${longitude}%3B${lat}%2C${lon}`,
            };
          })
          .filter(Boolean);
        if (mapped.length > 0) {
          authorities = mapped;
        }
      }
    } catch {
      // Keep pan-India fallback authorities
    }
  }

  const latency = Math.round(((performance.now() - started) / 1000) * 1000) / 1000;

  // Fallback (rule-based) narrative — used when the AI plan is unavailable.
  const fallbackSummary = primary
    ? `Triage summary (${language.toUpperCase()}): Potential issue involving ${primary.title} (${primary.act}).`
    : `Triage summary (${language.toUpperCase()}): ${sanitized.slice(0, 120)}`;
  const fallbackStatus =
    primary?.guidance ?? 'Document the timeline, preserve original evidence, and seek qualified legal aid.';

  return {
    summary: llmPlan ? llmPlan.summary : fallbackSummary,
    applicable_laws: ranked.map((r) => ({
      ...r.statute,
      similarity: Number(r.similarity.toFixed(4)),
    })),
    assessment: {
      lawful_status: llmPlan ? llmPlan.lawful_status : fallbackStatus,
      confidence: llmUsed
        ? (confidenceGateTriggered ? 'AI (low retrieval confidence)' : 'AI (high retrieval confidence)')
        : confidenceGateTriggered
          ? 'Rule-based (low retrieval confidence)'
          : 'Rule-based',
      key_facts: llmPlan ? llmPlan.key_facts : ranked.map((r) => `${r.statute.section} (${r.statute.act})`),
    },
    roadmap: llmPlan
      ? llmPlan.roadmap
      : [
          {
            step: 1,
            timing: 'Now',
            action: primary ? primary.guidance : 'Ensure immediate safety and preserve all original records.',
            urgency: 'High',
          },
          {
            step: 2,
            timing: 'Within 24 Hours',
            action: 'Preserve unedited digital evidence (Section 63 BSA 2023) and file a formal report or Zero FIR (Section 173 BNSS).',
            urgency: isEmergency ? 'High' : 'Medium',
          },
          {
            step: 3,
            timing: 'Next Steps',
            action: 'Contact the nearest Legal Services Authority (NALSA Helpline 15100) or qualified advocate.',
            urgency: 'Medium',
          },
        ],
    authorities,
    emergency_flags: {
      is_emergency: isEmergency,
      banner: isEmergency
        ? 'EMERGENCY DETECTED: Immediate danger or fraud indicators found. Call 112 (National Emergency) or 1930 (Cyber Helpline).'
        : null,
    },
    privacy: {
      sanitized_query: sanitized,
      redacted_types: pii.redactedTypes,
      retention_policy: 'volatile_ram_deleted', // Embeddings computed in-memory only, never persisted
      hosted_llm_used: llmUsed,
    },
    latency_seconds: latency,
    confidence_score: topSimilarity, // Exposed for UI confidence display
    disclaimer:
      'Information and emergency triage only — not formal legal advice. Consult an enrolled Advocate or Legal Services Authority (15100).',
  };
}