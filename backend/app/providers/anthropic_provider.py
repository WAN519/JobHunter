from __future__ import annotations

from collections.abc import Sequence

from anthropic import (
    APIConnectionError,
    APITimeoutError,
    AsyncAnthropic,
    RateLimitError,
)
from tenacity import (
    retry,
    retry_if_exception_type,
    stop_after_attempt,
    wait_exponential,
)

from .base import CompletionResult, Message


# USD per 1M tokens, (input, output). Cache write = 1.25x input; cache read = 0.10x input.
PRICING: dict[str, tuple[float, float]] = {
    "claude-opus-4-7": (15.0, 75.0),
    "claude-sonnet-4-6": (3.0, 15.0),
    "claude-haiku-4-5": (1.0, 5.0),
}


def _estimate_cost(
    model: str,
    regular_in: int,
    cache_create: int,
    cache_read: int,
    out: int,
) -> float:
    base = next(
        (price for prefix, price in PRICING.items() if model.startswith(prefix)),
        (3.0, 15.0),
    )
    in_price, out_price = base
    return (
        regular_in * in_price
        + cache_create * in_price * 1.25
        + cache_read * in_price * 0.10
        + out * out_price
    ) / 1_000_000


class AnthropicProvider:
    name = "anthropic"

    def __init__(self, api_key: str | None = None) -> None:
        self._client = AsyncAnthropic(api_key=api_key)

    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=1, min=2, max=10),
        retry=retry_if_exception_type(
            (RateLimitError, APIConnectionError, APITimeoutError)
        ),
        reraise=True,
    )
    async def complete(
        self,
        *,
        model: str,
        messages: Sequence[Message],
        system: str | None = None,
        cache_system: bool = False,
        max_tokens: int = 1024,
        temperature: float = 0.7,
    ) -> CompletionResult:
        anthropic_messages = [
            {"role": m.role, "content": m.content}
            for m in messages
            if m.role != "system"
        ]

        kwargs: dict = {
            "model": model,
            "messages": anthropic_messages,
            "max_tokens": max_tokens,
            "temperature": temperature,
        }
        if system is not None:
            if cache_system:
                kwargs["system"] = [
                    {
                        "type": "text",
                        "text": system,
                        "cache_control": {"type": "ephemeral"},
                    }
                ]
            else:
                kwargs["system"] = system

        resp = await self._client.messages.create(**kwargs)

        regular_in = resp.usage.input_tokens
        cache_create = getattr(resp.usage, "cache_creation_input_tokens", 0) or 0
        cache_read = getattr(resp.usage, "cache_read_input_tokens", 0) or 0
        out = resp.usage.output_tokens
        cost = _estimate_cost(model, regular_in, cache_create, cache_read, out)

        text = resp.content[0].text if resp.content else ""

        return CompletionResult(
            text=text,
            tokens_in=regular_in + cache_create + cache_read,
            tokens_out=out,
            estimated_cost_usd=cost,
            model=model,
            provider=self.name,
            cached_tokens_in=cache_read,
        )