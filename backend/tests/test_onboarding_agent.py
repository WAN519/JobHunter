from __future__ import annotations

import json

import pytest

from app.onboarding.agent import (
    OnboardingResult,
    _extract_json_object,
    _validate_profile,
    default_schema_json,
    parse_resume_to_profile,
)

from .helpers import FakeLLMProvider


def _minimal_valid_profile() -> dict:
    return {
        "version": "1.0",
        "meta": {"career_stage": "intern"},
        "basic": {"name": "Test User", "email": "test@example.com"},
        "experiences": [],
        "skills": {},
    }


def test_extract_strips_markdown_fences():
    text = "```json\n{\"a\": 1}\n```"
    assert _extract_json_object(text) == {"a": 1}


def test_extract_handles_preamble():
    text = "Here you go:\n\n{\"a\": 1}"
    assert _extract_json_object(text) == {"a": 1}


def test_extract_no_json_raises():
    with pytest.raises(ValueError, match="no JSON object"):
        _extract_json_object("just text")


def test_validate_minimal_profile_passes():
    schema = json.loads(default_schema_json())
    warnings = _validate_profile(_minimal_valid_profile(), schema)
    assert warnings == []


def test_validate_missing_required_field_warns():
    schema = json.loads(default_schema_json())
    incomplete = _minimal_valid_profile()
    del incomplete["skills"]
    warnings = _validate_profile(incomplete, schema)
    assert any("skills" in w for w in warnings)


async def test_parse_resume_returns_profile_and_no_warnings_on_clean_output():
    llm_text = json.dumps(_minimal_valid_profile())
    fake = FakeLLMProvider(response_text=llm_text)

    result = await parse_resume_to_profile(
        resume_text="some resume",
        schema_json=default_schema_json(),
        llm_provider=fake,
        llm_model="fake-model",
    )

    assert isinstance(result, OnboardingResult)
    assert result.profile["version"] == "1.0"
    assert result.warnings == []
    assert result.tokens_in == 100
    assert result.tokens_out == 50


async def test_parse_resume_propagates_llm_self_warnings():
    profile = _minimal_valid_profile()
    profile["_warnings"] = ["career_stage inferred from current education", "ambiguous date '2022'"]
    fake = FakeLLMProvider(response_text=json.dumps(profile))

    result = await parse_resume_to_profile(
        resume_text="some resume",
        schema_json=default_schema_json(),
        llm_provider=fake,
        llm_model="fake-model",
    )

    assert "career_stage inferred from current education" in result.warnings
    assert "ambiguous date '2022'" in result.warnings
    # _warnings is stripped from the returned profile (not part of schema)
    assert "_warnings" not in result.profile


async def test_parse_resume_surfaces_schema_violations_as_warnings():
    broken = _minimal_valid_profile()
    del broken["basic"]
    fake = FakeLLMProvider(response_text=json.dumps(broken))

    result = await parse_resume_to_profile(
        resume_text="r",
        schema_json=default_schema_json(),
        llm_provider=fake,
        llm_model="fake-model",
    )

    assert any("basic" in w for w in result.warnings)
    # Profile is still returned for the user to correct
    assert result.profile["version"] == "1.0"


async def test_parse_resume_raises_on_invalid_json():
    fake = FakeLLMProvider(response_text="I cannot do that.")
    with pytest.raises(ValueError, match="no JSON object"):
        await parse_resume_to_profile(
            resume_text="r",
            schema_json=default_schema_json(),
            llm_provider=fake,
            llm_model="fake-model",
        )


async def test_parse_resume_enables_cache_system():
    fake = FakeLLMProvider(response_text=json.dumps(_minimal_valid_profile()))

    await parse_resume_to_profile(
        resume_text="r",
        schema_json=default_schema_json(),
        llm_provider=fake,
        llm_model="fake-model",
    )

    assert len(fake.calls) == 1
    call = fake.calls[0]
    assert call["cache_system"] is True
    assert "<profile_schema>" in call["system"]
    assert call["temperature"] == 0.0