from __future__ import annotations

import pytest

from app.providers.anthropic_provider import AnthropicProvider
from app.providers.factory import (
    _parse_spec,
    get_embedding_provider_and_model,
    get_llm_provider_and_model,
)
from app.providers.ollama_embedding_provider import OllamaEmbeddingProvider
from app.providers.ollama_provider import OllamaProvider
from app.providers.openai_embedding_provider import OpenAIEmbeddingProvider


def test_parse_spec_valid():
    assert _parse_spec("anthropic:claude-haiku-4-5") == (
        "anthropic",
        "claude-haiku-4-5",
    )


def test_parse_spec_with_colon_in_model():
    # Ollama model names like qwen2.5:7b contain a colon
    assert _parse_spec("ollama:qwen2.5:7b") == ("ollama", "qwen2.5:7b")


def test_parse_spec_invalid_raises():
    with pytest.raises(ValueError, match="Invalid model spec"):
        _parse_spec("just-a-name")


def test_get_llm_provider_anthropic(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "fake")
    monkeypatch.setenv("ANALYZER_MODEL", "anthropic:claude-haiku-4-5")
    provider, model = get_llm_provider_and_model("analyzer")
    assert isinstance(provider, AnthropicProvider)
    assert model == "claude-haiku-4-5"


def test_get_llm_provider_ollama(monkeypatch):
    monkeypatch.setenv("TAILOR_MODEL", "ollama:qwen2.5:7b")
    provider, model = get_llm_provider_and_model("tailor")
    assert isinstance(provider, OllamaProvider)
    assert model == "qwen2.5:7b"


def test_get_embedding_provider_openai(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "fake")
    monkeypatch.setenv("EMBEDDING_MODEL", "openai:text-embedding-3-small")
    provider, model = get_embedding_provider_and_model()
    assert isinstance(provider, OpenAIEmbeddingProvider)
    assert model == "text-embedding-3-small"


def test_get_embedding_provider_ollama(monkeypatch):
    monkeypatch.setenv("EMBEDDING_MODEL", "ollama:nomic-embed-text")
    provider, model = get_embedding_provider_and_model()
    assert isinstance(provider, OllamaEmbeddingProvider)
    assert model == "nomic-embed-text"


def test_unknown_provider_raises(monkeypatch):
    monkeypatch.setenv("ANALYZER_MODEL", "fooai:bar-model")
    with pytest.raises(ValueError, match="Unknown LLM provider"):
        get_llm_provider_and_model("analyzer")