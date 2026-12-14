from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded
from src.core.config import settings
from src.api.v1.documents import router as documents_router
from src.api.v1.instant_help import router as instant_help_router

limiter = Limiter(key_func=get_remote_address)
app = FastAPI(
    title="LegalEYEZ API",
    description="Real-Time Emergency Legal Triage & Automated Correspondence Verification API",
    version="1.0.0"
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(documents_router, prefix=settings.API_V1_STR)
app.include_router(instant_help_router, prefix=settings.API_V1_STR)

@app.get("/api/v1/health")
@limiter.limit("60/minute")
async def health_check(request: Request):
    return {
        "status": "healthy",
        "app": "LegalEYEZ API",
        "env": settings.APP_ENV,
        "retention_policy": "volatile_ram_no_retention"
    }
