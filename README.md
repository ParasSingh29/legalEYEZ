# LegalEYZE — AI Legal First-Response

LegalEYZE is a production-grade AI platform for legal clarity and document safety, specifically designed for the Indian context.

## Features

### 1. Instant Help (Incident Mode)
- Describe situations in any Indian language or English.
- Get summaries, relevant Indian statutes (BNS, IT Act, etc.), and emergency roadmaps.
- Emergency detection with one-tap help markers.

### 2. Document Check
- Upload or paste documents to verify authenticity.
- **Deterministic Scoring Engine**: Evaluates safety based on sender, link safety, payment requests, urgency, official markers, and legal validity.
- Inline highlighting of red flags.

## Tech Stack

- **Frontend**: React, TypeScript, Tailwind CSS, shadcn/ui.
- **Backend**: FastAPI, SQLAlchemy 2.0 (Async), PostgreSQL + pgvector, Redis.
- **AI**: LLM-agnostic (Gemini/OpenAI/Sarvam), RAG for legal corpus.

## Getting Started

### Prerequisites
- Docker & Docker Compose
- Python 3.11+ (if running locally)
- Node.js 20+

### One-Command Setup (Docker)
```bash
docker-compose up --build
```

### Manual Setup

#### 1. Backend
```bash
cd apps/api
pip install -e .
uvicorn src.main:app --reload
```

#### 2. Frontend
```bash
cd apps/web
npm install
npm run dev
```

## Folder Structure
- `apps/api`: FastAPI backend.
- `apps/web`: React frontend.
- `corpus/`: JSON files for legal statutes.
- `docs/`: Postman collection and architecture diagrams.

---
Co-Authored-By: Claude Code <noreply@anthropic.com>
🤖 Generated with [Claude Code](https://claude.com/claude-code)
