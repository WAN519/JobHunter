from __future__ import annotations

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    anthropic_api_key: str | None = None
    openai_api_key: str | None = None
    ollama_base_url: str = "http://localhost:11434"

    analyzer_model: str = "anthropic:claude-haiku-4-5"
    tailor_model: str = "anthropic:claude-sonnet-4-6"
    cover_letter_model: str = "anthropic:claude-sonnet-4-6"
    onboarding_model: str = "anthropic:claude-sonnet-4-6"
    embedding_model: str = "openai:text-embedding-3-small"

    # Pipeline thresholds — see CLAUDE.md "Pre-filter gate" for budget math
    prefilter_threshold: float = 0.6
    analyzer_threshold: float = 0.7

    # Pipeline state persistence
    checkpoint_db_path: str = "./.checkpoints.sqlite"


def get_settings() -> Settings:
    return Settings()