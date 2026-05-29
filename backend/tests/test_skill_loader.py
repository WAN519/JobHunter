from __future__ import annotations

import pytest

from app.skills._loader import Skill, load_skill


def test_load_analyzer_skill_returns_full_metadata():
    skill = load_skill("analyzer")
    assert isinstance(skill, Skill)
    assert skill.name == "analyzer"
    assert "Score JD-vs-profile match" in skill.description
    assert skill.metadata["version"] == "2026-05-29-v1"
    assert skill.metadata["output_format"] == "json"
    assert skill.metadata["cache"] == "ephemeral"


def test_load_analyzer_skill_body_contains_anti_hallucination_rules():
    body = load_skill("analyzer").body
    # Spot-check that the rubric, anti-halluc rules, and calibration made it through.
    assert "Scoring rubric" in body
    assert "Anti-hallucination rules" in body
    assert "match_score" in body
    assert "Calibration" in body


def test_load_skill_caches_result():
    # lru_cache should return the same object on repeated calls
    a = load_skill("analyzer")
    b = load_skill("analyzer")
    assert a is b


def test_load_missing_skill_raises_file_not_found():
    with pytest.raises(FileNotFoundError):
        load_skill("does-not-exist")