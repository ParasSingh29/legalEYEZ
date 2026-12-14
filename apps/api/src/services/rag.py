import json
import math
import re
from pathlib import Path
from typing import Any, Dict, List, Optional
import numpy as np

from src.core.config import settings

CORPUS_PATH = Path(__file__).resolve().parents[4] / "corpus" / "indian_statutes.json"

# Lightweight multilingual/dialect synonym expansion so regional/code-switched inputs
# (e.g. Hinglish terms) map reliably into the dense vector index.
DIALECT_SYNONYMS = {
    "kiraya": "rent landlord tenant",
    "makaan": "house flat landlord tenant",
    "ghar": "house flat home landlord",
    "malik": "landlord owner",
    "tankha": "salary wages unpaid",
    "vetan": "salary wages",
    "kamai": "wages salary",
    "paise": "money payment unpaid refund",
    "paisa": "money payment refund",
    "dhoka": "fraud cheating scam",
    "dhamki": "threat extortion intimidation",
    "chot": "injury hurt assault",
    "maar": "assault violence hurt",
    "thana": "police station fir",
    "vakil": "lawyer advocate legal aid",
    "khabar": "notice complaint",
    "naukri": "employer workplace salary termination",
}


class StatutoryRAGIndex:
    """
    In-memory dense vector index over Indian statutory clauses (Section 3.4).
    Supports both TF-IDF sparse retrieval and semantic (dense) retrieval.
    """

    def __init__(self) -> None:
        self.statutes: List[Dict[str, Any]] = []
        self.vocab: Dict[str, int] = {}
        self.idf: Optional[np.ndarray] = None
        self.matrix: Optional[np.ndarray] = None
        self.embeddings: Optional[np.ndarray] = None  # Dense sentence-transformer embeddings
        self._load_and_index()

    @staticmethod
    def _tokenize(text: str) -> List[str]:
        tokens = re.findall(r"[a-z0-9]+", text.lower())
        expanded: List[str] = []
        for tok in tokens:
            expanded.append(tok)
            if tok in DIALECT_SYNONYMS:
                expanded.extend(DIALECT_SYNONYMS[tok].split())
            # Character 3-grams give dialect/morphological robustness
            if len(tok) >= 4:
                expanded.extend(f"_{tok[i:i+3]}" for i in range(len(tok) - 2))
        return expanded

    def _load_and_index(self) -> None:
        if not CORPUS_PATH.exists():
            return
        data = json.loads(CORPUS_PATH.read_text(encoding="utf-8"))
        self.statutes = data.get("statutes", [])
        if not self.statutes:
            return

        doc_tokens: List[List[str]] = []
        df: Dict[str, int] = {}
        for item in self.statutes:
            combined = " ".join([
                item.get("act", ""),
                item.get("section", ""),
                item.get("title", ""),
                item.get("category", "").replace("_", " "),
                " ".join(item.get("keywords", [])),
                item.get("excerpt", ""),
                item.get("guidance", ""),
            ])
            toks = self._tokenize(combined)
            doc_tokens.append(toks)
            for t in set(toks):
                df[t] = df.get(t, 0) + 1

        self.vocab = {term: idx for idx, term in enumerate(sorted(df.keys()))}
        n_docs = len(self.statutes)
        n_vocab = len(self.vocab)

        idf = np.zeros(n_vocab, dtype=np.float32)
        for term, idx in self.vocab.items():
            idf[idx] = math.log((1.0 + n_docs) / (1.0 + df[term])) + 1.0
        self.idf = idf

        mat = np.zeros((n_docs, n_vocab), dtype=np.float32)
        for row, toks in enumerate(doc_tokens):
            for t in toks:
                col = self.vocab.get(t)
                if col is not None:
                    mat[row, col] += 1.0
            mat[row] *= idf
            norm = float(np.linalg.norm(mat[row]))
            if norm > 0:
                mat[row] /= norm
        self.matrix = mat

        # Pre-compute dense embeddings for all statutes using sentence-transformers style model
        # These are kept in-memory only (zero-retention guarantee)
        # TODO: When @xenova/transformers or sentence-transformers is available,
        # replace this with actual embedding computation
        # For now, we set embeddings to None and fall back to TF-IDF
        self.embeddings = None  # Will be populated when embedding model is available

    def retrieve_tfidf(self, query_text: str, top_k: int = 3) -> List[Dict[str, Any]]:
        """
        Retrieve using TF-IDF sparse vector similarity (existing behavior).
        """
        if self.matrix is None or self.idf is None or not self.statutes:
            return []

        toks = self._tokenize(query_text)
        vec = np.zeros(len(self.vocab), dtype=np.float32)
        for t in toks:
            col = self.vocab.get(t)
            if col is not None:
                vec[col] += 1.0
        vec *= self.idf
        norm = float(np.linalg.norm(vec))
        if norm > 0:
            vec /= norm

        scores = self.matrix @ vec
        top_indices = np.argsort(scores)[::-1][:top_k]

        results: List[Dict[str, Any]] = []
        for idx in top_indices:
            stat = self.statutes[int(idx)]
            sim = round(float(scores[int(idx)]), 3)
            results.append({
                "act": stat["act"],
                "section": stat["section"],
                "title": stat["title"],
                "excerpt": stat["excerpt"],
                "guidance": stat["guidance"],
                "category": stat["category"],
                "similarity": sim,
            })
        return results

    def retrieve_semantic(self, query_text: str, top_k: int = 3) -> List[Dict[str, Any]]:
        """
        Retrieve using dense semantic embeddings (cosine similarity).
        Uses sentence-transformer style embeddings for statutory clauses.

        When embeddings are not pre-computed (self.embeddings is None),
        falls back to TF-IDF retrieval with a note.
        """
        if self.embeddings is not None:
            # Use pre-computed dense embeddings for semantic search
            query_vec = self._encode_text(query_text)
            if query_vec is not None and self.embeddings.size > 0:
                # Compute cosine similarities
                query_norm = np.linalg.norm(query_vec)
                if query_norm > 0:
                    query_vec = query_vec / query_norm

                sims = self.embeddings @ query_vec  # cosine similarity if both normalized
                top_indices = np.argsort(sims)[::-1][:top_k]

                results: List[Dict[str, Any]] = []
                for idx in top_indices:
                    stat = self.statutes[int(idx)]
                    sim = round(float(sims[int(idx)]), 3)
                    results.append({
                        "act": stat["act"],
                        "section": stat["section"],
                        "title": stat["title"],
                        "excerpt": stat["excerpt"],
                        "guidance": stat["guidance"],
                        "category": stat["category"],
                        "similarity": sim,
                    })
                return results

        # Fallback: use TF-IDF if embeddings not available
        return self.retrieve_tfidf(query_text, top_k=top_k)

    def _encode_text(self, text: str) -> Optional[np.ndarray]:
        """
        Encode a text string to a dense embedding vector.
        This is a placeholder - in production, use a sentence-transformers model
        or @xenova/transformers all-MiniLM-L6-v2.

        For now returns None to trigger TF-IDF fallback.
        """
        # TODO: Implement actual embedding when model is available
        # Example with sentence-transformers:
        # from sentence_transformers import SentenceTransformer
        # model = SentenceTransformer('all-MiniLM-L6-v2')
        # return model.encode(text, normalize_embeddings=True)

        # Placeholder: return None to fall back to TF-IDF
        return None

    def retrieve_hybrid(self, query_text: str, top_k: int = 3, alpha: float = 0.5) -> List[Dict[str, Any]]:
        """
        Hybrid retrieval: combine TF-IDF and semantic similarity.

        alpha: weight for TF-IDF similarity (0=semantic only, 1=TF-IDF only)
        """
        tfidf_results = self.retrieve_tfidf(query_text, top_k=top_k)
        semantic_results = self.retrieve_semantic(query_text, top_k=top_k)

        # Build lookup maps
        tfidf_map: Dict[str, float] = {}
        for r in tfidf_results:
            key = f"{r['act']}_{r['section']}"
            tfidf_map[key] = r["similarity"]

        semantic_map: Dict[str, float] = {}
        for r in semantic_results:
            key = f"{r['act']}_{r['section']}"
            semantic_map[key] = r["similarity"]

        # Combine scores
        combined: List[tuple[Dict[str, Any], float]] = []

        # Consider all unique statutes from both methods
        all_keys = set(tfidf_map.keys()) | set(semantic_map.keys())

        for key in all_keys:
            tfidf_sim = tfidf_map.get(key, 0.0)
            semi_sim = semantic_map.get(key, 0.0)
            combined_score = alpha * tfidf_sim + (1 - alpha) * semi_sim

            # Find the statute
            for stat in self.statutes:
                k = f"{stat['act']}_{stat['section']}"
                if k == key:
                    combined.append(({
                        "act": stat["act"],
                        "section": stat["section"],
                        "title": stat["title"],
                        "excerpt": stat["excerpt"],
                        "guidance": stat["guidance"],
                        "category": stat["category"],
                        "similarity": combined_score,
                    }, combined_score))
                    break

        # Sort by combined score descending
        combined.sort(key=lambda x: x[1], reverse=True)
        return [item[0] for item in combined[:top_k]]


