from __future__ import annotations

import json

import pytest

from app.graph.nodes.cover_letter import (
    COVER_LETTER_USER_TEMPLATE,
    build_cover_letter_system,
    make_cover_letter_node,
)

from .helpers import SAMPLE_JD, SAMPLE_PROFILE, FakeLLMProvider


SAMPLE_TAILORED_BULLETS = [
    {
        "experience_id": "exp_test_hackathon",
        "bullet_id": "b_test_1",
        "original_text": "Shipped a multi-agent pipeline.",
        "tailored_text": "Shipped a multi-agent LangGraph pipeline.",
        "justification": "JD highlights LangGraph + agents.",
    }
]


def _valid_response(**overrides) -> str:
    base = {
        "company_name": "Anthropic",
        "role_title": "AI Engineer",
        "opener": "Anthropic's posting for an AI Engineer caught my eye because of the LangGraph focus.",
        "body_paragraphs": [
            "Body paragraph 1 anchored on multi-agent work.",
            "Body paragraph 2 anchored on production shipping.",
        ],
        "closer": "Happy to dig into the design tradeoffs in a 30-minute chat.",
        "_warnings": [],
    }
    base.update(overrides)
    return json.dumps(base)


def test_build_cover_letter_system_includes_profile():
    system = build_cover_letter_system(SAMPLE_PROFILE)
    assert "<master_profile>" in system
    assert "exp_test_hackathon" in system


def test_build_cover_letter_system_carries_approved_examples():
    # Examples ride inside the cached profile block, so they cost cache-read
    # tokens only and need no extra prompt plumbing.
    profile = {
        **SAMPLE_PROFILE,
        "cover_letter_examples": [
            {"role_title": "QA Engineer", "company": "Acme", "text": "EXAMPLE-LETTER-BODY"}
        ],
    }
    system = build_cover_letter_system(profile)
    profile_block = system[system.index("<master_profile>") :]
    assert "EXAMPLE-LETTER-BODY" in profile_block


def test_user_template_includes_all_inputs():
    rendered = COVER_LETTER_USER_TEMPLATE.format(
        analyzer_context="{}", tailored_bullets="[]", jd_text="JD"
    )
    assert "<analyzer_context>" in rendered
    assert "<tailored_bullets>" in rendered
    assert "<jd>" in rendered


async def test_cover_letter_node_returns_structured_letter():
    fake = FakeLLMProvider(response_text=_valid_response())
    node = make_cover_letter_node(llm_provider=fake, llm_model="fake-model")

    updates = await node(
        {
            "jd_text": SAMPLE_JD,
            "profile": SAMPLE_PROFILE,
            "tailored_bullets": SAMPLE_TAILORED_BULLETS,
            "matched_skills": ["langgraph"],
            "key_gaps": [],
            "stage_alignment": "match",
            "analyzer_reasoning": "strong fit",
        }
    )

    letter = updates["cover_letter"]
    assert letter["company_name"] == "Anthropic"
    assert letter["role_title"] == "AI Engineer"
    assert "LangGraph" in letter["opener"]
    assert len(letter["body_paragraphs"]) == 2
    assert letter["closer"]
    assert updates["cover_letter_warnings"] == []


async def test_cover_letter_node_enables_cache_system_and_uses_warmer_temperature():
    fake = FakeLLMProvider(response_text=_valid_response())
    node = make_cover_letter_node(llm_provider=fake, llm_model="fake-model")

    await node(
        {
            "jd_text": SAMPLE_JD,
            "profile": SAMPLE_PROFILE,
            "tailored_bullets": SAMPLE_TAILORED_BULLETS,
            "matched_skills": [],
            "key_gaps": [],
        }
    )

    assert len(fake.calls) == 1
    call = fake.calls[0]
    assert call["cache_system"] is True
    assert call["temperature"] == 0.4
    assert "<master_profile>" in call["system"]
    # Tailored bullets must reach the LLM in the user message
    user_msg = call["messages"][0].content
    assert "<tailored_bullets>" in user_msg
    assert "b_test_1" in user_msg


async def test_cover_letter_node_propagates_llm_self_warnings():
    response = _valid_response(
        _warnings=["could not extract role_title from JD"], role_title=None
    )
    fake = FakeLLMProvider(response_text=response)
    node = make_cover_letter_node(llm_provider=fake, llm_model="fake-model")

    updates = await node(
        {
            "jd_text": SAMPLE_JD,
            "profile": SAMPLE_PROFILE,
            "tailored_bullets": SAMPLE_TAILORED_BULLETS,
            "matched_skills": [],
            "key_gaps": [],
        }
    )

    assert updates["cover_letter"]["role_title"] is None
    assert "could not extract role_title from JD" in updates["cover_letter_warnings"]


async def test_cover_letter_node_warns_on_missing_required_field():
    # opener missing
    response = json.dumps(
        {
            "company_name": "Foo",
            "role_title": "Bar",
            "body_paragraphs": ["p1"],
            "closer": "c",
        }
    )
    fake = FakeLLMProvider(response_text=response)
    node = make_cover_letter_node(llm_provider=fake, llm_model="fake-model")

    updates = await node(
        {
            "jd_text": SAMPLE_JD,
            "profile": SAMPLE_PROFILE,
            "tailored_bullets": SAMPLE_TAILORED_BULLETS,
            "matched_skills": [],
            "key_gaps": [],
        }
    )

    assert any(
        "opener" in w and "missing required" in w
        for w in updates["cover_letter_warnings"]
    )
    # Cover letter still returned with whatever fields the LLM did supply
    assert updates["cover_letter"]["company_name"] == "Foo"


async def test_cover_letter_node_accumulates_cost():
    fake = FakeLLMProvider(response_text=_valid_response())
    node = make_cover_letter_node(llm_provider=fake, llm_model="fake-model")

    updates = await node(
        {
            "jd_text": SAMPLE_JD,
            "profile": SAMPLE_PROFILE,
            "tailored_bullets": SAMPLE_TAILORED_BULLETS,
            "matched_skills": [],
            "key_gaps": [],
            "total_cost_usd": 0.02,
        }
    )
    assert updates["total_cost_usd"] == pytest.approx(0.02 + 0.001)


async def test_cover_letter_node_raises_on_invalid_json():
    fake = FakeLLMProvider(response_text="Sorry, no.")
    node = make_cover_letter_node(llm_provider=fake, llm_model="fake-model")

    with pytest.raises(ValueError, match="no JSON object"):
        await node(
            {
                "jd_text": SAMPLE_JD,
                "profile": SAMPLE_PROFILE,
                "tailored_bullets": SAMPLE_TAILORED_BULLETS,
                "matched_skills": [],
                "key_gaps": [],
            }
        )