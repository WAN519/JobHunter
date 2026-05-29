from __future__ import annotations

import json
import re
from collections.abc import Awaitable, Callable
from typing import Any

from ...providers.base import LLMProvider, Message
from ...skills._loader import load_skill
from ..state import PipelineState


_ANALYZER_SKILL = load_skill("analyzer")
ANALYZER_USER_TEMPLATE = "<jd>\n{jd_text}\n</jd>"


def build_analyzer_system(profile: dict[str, Any]) -> str:
    """Concatenate the analyzer skill body with the master profile JSON.

    The whole returned string goes into Anthropic's `system` field with
    `cache_system=True` so the static skill body + profile become the
    cached prefix.
    """
    profile_json = json.dumps(profile, ensure_ascii=False, indent=2)
    return (
        f"{_ANALYZER_SKILL.body}\n\n"
        f"<master_profile>\n{profile_json}\n</master_profile>"
    )


_REQUIRED_FIELDS = {
    "reasoning",
    "matched_experience_ids",
    "matched_skills",
    "key_gaps",
    "stage_alignment",
    "match_score",
}


def _parse_analyzer_response(text: str) -> dict[str, Any]:
    """Defensive JSON extraction from LLM output.

    Strips optional markdown fences and locates the outermost JSON object.
    Raises ValueError with a clear message if no valid JSON is present or
    required fields are missing.
    """
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*\n", "", cleaned)
        cleaned = re.sub(r"\n?```\s*$", "", cleaned)

    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start == -1 or end == -1 or end <= start:
        raise ValueError(f"Analyzer response contained no JSON object: {text[:300]!r}")

    parsed = json.loads(cleaned[start : end + 1])
    missing = _REQUIRED_FIELDS - parsed.keys()
    if missing:
        raise ValueError(f"Analyzer response missing required fields: {sorted(missing)}")
    return parsed


def make_analyzer_node(
    *,
    llm_provider: LLMProvider,
    llm_model: str,
    threshold: float,
    max_tokens: int = 1024,
) -> Callable[[PipelineState], Awaitable[dict[str, Any]]]:
    """Returns a LangGraph-compatible async node closing over its deps."""

    async def analyzer_node(state: PipelineState) -> dict[str, Any]:
        system = build_analyzer_system(state["profile"])
        user_text = ANALYZER_USER_TEMPLATE.format(jd_text=state["jd_text"])

        result = await llm_provider.complete(
            model=llm_model,
            messages=[Message(role="user", content=user_text)],
            system=system,
            cache_system=True,
            max_tokens=max_tokens,
            temperature=0.0,
        )

        parsed = _parse_analyzer_response(result.text)
        score = float(parsed["match_score"])

        updates: dict[str, Any] = {
            "analyzer_score": score,
            "analyzer_reasoning": parsed["reasoning"],
            "matched_experience_ids": parsed["matched_experience_ids"],
            "matched_skills": parsed["matched_skills"],
            "key_gaps": parsed["key_gaps"],
            "stage_alignment": parsed["stage_alignment"],
            "total_cost_usd": (
                state.get("total_cost_usd", 0.0) + result.estimated_cost_usd
            ),
            "status": "passed" if score >= threshold else "rejected_analyzer",
        }
        return updates

    return analyzer_node