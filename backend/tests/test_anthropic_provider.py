from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock

import pytest

from app.providers.anthropic_provider import (
    PRICING,
    AnthropicProvider,
    _estimate_cost,
)
from app.providers.base import Message


def _fake_response(text: str, in_tokens: int, out_tokens: int, cache_read: int = 0):
    usage = MagicMock()
    usage.input_tokens = in_tokens
    usage.output_tokens = out_tokens
    usage.cache_creation_input_tokens = 0
    usage.cache_read_input_tokens = cache_read
    resp = MagicMock()
    resp.content = [MagicMock(text=text)]
    resp.usage = usage
    return resp


async def test_complete_returns_text_and_tokens():
    provider = AnthropicProvider(api_key="fake-key")
    provider._client.messages.create = AsyncMock(
        return_value=_fake_response("hello world", in_tokens=10, out_tokens=5)
    )

    result = await provider.complete(
        model="claude-haiku-4-5",
        messages=[Message(role="user", content="hi")],
    )

    assert result.text == "hello world"
    assert result.tokens_in == 10
    assert result.tokens_out == 5
    assert result.provider == "anthropic"
    in_price, out_price = PRICING["claude-haiku-4-5"]
    expected = (10 * in_price + 5 * out_price) / 1_000_000
    assert result.estimated_cost_usd == pytest.approx(expected)


async def test_complete_with_cache_system_uses_cache_control():
    provider = AnthropicProvider(api_key="fake-key")
    create_mock = AsyncMock(
        return_value=_fake_response("ok", in_tokens=1, out_tokens=1)
    )
    provider._client.messages.create = create_mock

    await provider.complete(
        model="claude-sonnet-4-6",
        messages=[Message(role="user", content="hi")],
        system="long profile",
        cache_system=True,
    )

    call_kwargs = create_mock.call_args.kwargs
    assert call_kwargs["system"] == [
        {
            "type": "text",
            "text": "long profile",
            "cache_control": {"type": "ephemeral"},
        }
    ]


async def test_complete_without_cache_system_passes_plain_string():
    provider = AnthropicProvider(api_key="fake-key")
    create_mock = AsyncMock(
        return_value=_fake_response("ok", in_tokens=1, out_tokens=1)
    )
    provider._client.messages.create = create_mock

    await provider.complete(
        model="claude-sonnet-4-6",
        messages=[Message(role="user", content="hi")],
        system="short system",
        cache_system=False,
    )

    assert create_mock.call_args.kwargs["system"] == "short system"


async def test_cache_read_costs_less():
    in_price, _ = PRICING["claude-sonnet-4-6"]
    full = _estimate_cost("claude-sonnet-4-6", regular_in=1000, cache_create=0, cache_read=0, out=0)
    cached = _estimate_cost("claude-sonnet-4-6", regular_in=0, cache_create=0, cache_read=1000, out=0)
    assert cached == pytest.approx(full * 0.10)


def test_unknown_model_uses_sonnet_pricing_as_fallback():
    expected = (1000 * 3.0) / 1_000_000  # Sonnet input price as default
    assert _estimate_cost("some-unknown-model", 1000, 0, 0, 0) == pytest.approx(expected)