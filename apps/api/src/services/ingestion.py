import json
import uuid
import asyncio
from sqlalchemy.ext.asyncio import AsyncSession
from src.models.orm import LegalCorpus
from src.core.database import async_session_maker

async def ingest_corpus(act_data: dict, act_name: str, session: AsyncSession):
    """Ingest statutes/sections into the legal_corpus table."""
    for section in act_data.get("sections", []):
        entry = LegalCorpus(
            id=uuid.uuid4(),
            act_name=act_name,
            section_number=section["section"],
            title=section["title"],
            text_content=section["content"],
            jurisdiction="India",
            source_url=section.get("source_url")
            # Embeddings would be generated here using an LLM client
        )
        session.add(entry)
    await session.commit()

# Example usage/script to run for corpus ingestion
async def main():
    # Mock act ingestion
    bns_data = {
        "sections": [
            {"section": "318", "title": "Cheating", "content": "Whoever by deceiving any person..."}
        ]
    }
    async with async_session_maker() as session:
        await ingest_corpus(bns_data, "BNS 2023", session)
    print("Corpus ingestion complete.")

if __name__ == "__main__":
    asyncio.run(main())
