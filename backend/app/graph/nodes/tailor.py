from __future__ import annotations

import json
import re
from collections.abc import Awaitable, Callable
from typing import Any

from ...providers.base import LLMProvider, Message
from ...skills._loader import load_skill
from ..state import PipelineState


_TAILOR_SKILL = load_skill("tailor")
TAILOR_USER_TEMPLATE = (
    "<analyzer_context>\n{analyzer_context}\n</analyzer_context>\n\n"
    "<jd>\n{jd_text}\n</jd>"
)

_REQUIRED_BULLET_FIELDS = {
    "experience_id",
    "bullet_id",
    "original_text",
    "tailored_text",
    "justification",
}


def build_tailor_system(profile: dict[str, Any]) -> str:
    profile_json = json.dumps(profile, ensure_ascii=False, indent=2)
    return (
        f"{_TAILOR_SKILL.body}\n\n"
        f"<master_profile>\n{profile_json}\n</master_profile>"
    )


def _extract_json_object(text: str) -> dict[str, Any]:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*\n", "", cleaned)
        cleaned = re.sub(r"\n?```\s*$", "", cleaned)
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start == -1 or end == -1 or end <= start:
        raise ValueError(
            f"Tailor response contained no JSON object: {text[:300]!r}"
        )
    return json.loads(cleaned[start : end + 1])


def _build_bullet_index(profile: dict[str, Any]) -> set[tuple[str, str]]:
    """Set of (experience_id, bullet_id) pairs that actually exist in the profile."""
    out: set[tuple[str, str]] = set()
    for exp in profile.get("experiences", []) or []:
        exp_id = exp.get("id")
        if not exp_id:
            continue
        for bullet in exp.get("bullets", []) or []:
            bid = bullet.get("id")
            if bid:
                out.add((exp_id, bid))
    return out


def _validate_selected_bullets(
    selected: list[dict[str, Any]],
    bullet_index: set[tuple[str, str]],
) -> tuple[list[dict[str, Any]], list[str]]:
    """Drop entries that hallucinate IDs or miss required fields; surface warnings."""
    valid: list[dict[str, Any]] = []
    warnings: list[str] = []
    for entry in selected:
        if not isinstance(entry, dict):
            warnings.append("tailor: dropped non-object entry in selected_bullets")
            continue
        missing = _REQUIRED_BULLET_FIELDS - entry.keys()
        if missing:
            warnings.append(
                f"tailor: bullet missing fields {sorted(missing)}"
            )
            continue
        key = (entry["experience_id"], entry["bullet_id"])
        if key not in bullet_index:
            warnings.append(
                f"tailor: dropped hallucinated bullet "
                f"({entry['experience_id']}, {entry['bullet_id']})"
            )
            continue
        valid.append(entry)
    return valid, warnings


def make_tailor_node(
    *,
    llm_provider: LLMProvider,
    llm_model: str,
    max_tokens: int = 4096,
) -> Callable[[PipelineState], Awaitable[dict[str, Any]]]:
    async def tailor_node(state: PipelineState) -> dict[str, Any]:
        analyzer_context = {
            "matched_experience_ids": state.get("matched_experience_ids", []),
            "matched_skills": state.get("matched_skills", []),
            "key_gaps": state.get("key_gaps", []),
            "stage_alignment": state.get("stage_alignment", ""),
            "analyzer_reasoning": state.get("analyzer_reasoning", ""),
        }
        system = build_tailor_system(state["profile"])
        user_text = TAILOR_USER_TEMPLATE.format(
            analyzer_context=json.dumps(analyzer_context, indent=2),
            jd_text=state["jd_text"],
        )

        result = await llm_provider.complete(
            model=llm_model,
            messages=[Message(role="user", content=user_text)],
            system=system,
            cache_system=True,
            max_tokens=max_tokens,
            temperature=0.2,
        )

        parsed = _extract_json_object(result.text)
        warnings: list[str] = []
        raw_warnings = parsed.get("_warnings") or []
        if isinstance(raw_warnings, list):
            warnings.extend(str(w) for w in raw_warnings)

        bullet_index = _build_bullet_index(state["profile"])
        selected, validation_warnings = _validate_selected_bullets(
            parsed.get("selected_bullets") or [], bullet_index
        )
        warnings.extend(validation_warnings)

        return {
            "tailored_bullets": selected,
            "tailor_summary": parsed.get("summary"),
            "tailor_warnings": warnings,
            "total_cost_usd": (
                state.get("total_cost_usd", 0.0) + result.estimated_cost_usd
            ),
        }

    return tailor_node