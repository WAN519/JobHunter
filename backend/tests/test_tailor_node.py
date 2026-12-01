from __future__ import annotations

import json

import pytest

from app.graph.nodes.tailor import (
    TAILOR_USER_TEMPLATE,
    _build_bullet_index,
    _validate_selected_bullets,
    build_tailor_system,
    make_tailor_node,
)

from .helpers import SAMPLE_JD, SAMPLE_PROFILE, FakeLLMProvider


def _valid_tailor_response() -> str:
    return json.dumps(
        {
            "selected_bullets": [
                {
                    "experience_id": "exp_test_hackathon",
                    "bullet_id": "b_test_1",
                    "original_text": "Shipped a multi-agent pipeline.",
                    "tailored_text": "Shipped a multi-agent LangGraph pipeline.",
                    "justification": "JD emphasizes LangGraph + agents.",
                }
            ],
            "summary": "Agentic AI engineer.",
            "_warnings": [],
        }
    )


def test_build_tailor_system_includes_profile():
    system = build_tailor_system(SAMPLE_PROFILE)
    assert "<master_profile>" in system
    assert "exp_test_hackathon" in system
    assert "b_test_1" in system


def test_user_template_wraps_jd_and_analyzer_context():
    rendered = TAILOR_USER_TEMPLATE.format(
        analyzer_context='{"matched_experience_ids": ["x"]}',
        title_edits_allowed="false",
        one_page="false",
        jd_text="JD",
    )
    assert "<analyzer_context>" in rendered
    assert "<title_edits_allowed>false</title_edits_allowed>" in rendered
    assert "<one_page>false</one_page>" in rendered
    assert "<jd>" in rendered


def test_build_bullet_index_extracts_pairs():
    index = _build_bullet_index(SAMPLE_PROFILE)
    assert ("exp_test_hackathon", "b_test_1") in index


def test_validate_drops_hallucinated_bullets():
    index = {("exp_real", "b_real")}
    selected = [
        {
            "experience_id": "exp_fake",
            "bullet_id": "b_fake",
            "original_text": "x",
            "tailored_text": "y",
            "justification": "z",
        },
        {
            "experience_id": "exp_real",
            "bullet_id": "b_real",
            "original_text": "x",
            "tailored_text": "y",
            "justification": "z",
        },
    ]
    valid, warnings = _validate_selected_bullets(selected, index)
    assert len(valid) == 1
    assert valid[0]["experience_id"] == "exp_real"
    assert any("hallucinated" in w for w in warnings)


def test_validate_drops_bullets_missing_required_fields():
    index = {("exp_real", "b_real")}
    selected = [
        {"experience_id": "exp_real", "bullet_id": "b_real"}  # missing 3 fields
    ]
    valid, warnings = _validate_selected_bullets(selected, index)
    assert valid == []
    assert any("missing fields" in w for w in warnings)


async def test_tailor_node_selects_and_rewrites():
    fake = FakeLLMProvider(response_text=_valid_tailor_response())
    node = make_tailor_node(llm_provider=fake, llm_model="fake-model")

    updates = await node(
        {
            "jd_text": SAMPLE_JD,
            "profile": SAMPLE_PROFILE,
            "matched_experience_ids": ["exp_test_hackathon"],
            "matched_skills": ["langgraph"],
            "key_gaps": [],
            "stage_alignment": "match",
            "analyzer_reasoning": "strong fit",
        }
    )

    assert len(updates["tailored_bullets"]) == 1
    bullet = updates["tailored_bullets"][0]
    assert bullet["bullet_id"] == "b_test_1"
    assert "LangGraph" in bullet["tailored_text"]
    assert updates["tailor_summary"] == "Agentic AI engineer."
    assert updates["tailor_warnings"] == []


async def test_tailor_node_enables_cache_system_and_uses_low_temperature():
    fake = FakeLLMProvider(response_text=_valid_tailor_response())
    node = make_tailor_node(llm_provider=fake, llm_model="fake-model")

    await node(
        {
            "jd_text": SAMPLE_JD,
            "profile": SAMPLE_PROFILE,
            "matched_experience_ids": [],
            "matched_skills": [],
            "key_gaps": [],
        }
    )

    assert len(fake.calls) == 1
    call = fake.calls[0]
    assert call["cache_system"] is True
    assert call["temperature"] == 0.2
    assert "<master_profile>" in call["system"]


