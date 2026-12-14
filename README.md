# LegalEYEZ — Real-Time Emergency Triage & Correspondence Verification

LegalEYEZ is a two-module AI platform designed for the Indian context with a strict no-retention privacy design.

## Features

### 1. Real-Time Emergency Assistance (`/instant-help`)
- Captures spoken crisis descriptions in WAV/FLAC audio (local Whisper transcription) or typed regional/code-switched text.
- Runs an on-device PII sanitization filter (names, telephone numbers, home addresses, payment-card details) and requires explicit user consent before sending anonymized text to Google Gemini.
- Retrieves indexed Indian statutory clauses (`corpus/indian_statutes.json`) via cosine similarity and returns step-by-step action roadmaps with GIS routing to nearby police, courts, or legal aid (`112`, `1930`, `15100`).

### 2. Automated Correspondence Verification (`/document-check`)
- Accepts PNG/JPEG camera scans (with local deskewing and histogram equalization), PDFs, EML emails, and pasted text in volatile memory.
- Runs deterministic pre-checks (`is_hard_block` for threat hashes, active payloads, and DMARC `p=reject` failures) before layout-aware OCR and multiplicative scoring (Equations 1–12):
  `S = 100 * (C_auth^0.75 * C_layout^0.25) * P_ling * P_int`
- Outputs three colour-coded alert tiers: **Safe** (`S >= 75` and confidence `>= 0.50`), **Suspicious** (`50 <= S < 75` or extraction confidence `< 0.50`), and **Unsafe** (`S < 50` or `is_hard_block = 1`).

## Tech Stack

- **Frontend:** React, TypeScript, Tailwind CSS, Vite
- **Backend:** FastAPI, Python 3.12, Faster-Whisper, RapidOCR, PyMuPDF, OpenCV, NumPy
- **Privacy:** Client-side + server-side PII scrubbing, volatile RAM execution (zero database retention)
