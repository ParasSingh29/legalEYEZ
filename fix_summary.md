# LegalEYEZ Targeted Fixes & Final Audit Report

**Audit & Implementation Date:** 2026-12-14
**Scope:** Event Loop Concurrency, Scoring Math Hardening, Citation Grounding, Privacy/PII Expansion, and Service 2 Defenses.

---

## 1. Summary of Files Modified & Key Changes Made

### 1. `apps/api/src/services/speech.py` (Concurrency & Event Loop Safety — F1)
- **Change**: Moved synchronous/blocking CPU-bound operations (`sf.read()` and `model.transcribe()`) off the FastAPI event loop using `asyncio.get_event_loop().run_in_executor(None, ...)`.
- **Impact**: Prevents blocking the main async event loop during Whisper ASR transcription on CPU/GPU, ensuring high concurrency and preventing API starvation under heavy voice triage loads.

### 2. `apps/api/src/api/v1/instant_help.py` (Fail-Safe Top-Level Error Guard — F2)
- **Change**: Wrapped `_run_triage_pipeline` in a robust top-level `try/except` block.
- **Impact**: Unhandled exceptions, network timeouts, or malformed inputs now return an explicit, safe JSON response with error details and deterministic fallback values rather than crashing the event loop or leaking raw stack traces (500 Internal Server Error).

### 3. `apps/api/src/services/scoring.py` (Math Hardening & Input Guards — F6, F11, F13, F14)
- **Change**: Added `_safe_float()` guard function to coerce any `None`, `NaN`, `inf`, or malformed input to safe defaults before clamping or arithmetic.
- **Change**: Implemented small floating-point tolerance (`EPS = 1e-9`) around decision thresholds (`50.0`, `75.0`, and OCR confidence `0.50`) to eliminate boundary drift due to float representation.
- **Documentation**: Documented why `raw_s` (unrounded) drives the three-tier verdict gate while `safety_score` is rounded for display; why `C_auth` falls back to DKIM+DOM when `s_seal = 0` (no seal without header forgery doesn't mean authority is zero); and why DMARC `p=none`/`p=quarantine` is not treated as an automatic hard block (per internet RFC semantics).

### 4. `apps/api/src/services/rag.py` (Citation Grounding & Statutory Currency — F3, F9, F10)
- **Change**: Added **post-generation grounding verification** on parsed Gemini JSON responses. Every cited section, provision, or case reference in `summary`, `lawful_status`, `key_facts`, or `roadmap` is checked against the retrieved `clauses_text` sent to the model.
- **Impact**: If the LLM hallucinates a section number or cites an unverified provision, grounding fails and the system automatically falls back to the deterministic clause-grounded plan (`llm_used: False`), guaranteeing absolute compliance with the constraint *"Only cite provisions provided below"*.

### 5. `apps/api/src/services/privacy.py` & `apps/web/src/lib/pii.ts` (PII Scrubbing Expansion — F7, F12)
- **Change**: Expanded regex rules on both backend and frontend to systematically scrub case/reference numbers (`[REDACTED_CASE_REF]`), DIN/CIN corporate numbers (`[REDACTED_DIN_CIN]`), and Hinglish/code-switched name introductory phrases (`mera naam`, `main naam`, `main [name]`).
- **Impact**: Prevents indirect identifiers and regional code-switched names from leaking to external LLM providers when consent is granted.

---

## 2. Remaining Risks & Architecture / Paper Discrepancies

1. **Server-Side vs. On-Device Execution (LGCTT 2027 Paper Alignment)**:
   - *Paper specification*: LGCTT 2027 architecture envisions fully on-device client-side PII scrubbing and lightweight client-side scoring for maximum privacy.
   - *Current implementation*: The frontend (`pii.ts`) performs local client-side PII scrubbing before egress, but heavy tasks (Whisper ASR, RapidOCR, statutory RAG, and Gemini LLM calls) run on the backend API server. While audio and document buffers are processed strictly in volatile memory (`BytesIO`) and discarded immediately (`del samples`, `del audio_bytes`), absolute zero-egress guarantees require running Whisper and OCR entirely on-device (e.g., WASM/CoreML/ONNX Runtime Web).

2. **Multi-Page & Attachment Masking**:
   - While highlights are returned across the entire document text, the overall scoring model aggregates text into a single score. As noted in the initial audit, a multi-page PDF with a benign cover page can dilute fraud signals on inner pages. Recommendation for future enhancement: per-page scoring with worst-case tier aggregation.

3. **Statutory Currency**:
   - The corpus (`corpus/indian_statutes.json`) covers core central codes (BNS, CrPC, BSA, Consumer Protection). State-specific tenancy or municipal bylaws are handled via generic fallback guidance recommending consultation with local Legal Services Authorities (NALSA 15100).

---

## 3. Test Verification Results

Ran Python verification script over hardened scoring, PII redaction, and input guard modules:
- **Test 1 (None/Invalid Inputs)**: Handled gracefully without raising `TypeError` or propagating `NaN` (`safety_score: 49.7`, verdict: `Unsafe`).
- **Test 2 (Normal Correspondence Case)**: Successfully extracted risk signals, computed authority/hazard equations, and flagged coercive urgency/threat phrases.
- **Test 3 (Case Reference & DIN Scrubbing)**: Verified regex patterns correctly match and redact case reference numbers and corporate DINs.
- **Test 4 (Boundary Precision)**: Verified epsilon-based gate logic handles floating-point proximity correctly.
