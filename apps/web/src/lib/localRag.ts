import corpusData from '@/data/indian_statutes.json';
import { sanitizePIILocally } from '@/lib/pii';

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

const EMERGENCY_TERMS = [
  'attack', 'accident', 'suicide', 'threat', 'violence', 'assault',
  'cyber crime', 'fraud', 'extortion', 'lockout', 'evict', 'dhamki', 'dhoka',
];

function tokenize(text: string): string[] {
  const raw = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const expanded: string[] = [];
  for (const tok of raw) {
    expanded.push(tok);
    if (DIALECT_SYNONYMS[tok]) {
      expanded.push(...DIALECT_SYNONYMS[tok].split(' '));
    }
    if (tok.length >= 4) {
      for (let i = 0; i <= tok.length - 3; i++) {
        expanded.push(`_${tok.slice(i, i + 3)}`);
      }
    }
  }
  return expanded;
}

export async function runLocalTriage(
  queryText: string,
  language: string,
  latitude: number | null,
  longitude: number | null
) {
  const started = performance.now();
  const pii = sanitizePIILocally(queryText);
  const sanitized = pii.sanitizedText;
  const lower = sanitized.toLowerCase();
  const isEmergency = EMERGENCY_TERMS.some((term) => lower.includes(term));

  const statutes = corpusData.statutes;
  const docTokens = statutes.map((s) =>
    tokenize([s.act, s.section, s.title, s.category.replace('_', ' '), ...s.keywords, s.excerpt, s.guidance].join(' '))
  );

  const df = new Map<string, number>();
  docTokens.forEach((toks) => {
    new Set(toks).forEach((t) => df.set(t, (df.get(t) ?? 0) + 1));
  });

  const nDocs = statutes.length;
  const idf = (term: string) => Math.log((1 + nDocs) / (1 + (df.get(term) ?? 0))) + 1;

  const toVec = (toks: string[]) => {
    const tf = new Map<string, number>();
    toks.forEach((t) => tf.set(t, (tf.get(t) ?? 0) + 1));
    let normSq = 0;
    const weighted = new Map<string, number>();
    tf.forEach((count, term) => {
      if (!df.has(term)) return;
      const w = count * idf(term);
      weighted.set(term, w);
      normSq += w * w;
    });
    const norm = Math.sqrt(normSq);
    if (norm > 0) {
      weighted.forEach((v, k) => weighted.set(k, v / norm));
    }
    return weighted;
  };

  const qVec = toVec(tokenize(sanitized));
  const ranked = statutes
    .map((stat, idx) => {
      const dVec = toVec(docTokens[idx]);
      let dot = 0;
      qVec.forEach((qv, term) => {
        const dv = dVec.get(term);
        if (dv) dot += qv * dv;
      });
      return {
        act: stat.act,
        section: stat.section,
        title: stat.title,
        excerpt: stat.excerpt,
        guidance: stat.guidance,
        similarity: Math.round(dot * 1000) / 1000,
      };
    })
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, 3);

  const primary = ranked[0];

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

  return {
    summary: primary
      ? `Triage summary (${language.toUpperCase()}): Potential issue involving ${primary.title} (${primary.act}).`
      : `Triage summary (${language.toUpperCase()}): ${sanitized.slice(0, 120)}`,
    applicable_laws: ranked,
    assessment: {
      lawful_status: primary
        ? primary.guidance
        : 'Document the timeline, preserve original evidence, and seek qualified legal aid.',
      confidence: primary && primary.similarity >= 0.15 ? 'High' : 'Moderate',
      key_facts: ranked.map((r) => `${r.section} (${r.act})`),
    },
    roadmap: [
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
      retention_policy: 'volatile_ram_deleted',
      hosted_llm_used: false,
    },
    latency_seconds: latency,
    disclaimer:
      'Information and emergency triage only — not formal legal advice. Consult an enrolled Advocate or Legal Services Authority (15100).',
  };
}
