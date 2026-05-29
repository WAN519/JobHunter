from __future__ import annotations

from collections.abc import Sequence

import httpx
from tenacity import (
    retry,
    retry_if_exception_type,
    stop_after_attempt,
    wait_exponential,
)

from .base import CompletionResult, Message


class OllamaProvider:
    name = "ollama"

    def __init__(
        self,
        base_url: str = "http://localhost:11434",
        timeout: float = 120.0,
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
        del cache_system  # unsupported on Ollama; silently ignored

        ollama_messages: list[dict] = []
        if system:
            ollama_messages.append({"role": "system", "content": system})
        for m in messages:
            ollama_messages.append({"role": m.role, "content": m.content})

        payload = {
            "model": model,
            "messages": ollama_messages,
            "stream": False,
            "options": {
                "temperature": temperature,
                "num_predict": max_tokens,
            },
        }
        resp = await self._client.post("/api/chat", json=payload)
        resp.raise_for_status()
        data = resp.json()

        return CompletionResult(
            text=data["message"]["content"],
            tokens_in=data.get("prompt_eval_count", 0),
            tokens_out=data.get("eval_count", 0),
            estimated_cost_usd=0.0,
            model=model,
            provider=self.name,
        )

    async def aclose(self) -> None:
        await self._client.aclose()