from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal, Protocol


Role = Literal["system", "user", "assistant"]


@dataclass(frozen=True)
class Message:
    role: Role
    content: str


@dataclass(frozen=True)
class CompletionResult:
    text: str
    tokens_in: int
    tokens_out: int
    estimated_cost_usd: float
    model: str
    provider: str
    cached_tokens_in: int = 0


@dataclass(frozen=True)
class EmbeddingResult:
    vector: list[float]
    tokens: int
    estimated_cost_usd: float
    model: str
    provider: str


class LLMProvider(Protocol):
    name: str

    async def complete(
        self,
        *,
        model: str,
        messages: Sequence[Message],
        system: str | None = None,
        cache_system: bool = False,
        max_tokens: int = 1024,
        temperature: float = 0.7,
    ) -> CompletionResult: ...


class EmbeddingProvider(Protocol):
    name: str

    async def embed(self, *, model: str, text: str) -> EmbeddingResult: ...