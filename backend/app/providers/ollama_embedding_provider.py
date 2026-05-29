from __future__ import annotations

import httpx
from tenacity import (
    retry,
    retry_if_exception_type,
    stop_after_attempt,
    wait_exponential,
)

from .base import EmbeddingResult


class OllamaEmbeddingProvider:
    name = "ollama"

    def __init__(
        self,
        base_url: str = "http://localhost:11434",
        timeout: float = 60.0,
    ) -> None:
        self._client = httpx.AsyncClient(base_url=base_url, timeout=timeout)

    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=1, min=2, max=10),
        retry=retry_if_exception_type(
            (httpx.HTTPStatusError, httpx.NetworkError, httpx.TimeoutException)
        ),
        reraise=True,
    )
    async def embed(self, *, model: str, text: str) -> EmbeddingResult:
        resp = await self._client.post(
            "/api/embeddings",
            json={"model": model, "prompt": text},
        )
        resp.raise_for_status()
        data = resp.json()
        return EmbeddingResult(
            vector=data["embedding"],
            tokens=0,
            estimated_cost_usd=0.0,
            model=model,
            provider=self.name,
        )

    async def aclose(self) -> None:
        await self._client.aclose()