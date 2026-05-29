from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest

from app.providers.ollama_embedding_provider import OllamaEmbeddingProvider
from app.providers.openai_embedding_provider import (
    PRICING,
    OpenAIEmbeddingProvider,
)


async def test_openai_embed_returns_vector_and_cost():
    provider = OpenAIEmbeddingProvider(api_key="fake-key")
    fake_resp = MagicMock()
    fake_resp.data = [MagicMock(embedding=[0.1, 0.2, 0.3])]
    fake_resp.usage = MagicMock(total_tokens=42)
    provider._client.embeddings.create = AsyncMock(return_value=fake_resp)

    result = await provider.embed(model="text-embedding-3-small", text="hello")

    assert result.vector == [0.1, 0.2, 0.3]
    assert result.tokens == 42
    assert result.provider == "openai"
    expected_cost = 42 * PRICING["text-embedding-3-small"] / 1_000_000
    assert result.estimated_cost_usd == pytest.approx(expected_cost)


async def test_ollama_embed_returns_vector_zero_cost():
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["body"] = request.read().decode()
        return httpx.Response(200, json={"embedding": [0.5, 0.6, 0.7]})

    provider = OllamaEmbeddingProvider(base_url="http://test")
    provider._client = httpx.AsyncClient(
        base_url="http://test", transport=httpx.MockTransport(handler)
    )

    result = await provider.embed(model="nomic-embed-text", text="hello")

    assert result.vector == [0.5, 0.6, 0.7]
    assert result.estimated_cost_usd == 0.0
    assert result.provider == "ollama"
    assert "/api/embeddings" in captured["url"]
    assert "nomic-embed-text" in captured["body"]