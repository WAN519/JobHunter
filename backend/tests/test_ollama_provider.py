from __future__ import annotations

import httpx
import pytest

from app.providers.base import Message
from app.providers.ollama_provider import OllamaProvider


def _mock_transport(handler):
    return httpx.MockTransport(handler)


async def test_complete_sends_correct_payload_and_parses_response():
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["json"] = request.read().decode()
        return httpx.Response(
            200,
            json={
                "message": {"role": "assistant", "content": "hi back"},
                "prompt_eval_count": 7,
                "eval_count": 3,
            },
        )

    provider = OllamaProvider(base_url="http://test")
    provider._client = httpx.AsyncClient(
        base_url="http://test", transport=_mock_transport(handler)
    )

    result = await provider.complete(
        model="qwen2.5:7b",
        messages=[Message(role="user", content="hi")],
        system="you are a bot",
    )

    assert result.text == "hi back"
    assert result.tokens_in == 7
    assert result.tokens_out == 3
    assert result.estimated_cost_usd == 0.0
    assert result.provider == "ollama"
    assert "/api/chat" in captured["url"]
    assert "qwen2.5:7b" in captured["json"]
    assert "you are a bot" in captured["json"]


async def test_complete_ignores_cache_system_silently():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "message": {"content": "ok"},
                "prompt_eval_count": 1,
                "eval_count": 1,
            },
        )

    provider = OllamaProvider(base_url="http://test")
    provider._client = httpx.AsyncClient(
        base_url="http://test", transport=_mock_transport(handler)
    )

    # Should not raise — cache_system is silently ignored
    result = await provider.complete(
        model="qwen2.5:7b",
        messages=[Message(role="user", content="hi")],
        system="profile",
        cache_system=True,
    )
    assert result.text == "ok"


async def test_complete_raises_on_5xx():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, json={"error": "boom"})

    provider = OllamaProvider(base_url="http://test")
    provider._client = httpx.AsyncClient(
        base_url="http://test", transport=_mock_transport(handler)
    )

    with pytest.raises(httpx.HTTPStatusError):
        await provider.complete(
            model="qwen2.5:7b",
            messages=[Message(role="user", content="hi")],
        )