async def test_tailor_node_drops_hallucinated_bullets_via_full_path():
    response = json.dumps(
        {
            "selected_bullets": [
                {
                    "experience_id": "exp_invented_by_llm",
                    "bullet_id": "b_invented",
                    "original_text": "fake",
                    "tailored_text": "also fake",
                    "justification": "fake",
                },
                {
                    "experience_id": "exp_test_hackathon",
                    "bullet_id": "b_test_1",
                    "original_text": "Shipped a multi-agent pipeline.",
                    "tailored_text": "Real rewrite.",
                    "justification": "real",
                },
            ],
        }
    )
    fake = FakeLLMProvider(response_text=response)
    node = make_tailor_node(llm_provider=fake, llm_model="fake-model")

    updates = await node(
        {
            "jd_text": SAMPLE_JD,
            "profile": SAMPLE_PROFILE,
            "matched_experience_ids": ["exp_test_hackathon"],
            "matched_skills": [],
            "key_gaps": [],
        }
    )

    assert len(updates["tailored_bullets"]) == 1
    assert updates["tailored_bullets"][0]["experience_id"] == "exp_test_hackathon"
    assert any("hallucinated" in w for w in updates["tailor_warnings"])


async def test_tailor_node_accumulates_cost():
    fake = FakeLLMProvider(response_text=_valid_tailor_response())
    node = make_tailor_node(llm_provider=fake, llm_model="fake-model")

    updates = await node(
        {
            "jd_text": SAMPLE_JD,
            "profile": SAMPLE_PROFILE,
            "matched_experience_ids": [],
            "matched_skills": [],
            "key_gaps": [],
            "total_cost_usd": 0.005,
        }
    )

    assert updates["total_cost_usd"] == pytest.approx(0.005 + 0.001)


async def test_tailor_node_raises_on_invalid_json():
    fake = FakeLLMProvider(response_text="Sorry I cannot do that.")
    node = make_tailor_node(llm_provider=fake, llm_model="fake-model")

    with pytest.raises(ValueError, match="no JSON object"):
        await node(
            {
                "jd_text": SAMPLE_JD,
                "profile": SAMPLE_PROFILE,
                "matched_experience_ids": [],
                "matched_skills": [],
                "key_gaps": [],
            }
        )

def _response_with_title_edit(original_title: str = "Test Hackathon") -> str:
    body = json.loads(_valid_tailor_response())
    body["title_edits"] = [
        {
            "experience_id": "exp_test_hackathon",
            "original_title": original_title,
            "tailored_title": "Test Hackathon (AI Agents)",
            "justification": "JD wording.",
        }
    ]
    return json.dumps(body)


async def _run_with_title_edit(allow: bool, original_title: str = "Test Hackathon"):
    fake = FakeLLMProvider(response_text=_response_with_title_edit(original_title))
    node = make_tailor_node(llm_provider=fake, llm_model="fake-model")
    updates = await node(
        {"jd_text": SAMPLE_JD, "profile": SAMPLE_PROFILE, "allow_title_edits": allow}
    )
    return fake, updates


async def test_tailor_node_keeps_title_edits_when_allowed():
    fake, updates = await _run_with_title_edit(allow=True)
    assert "<title_edits_allowed>true</title_edits_allowed>" in (
        fake.calls[0]["messages"][0].content
    )
    assert [e["tailored_title"] for e in updates["title_edits"]] == [
        "Test Hackathon (AI Agents)"
    ]
    assert updates["tailor_warnings"] == []


async def test_tailor_node_drops_title_edits_when_not_allowed():
    fake, updates = await _run_with_title_edit(allow=False)
    assert "<title_edits_allowed>false</title_edits_allowed>" in (
        fake.calls[0]["messages"][0].content
    )
    assert updates["title_edits"] == []
    assert any("not enabled" in w for w in updates["tailor_warnings"])


async def test_tailor_node_drops_title_edit_not_anchored_on_profile_title():
    _, updates = await _run_with_title_edit(allow=True, original_title="Made Up Title")
    assert updates["title_edits"] == []
    assert any("does not match profile" in w for w in updates["tailor_warnings"])


async def _run_drop_order(one_page: bool, drop_order: list[dict]):
    body = json.loads(_valid_tailor_response())
    body["drop_order"] = drop_order
    fake = FakeLLMProvider(response_text=json.dumps(body))
    node = make_tailor_node(llm_provider=fake, llm_model="fake-model")
    return await node(
        {"jd_text": SAMPLE_JD, "profile": SAMPLE_PROFILE, "one_page": one_page}
    )


async def test_tailor_node_drop_order_excludes_selected_and_unknown_bullets():
    updates = await _run_drop_order(
        True,
        [
            {"experience_id": "exp_test_hackathon", "bullet_id": "b_test_1"},  # selected
            {"experience_id": "exp_fake", "bullet_id": "b_fake"},
        ],
    )
    assert updates["drop_order"] == []
    assert any("unknown drop_order" in w for w in updates["tailor_warnings"])


async def test_tailor_node_ignores_drop_order_when_one_page_is_off():
    updates = await _run_drop_order(
        False, [{"experience_id": "exp_test_hackathon", "bullet_id": "b_test_1"}]
    )
    assert updates["drop_order"] == []