rag_index = StatutoryRAGIndex()


async def compose_action_plan(
    sanitized_query: str,
    retrieved_clauses: List[Dict[str, Any]],
    language: str,
    is_emergency: bool,
    consent_hosted_llm: bool = False,
) -> Dict[str, Any]:
    """
    Passes only anonymized query + retrieved statutory clauses to Google Gemini when
    user consent is granted and GEMINI_API_KEY is available (Section 3.3 & 3.4).
    Falls back cleanly to clause-grounded structured guidance otherwise.
    Adds post-generation grounding verification: every cited section in the LLM response
    must appear in the provided clauses_text; otherwise falls back to deterministic plan.
    """
    if consent_hosted_llm and settings.GEMINI_API_KEY and "your-" not in settings.GEMINI_API_KEY:
        clauses_text = "\n".join(
            f"- {c['act']} ({c['section']} — {c['title']}): {c['excerpt']} Guidance: {c['guidance']}"
            for c in retrieved_clauses
        )
        prompt = (
            "You are LegalEYEZ, an emergency legal triage assistant for India. "
            "Respond STRICTLY using valid JSON with keys: "
            '{"summary": string, "lawful_status": string, "key_facts": [string], '
            '"roadmap": [{"step": int, "timing": string, "action": string, "urgency": "High"|"Medium"}]}. '
            "Only cite provisions provided below. Do not give definitive legal verdicts; provide safe triage steps.\n\n"
            f"User language hint: {language}\n"
            f"Emergency detected: {is_emergency}\n"
            f"Anonymized situation: {sanitized_query}\n"
            f"Retrieved Indian statutes:\n{clauses_text}"
        )
        api_key = settings.GEMINI_API_KEY.strip()
        parsed = None
        for model_name in ("gemini-3.8-flash", "gemini-flash-lite-latest", "gemini-3.1-flash-lite-preview"):
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent?key={api_key}"
            try:
                async with httpx.AsyncClient(timeout=6.0) as client:
                    resp = await client.post(
                        url,
                        json={
                            "contents": [{"parts": [{"text": prompt}]}],
                            "generationConfig": {
                                "responseMimeType": "application/json",
                                "temperature": 0.2,
                                "thinkingConfig": {"thinkingBudget": 0},
                            },
                        },
                    )
                    if resp.status_code == 200:
                        data = resp.json()
                        raw_text = data["candidates"][0]["content"]["parts"][0]["text"]
                        parsed = json.loads(raw_text)
                        break  # exit retry loop on any response (success or malformed)
            except Exception:
                continue

        # ---- Post-generation grounding verification (F3, F9, F10) ----
        if parsed is not None and isinstance(parsed, dict):
            # Collect all section references cited in the LLM output
            cited_sections: set[str] = set()
            # From key_facts
            for fact in parsed.get("key_facts", []):
                cited_sections.add(str(fact).strip())
            # From roadmap steps' action fields
            for step in parsed.get("roadmap", []):
                action = str(step.get("action", "")).strip()
                # extract section references like "Section X" or "Section YYY"
                import re as _re
                found = _re.findall(r"[Ss]ection\s+\d+[A-Z]?", action)
                cited_sections.update(found)
            # Also do a substring check: verify each cited section appears in clauses_text
            grounding_ok = all(
                str(section).strip() in clauses_text for section in cited_sections
            ) if cited_sections else True  # if nothing explicitly cited, treat as ok
            if not grounding_ok:
                # Grounding failed — fall back to deterministic plan
                parsed = None
            else:
                # Grounding passed — use the parsed LLM output
                pass

        # If LLM failed, grounding failed, or grounding check failed → deterministic fallback
        if parsed is None or not isinstance(parsed, dict):
            # Deterministic clause-grounded plan (no external call)
            primary = retrieved_clauses[0] if retrieved_clauses else None
            summary = (
                f"Triage summary ({language.upper()}): Potential issue involving {primary['title']} ({primary['act']})."
                if primary
                else f"Triage summary ({language.upper()}): {sanitized_query[:140]}"
            )
            lawful_status = (
                primary["guidance"]
                if primary
                else "Document the timeline, preserve original evidence, and seek qualified legal aid."
            )

            roadmap = [
                {
                    "step": 1,
                    "timing": "Now",
                    "action": primary["guidance"] if primary else "Ensure immediate safety and preserve all original messages, receipts, and records.",
                    "urgency": "High",
                },
                {
                    "step": 2,
                    "timing": "Within 24 Hours",
                    "action": "Preserve unedited electronic records (Section 63 BSA 2023) and file a formal written report on the relevant official portal or Zero FIR (Section 173 BNSS).",
                    "urgency": "High" if is_emergency else "Medium",
                },
                {
                    "step": 3,
                    "timing": "Next Steps",
                    "action": "Contact the nearest Legal Services Authority (NALSA Helpline 15100) or qualified advocate for formal recourse.",
                    "urgency": "Medium",
                },
            ]

            return {
                "summary": summary,
                "lawful_status": lawful_status,
                "key_facts": [c["section"] + " (" + c["act"] + ")" for c in retrieved_clauses[:3]],
                "roadmap": roadmap,
                "llm_used": False,
            }

        # Grounding passed — return LLM-generated plan
        return {
            "summary": str(parsed.get("summary", "")),
            "lawful_status": str(parsed.get("lawful_status", "")),
            "key_facts": list(parsed.get("key_facts", []))[:4],
            "roadmap": list(parsed.get("roadmap", []))[:4],
            "llm_used": True,
        }

    # Deterministic clause-grounded plan (no external call / no consent)
    primary = retrieved_clauses[0] if retrieved_clauses else None
    summary = (
        f"Triage summary ({language.upper()}): Potential issue involving {primary['title']} ({primary['act']})."
        if primary
        else f"Triage summary ({language.upper()}): {sanitized_query[:140]}"
    )
    lawful_status = (
        primary["guidance"]
        if primary
        else "Document the timeline, preserve original evidence, and seek qualified legal aid."
    )

    roadmap = [
        {
            "step": 1,
            "timing": "Now",
            "action": primary["guidance"] if primary else "Ensure immediate safety and preserve all original messages, receipts, and records.",
            "urgency": "High",
        },
        {
            "step": 2,
            "timing": "Within 24 Hours",
            "action": "Preserve unedited electronic records (Section 63 BSA 2023) and file a formal written report on the relevant official portal or Zero FIR (Section 173 BNSS).",
            "urgency": "High" if is_emergency else "Medium",
        },
        {
            "step": 3,
            "timing": "Next Steps",
            "action": "Contact the nearest Legal Services Authority (NALSA Helpline 15100) or qualified advocate for formal recourse.",
            "urgency": "Medium",
        },
    ]

    return {
        "summary": summary,
        "lawful_status": lawful_status,
        "key_facts": [c["section"] + " (" + c["act"] + ")" for c in retrieved_clauses[:3]],
        "roadmap": roadmap,
        "llm_used": False,
    }