from __future__ import annotations

import json

import pytest

from app.graph.nodes.analyzer import (
    ANALYZER_USER_TEMPLATE,
    _parse_analyzer_response,
    build_analyzer_system,
)
from app.skills._loader import load_skill

from .helpers import SAMPLE_PROFILE, VALID_ANALYZER_JSON


def test_build_analyzer_system_includes_skill_body_and_profile_in_xml_tag():
    system = build_analyzer_system(SAMPLE_PROFILE)
    skill_body = load_skill("analyzer").body
    assert skill_body in system
    assert "<master_profile>" in system
    assert "</master_profile>" in system
    assert "exp_test_hackathon" in system


def test_user_template_wraps_jd():
    rendered = ANALYZER_USER_TEMPLATE.format(jd_text="hello")
    assert "<jd>" in rendered
    assert "</jd>" in rendered
    assert "hello" in rendered


def test_parse_valid_json():
    parsed = _parse_analyzer_response(VALID_ANALYZER_JSON)
    assert parsed["match_score"] == 0.25
    assert parsed["stage_alignment"] == "mismatch"
    assert parsed["matched_experience_ids"] == ["exp_test_hackathon"]


def test_parse_strips_markdown_fences():
    fenced = f"```json\n{VALID_ANALYZER_JSON}\n```"
    parsed = _parse_analyzer_response(fenced)
    assert parsed["match_score"] == 0.25


def test_parse_strips_preamble():
    with_preamble = f"Here is my assessment:\n\n{VALID_ANALYZER_JSON}"
    parsed = _parse_analyzer_response(with_preamble)
    assert parsed["match_score"] == 0.25


def test_parse_no_json_raises():
    with pytest.raises(ValueError, match="no JSON object"):
        _parse_analyzer_response("Sorry I cannot help with that")


def test_parse_missing_required_field_raises():
    incomplete = json.dumps(
        {"reasoning": "r", "match_score": 0.5}
    )  # missing matched_experience_ids etc.
    with pytest.raises(ValueError, match="missing required fields"):
        _parse_analyzer_response(incomplete)