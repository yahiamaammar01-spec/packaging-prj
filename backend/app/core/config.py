from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration. Every secret comes from the environment (.env), never from code."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "Eco Film API"
    environment: str = "development"
    api_prefix: str = "/api/v1"

    database_url: str = Field(..., description="SQLAlchemy URL, e.g. postgresql+psycopg://user:pass@db:5432/ecofilm")

    jwt_secret: str = Field(..., min_length=32)
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 60 * 12

    cors_origins: str = "http://localhost:4200"

    upload_dir: str = "uploads"
    max_upload_mb: int = 10
    max_files_per_quotation: int = 5

    rate_limit_auth_per_minute: int = 10
    rate_limit_public_forms_per_minute: int = 5

    first_admin_email: str | None = None
    first_admin_password: str | None = None

    # Optional: folder with the built Angular app (index.html). When set, the API also serves the website,
    # so the whole shop runs as one service (used by the free single-container demo, Dockerfile.demo).
    frontend_dir: str | None = None

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def upload_path(self) -> Path:
        return Path(self.upload_dir).resolve()

    @property
    def public_media_path(self) -> Path:
        return self.upload_path / "public"

    @property
    def private_media_path(self) -> Path:
        return self.upload_path / "private"


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
