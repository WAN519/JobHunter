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
    "<title_edits_allowed>{title_edits_allowed}</title_edits_allowed>\n"
    "<one_page>{one_page}</one_page>\n\n"
    "<jd>\n{jd_text}\n</jd>"
)

_REQUIRED_BULLET_FIELDS = {
    "experience_id",
    "bullet_id",
    "original_text",
    "tailored_text",
    "justification",
}

_REQUIRED_TITLE_FIELDS = {
    "experience_id",
    "original_title",
    "tailored_title",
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


def _validate_title_edits(
    edits: list[dict[str, Any]],
    profile: dict[str, Any],
    allowed: bool,
) -> tuple[list[dict[str, Any]], list[str]]:
    """Keep only title edits the user opted into that anchor on a real title.

    `original_title` must equal the profile's `experiences[].title` exactly —
    that string is what the in-place .docx render searches for.
    """
    if not edits:
        return [], []
    if not allowed:
        return [], ["tailor: dropped title edits (title edits not enabled)"]

    titles = {
        exp.get("id"): exp.get("title")
        for exp in profile.get("experiences", []) or []
    }
    valid: list[dict[str, Any]] = []
    warnings: list[str] = []
    for entry in edits:
        if not isinstance(entry, dict) or _REQUIRED_TITLE_FIELDS - entry.keys():
            warnings.append("tailor: dropped malformed title edit")
            continue
        exp_id = entry["experience_id"]
        if exp_id not in titles or titles[exp_id] != entry["original_title"]:
            warnings.append(
                f"tailor: dropped title edit for {exp_id!r} "
                "(original_title does not match profile)"
            )
            continue
        tailored = entry["tailored_title"]
        if not isinstance(tailored, str) or not tailored.strip():
            warnings.append(f"tailor: dropped empty title edit for {exp_id!r}")
            continue
        if tailored.strip() == entry["original_title"].strip():
            continue  # no-op edit
        valid.append(entry)
    return valid, warnings


def _validate_drop_order(
    drop_order: list[dict[str, Any]],
    bullet_index: set[tuple[str, str]],
    selected: list[dict[str, Any]],
    one_page: bool,
) -> tuple[list[dict[str, Any]], list[str]]:
    """Keep real, unselected, de-duplicated bullet refs, in the given order."""
    if not one_page or not drop_order:
        return [], []
    keep = {(b["experience_id"], b["bullet_id"]) for b in selected}
    seen: set[tuple[str, str]] = set()
    valid: list[dict[str, Any]] = []
    warnings: list[str] = []
    for entry in drop_order:
        if not isinstance(entry, dict):
            continue
        key = (entry.get("experience_id"), entry.get("bullet_id"))
        if key not in bullet_index:
            warnings.append(f"tailor: dropped unknown drop_order entry {key}")
            continue
        if key in keep or key in seen:
            continue  # never drop a selected bullet; ignore repeats
        seen.add(key)
        valid.append({"experience_id": key[0], "bullet_id": key[1]})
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
        allow_title_edits = bool(state.get("allow_title_edits", False))
        one_page = bool(state.get("one_page", False))
        system = build_tailor_system(state["profile"])
        user_text = TAILOR_USER_TEMPLATE.format(
            analyzer_context=json.dumps(analyzer_context, indent=2),
            title_edits_allowed=str(allow_title_edits).lower(),
            one_page=str(one_page).lower(),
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

        title_edits, title_warnings = _validate_title_edits(
            parsed.get("title_edits") or [], state["profile"], allow_title_edits
        )
        warnings.extend(title_warnings)

        drop_order, drop_warnings = _validate_drop_order(
            parsed.get("drop_order") or [], bullet_index, selected, one_page
        )
        warnings.extend(drop_warnings)

        return {
            "tailored_bullets": selected,
            "title_edits": title_edits,
            "drop_order": drop_order,
            "relevant_skills": [
                s for s in parsed.get("relevant_skills") or [] if isinstance(s, str)
            ],
            "tailor_summary": parsed.get("summary"),
            "tailor_warnings": warnings,
            "total_cost_usd": (
                state.get("total_cost_usd", 0.0) + result.estimated_cost_usd
            ),
        }

    return tailor_node