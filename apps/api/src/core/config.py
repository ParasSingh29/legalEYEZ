from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_ENV = Path(__file__).resolve().parents[4] / ".env"

class Settings(BaseSettings):
    APP_ENV: str = "development"
    DEBUG: bool = True
    API_V1_STR: str = "/api/v1"
    SECRET_KEY: str = "super-secret-jwt-key-change-in-production-legaleyze"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/legaleyze"
    REDIS_URL: str = "redis://localhost:6379/0"

    LLM_PROVIDER: str = "gemini"
    GEMINI_API_KEY: str = ""
    SARVAM_API_KEY: str = ""

    OVERPASS_URL: str = "https://overpass-api.de/api/interpreter"
    NOMINATIM_URL: str = "https://nominatim.openstreetmap.org/search"

    model_config = SettingsConfigDict(env_file=str(ROOT_ENV), extra="ignore")

settings = Settings()
