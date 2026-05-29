from __future__ import annotations

import json

import pytest

from app.graph.nodes.analyzer import make_analyzer_node

from .helpers import SAMPLE_JD, SAMPLE_PROFILE, VALID_ANALYZER_JSON, FakeLLMProvider


async def test_analyzer_node_parses_response_and_passes_threshold():
    high_match = json.dumps(
        {
            "reasoning": "Strong alignment on agentic AI.",
            "matched_experience_ids": ["exp_test_hackathon"],
            "matched_skills": ["langgraph", "python"],
            "key_gaps": [],
            "stage_alignment": "match",
            "match_score": 0.85,
        }
    )
    fake = FakeLLMProvider(response_text=high_match)
    node = make_analyzer_node(
        llm_provider=fake, llm_model="fake-model", threshold=0.7
    )

    updates = await node({"jd_text": "JD", "profile": SAMPLE_PROFILE})

    assert updates["status"] == "passed"
    assert updates["analyzer_score"] == 0.85
    assert updates["stage_alignment"] == "match"
    assert updates["matched_experience_ids"] == ["exp_test_hackathon"]


async def test_analyzer_node_marks_rejected_when_below_threshold():
    fake = FakeLLMProvider(response_text=VALID_ANALYZER_JSON)  # match_score: 0.25
    node = make_analyzer_node(
        llm_provider=fake, llm_model="fake-model", threshold=0.7
    )

    updates = await node({"jd_text": SAMPLE_JD, "profile": SAMPLE_PROFILE})

    assert updates["status"] == "rejected_analyzer"
    assert updates["analyzer_score"] == 0.25
    assert updates["stage_alignment"] == "mismatch"


async def test_analyzer_node_enables_cache_system():
    fake = FakeLLMProvider(response_text=VALID_ANALYZER_JSON)
    node = make_analyzer_node(
        llm_provider=fake, llm_model="fake-model", threshold=0.5
    )

    await node({"jd_text": SAMPLE_JD, "profile": SAMPLE_PROFILE})

    assert len(fake.calls) == 1
    call = fake.calls[0]
    assert call["cache_system"] is True
    assert "<master_profile>" in call["system"]
    assert call["temperature"] == 0.0


async def test_analyzer_node_accumulates_cost():
    fake = FakeLLMProvider(response_text=VALID_ANALYZER_JSON)
    node = make_analyzer_node(
        llm_provider=fake, llm_model="fake-model", threshold=0.5
    )

    updates = await node(
        {"jd_text": SAMPLE_JD, "profile": SAMPLE_PROFILE, "total_cost_usd": 0.005}
    )

    assert updates["total_cost_usd"] == pytest.approx(0.005 + 0.001)