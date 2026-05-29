from __future__ import annotations

from collections.abc import Sequence

from app.providers.base import (
    CompletionResult,
    EmbeddingResult,
    Message,
)


class FakeLLMProvider:
    """Always returns a canned response text. Records every call kwargs."""

    name = "fake"

    def __init__(self, response_text: str) -> None:
        self.response_text = response_text
        self.calls: list[dict] = []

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
        self.calls.append(
            {
                "model": model,
                "messages": list(messages),
                "system": system,
                "cache_system": cache_system,
                "max_tokens": max_tokens,
                "temperature": temperature,
            }
        )
        return CompletionResult(
            text=self.response_text,
            tokens_in=100,
            tokens_out=50,
            estimated_cost_usd=0.001,
            model=model,
            provider="fake",
        )


class FakeEmbeddingProvider:
    """Returns vectors from a queue in call order."""

    name = "fake"

    def __init__(self, vectors: list[list[float]]) -> None:
        self._vectors = list(vectors)
        self.calls: list[dict] = []

    async def embed(self, *, model: str, text: str) -> EmbeddingResult:
        self.calls.append({"model": model, "text": text})
        if not self._vectors:
            raise AssertionError("FakeEmbeddingProvider: ran out of canned vectors")
        return EmbeddingResult(
            vector=self._vectors.pop(0),
            tokens=10,
            estimated_cost_usd=0.0,
            model=model,
            provider="fake",
        )


SAMPLE_PROFILE: dict = {
    "version": "1.0",
    "meta": {"career_stage": "intern"},
    "basic": {"name": "Test User", "email": "t@example.com"},
    "summary": "MS student building agentic LLM systems.",
    "experiences": [
        {
            "id": "exp_test_hackathon",
            "type": "hackathon",
            "title": "Test Hackathon",
            "org": "TestHack",
            "start": "2026-01",
            "end": "2026-01",
            "status": "shipped",
            "summary": "Built a LangGraph agent",
            "tech_stack": ["langgraph", "python", "anthropic"],
            "bullets": [
                {
                    "id": "b_test_1",
                    "raw_text": "Shipped a multi-agent pipeline.",
                    "surface_priority": "high",
                    "tags": {
                        "tech": ["langgraph", "anthropic"],
                        "skills": ["agentic-ai", "multi-agent"],
                    },
                }
            ],
        }
    ],
    "skills": {
        "languages": [{"name": "Python", "level": "advanced"}],
        "ml_ai": [{"name": "LangGraph", "level": "intermediate"}],
    },
}


SAMPLE_JD = """
Senior AI Engineer
Required: 8+ years Python, distributed systems, Kubernetes, on-call rotation.
"""


VALID_ANALYZER_JSON = """\
{
  "reasoning": "Profile shows agentic-AI work but career_stage is intern; JD requires senior level.",
  "matched_experience_ids": ["exp_test_hackathon"],
  "matched_skills": ["python"],
  "key_gaps": ["Kubernetes", "distributed systems at scale"],
  "stage_alignment": "mismatch",
  "match_score": 0.25
}"""