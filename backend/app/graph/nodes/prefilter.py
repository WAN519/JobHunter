from __future__ import annotations

from collections.abc import Awaitable, Callable
from typing import Any

import numpy as np

from ...providers.base import EmbeddingProvider
from ..state import PipelineState


def _cosine(a: list[float], b: list[float]) -> float:
    av = np.asarray(a, dtype=np.float32)
    bv = np.asarray(b, dtype=np.float32)
    denom = float(np.linalg.norm(av) * np.linalg.norm(bv))
    if denom == 0.0:
        return 0.0
    return float(np.dot(av, bv) / denom)


def _derive_profile_text(profile: dict[str, Any]) -> str:
    """Build a single text blob from the profile for embedding.

    Includes summary, experience summaries and tech stacks, bullet raw_text,
    and flat skill names. Order-insensitive — only used for semantic similarity.
    """
    parts: list[str] = []
    if summary := profile.get("summary"):
        parts.append(summary)

    for exp in profile.get("experiences", []):
        if s := exp.get("summary") or exp.get("title"):
            parts.append(s)
        if stack := exp.get("tech_stack"):
            parts.append(" ".join(stack))
        for bullet in exp.get("bullets", []):
            if text := bullet.get("raw_text"):
                parts.append(text)

    skills = profile.get("skills", {}) or {}
    for category in skills.values():
        if not isinstance(category, list):
            continue
        for item in category:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict) and (name := item.get("name")):
                parts.append(name)

    return "\n".join(p for p in parts if p)


def make_prefilter_node(
    *,
    embedding_provider: EmbeddingProvider,
    embedding_model: str,
    threshold: float,
) -> Callable[[PipelineState], Awaitable[dict[str, Any]]]:
    """Returns a LangGraph-compatible async node closing over its deps."""

    async def prefilter_node(state: PipelineState) -> dict[str, Any]:
        profile_text = _derive_profile_text(state["profile"])
        jd_text = state["jd_text"]

        jd_emb = await embedding_provider.embed(model=embedding_model, text=jd_text)
        profile_emb = await embedding_provider.embed(
            model=embedding_model, text=profile_text
        )

        score = _cosine(jd_emb.vector, profile_emb.vector)
        cost = jd_emb.estimated_cost_usd + profile_emb.estimated_cost_usd

        updates: dict[str, Any] = {
            "prefilter_score": score,
            "total_cost_usd": state.get("total_cost_usd", 0.0) + cost,
        }
        if score < threshold:
            updates["status"] = "rejected_prefilter"
        else:
            updates["status"] = "pending"
        return updates

    return prefilter_node