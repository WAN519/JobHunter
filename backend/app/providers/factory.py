from __future__ import annotations

from typing import Literal

from ..settings import get_settings
from .anthropic_provider import AnthropicProvider
from .base import EmbeddingProvider, LLMProvider
from .ollama_embedding_provider import OllamaEmbeddingProvider
from .ollama_provider import OllamaProvider
from .openai_embedding_provider import OpenAIEmbeddingProvider


Task = Literal["analyzer", "tailor", "cover_letter", "onboarding"]


def _parse_spec(spec: str) -> tuple[str, str]:
    provider, _, model = spec.partition(":")
    if not provider or not model:
        raise ValueError(
            f"Invalid model spec {spec!r}, expected '<provider>:<model>'"
        )
    return provider, model


def get_llm_provider_and_model(task: Task) -> tuple[LLMProvider, str]:
    settings = get_settings()
    spec_map = {
        "analyzer": settings.analyzer_model,
        "tailor": settings.tailor_model,
        "cover_letter": settings.cover_letter_model,
        "onboarding": settings.onboarding_model,
    }
    provider_name, model = _parse_spec(spec_map[task])

    if provider_name == "anthropic":
        return AnthropicProvider(api_key=settings.anthropic_api_key), model
    if provider_name == "ollama":
        return OllamaProvider(base_url=settings.ollama_base_url), model
    raise ValueError(f"Unknown LLM provider {provider_name!r}")


def get_embedding_provider_and_model() -> tuple[EmbeddingProvider, str]:
    settings = get_settings()
    provider_name, model = _parse_spec(settings.embedding_model)

    if provider_name == "openai":
        return OpenAIEmbeddingProvider(api_key=settings.openai_api_key), model
    if provider_name == "ollama":
        return OllamaEmbeddingProvider(base_url=settings.ollama_base_url), model
    raise ValueError(f"Unknown embedding provider {provider_name!r}")