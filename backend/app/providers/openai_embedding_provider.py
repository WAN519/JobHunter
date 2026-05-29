from __future__ import annotations

from openai import APIConnectionError, AsyncOpenAI, RateLimitError
from tenacity import (
    retry,
    retry_if_exception_type,
    stop_after_attempt,
    wait_exponential,
)

from .base import EmbeddingResult


# USD per 1M tokens
PRICING: dict[str, float] = {
    "text-embedding-3-small": 0.02,
    "text-embedding-3-large": 0.13,
}


class OpenAIEmbeddingProvider:
    name = "openai"

    def __init__(self, api_key: str | None = None) -> None:
        self._client = AsyncOpenAI(api_key=api_key)

    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=1, min=2, max=10),
        retry=retry_if_exception_type((RateLimitError, APIConnectionError)),
        reraise=True,
    )
    async def embed(self, *, model: str, text: str) -> EmbeddingResult:
        resp = await self._client.embeddings.create(model=model, input=text)
        tokens = resp.usage.total_tokens
        price = PRICING.get(model, 0.02)
        cost = tokens * price / 1_000_000
        return EmbeddingResult(
            vector=list(resp.data[0].embedding),
            tokens=tokens,
            estimated_cost_usd=cost,
            model=model,
            provider=self.name,
        )