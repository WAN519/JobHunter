from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import jsonschema

from ..providers.base import LLMProvider, Message
from ..skills._loader import load_skill


_SCHEMA_PATH = Path(__file__).resolve().parents[3] / "profile.schema.json"
_REQUIRED_TOP_LEVEL = {"version", "meta", "basic", "experiences", "skills"}


@dataclass(frozen=True)
class OnboardingResult:
    profile: dict[str, Any]
    warnings: list[str] = field(default_factory=list)
    tokens_in: int = 0
    tokens_out: int = 0
    cost_usd: float = 0.0
    model: str = ""


def default_schema_json() -> str:
    """Load profile.schema.json from the repo root."""
    return _SCHEMA_PATH.read_text(encoding="utf-8")


def _build_system(skill_body: str, schema_json: str) -> str:
    return (
        f"{skill_body}\n\n"
        f"<profile_schema>\n{schema_json}\n</profile_schema>"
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
            f"Onboarding response contained no JSON object: {text[:300]!r}"
        )
    return json.loads(cleaned[start : end + 1])


def _validate_profile(
    profile: dict[str, Any], schema: dict[str, Any]
) -> list[str]:
    """Run schema validation; return human-readable warnings (non-fatal)."""
    warnings: list[str] = []

    missing = _REQUIRED_TOP_LEVEL - profile.keys()
    if missing:
        warnings.append(
            f"profile is missing required top-level fields: {sorted(missing)}"
        )

    validator = jsonschema.Draft202012Validator(schema)
    for error in validator.iter_errors(profile):
        path = ".".join(str(p) for p in error.absolute_path) or "(root)"
        warnings.append(f"schema: {path} — {error.message}")

    return warnings


async def parse_resume_to_profile(
    *,
    resume_text: str,
    schema_json: str,
    llm_provider: LLMProvider,
    llm_model: str,
    max_tokens: int = 8192,
) -> OnboardingResult:
    """Call the Onboarding skill to convert resume text into a profile dict.

    Returns the parsed profile plus any LLM-self-reported warnings and any
    schema-validation warnings. Schema-invalid profiles are still returned —
    downstream UI surfaces warnings for the user to correct.
    """
    skill = load_skill("onboarding")
    system = _build_system(skill.body, schema_json)
    user_text = f"<resume>\n{resume_text}\n</resume>"

    result = await llm_provider.complete(
        model=llm_model,
        messages=[Message(role="user", content=user_text)],
        system=system,
        cache_system=True,
        max_tokens=max_tokens,
        temperature=0.0,
    )

    parsed = _extract_json_object(result.text)

    warnings: list[str] = []
    if "_warnings" in parsed:
        raw = parsed.pop("_warnings")
        if isinstance(raw, list):
            warnings.extend(str(w) for w in raw)

    schema = json.loads(schema_json)
    warnings.extend(_validate_profile(parsed, schema))

    return OnboardingResult(
        profile=parsed,
        warnings=warnings,
        tokens_in=result.tokens_in,
        tokens_out=result.tokens_out,
        cost_usd=result.estimated_cost_usd,
        model=result.model,
    )