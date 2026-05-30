from __future__ import annotations

import json
import re
from collections.abc import Awaitable, Callable
from typing import Any

from ...providers.base import LLMProvider, Message
from ...skills._loader import load_skill
from ..state import PipelineState


_COVER_LETTER_SKILL = load_skill("cover_letter")
COVER_LETTER_USER_TEMPLATE = (
    "<analyzer_context>\n{analyzer_context}\n</analyzer_context>\n\n"
    "<tailored_bullets>\n{tailored_bullets}\n</tailored_bullets>\n\n"
    "<jd>\n{jd_text}\n</jd>"
)

_REQUIRED_FIELDS = {"opener", "body_paragraphs", "closer"}


def build_cover_letter_system(profile: dict[str, Any]) -> str:
    profile_json = json.dumps(profile, ensure_ascii=False, indent=2)
    return (
        f"{_COVER_LETTER_SKILL.body}\n\n"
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
            f"Cover Letter response contained no JSON object: {text[:300]!r}"
        )
    return json.loads(cleaned[start : end + 1])


def make_cover_letter_node(
    *,
    llm_provider: LLMProvider,
    llm_model: str,
    max_tokens: int = 2048,
) -> Callable[[PipelineState], Awaitable[dict[str, Any]]]:
    async def cover_letter_node(state: PipelineState) -> dict[str, Any]:
        analyzer_context = {
            "matched_skills": state.get("matched_skills", []),
            "key_gaps": state.get("key_gaps", []),
            "stage_alignment": state.get("stage_alignment", ""),
            "analyzer_reasoning": state.get("analyzer_reasoning", ""),
        }
        system = build_cover_letter_system(state["profile"])
        user_text = COVER_LETTER_USER_TEMPLATE.format(
            analyzer_context=json.dumps(analyzer_context, indent=2),
            tailored_bullets=json.dumps(
                state.get("tailored_bullets", []), indent=2
            ),
            jd_text=state["jd_text"],
        )

        result = await llm_provider.complete(
            model=llm_model,
            messages=[Message(role="user", content=user_text)],
            system=system,
            cache_system=True,
            max_tokens=max_tokens,
            temperature=0.4,
        )

        parsed = _extract_json_object(result.text)
        warnings: list[str] = []
        raw_warnings = parsed.get("_warnings") or []
        if isinstance(raw_warnings, list):
            warnings.extend(str(w) for w in raw_warnings)

        missing = _REQUIRED_FIELDS - parsed.keys()
        if missing:
            warnings.append(
                f"cover_letter: missing required fields {sorted(missing)}"
            )

        return {
            "cover_letter": {
                "company_name": parsed.get("company_name"),
                "role_title": parsed.get("role_title"),
                "opener": parsed.get("opener", ""),
                "body_paragraphs": parsed.get("body_paragraphs", []) or [],
                "closer": parsed.get("closer", ""),
            },
            "cover_letter_warnings": warnings,
            "total_cost_usd": (
                state.get("total_cost_usd", 0.0) + result.estimated_cost_usd
            ),
        }

    return cover_letter_node