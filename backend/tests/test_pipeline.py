from __future__ import annotations

import json

import pytest

from app.graph.pipeline import build_pipeline

from .helpers import (
    SAMPLE_JD,
    SAMPLE_PROFILE,
    FakeEmbeddingProvider,
    FakeLLMProvider,
)


def _high_match_json() -> str:
    return json.dumps(
        {
            "reasoning": "Strong alignment.",
            "matched_experience_ids": ["exp_test_hackathon"],
            "matched_skills": ["langgraph"],
            "key_gaps": [],
            "stage_alignment": "match",
            "match_score": 0.85,
        }
    )


def _low_match_json() -> str:
    return json.dumps(
        {
            "reasoning": "Weak overlap.",
            "matched_experience_ids": [],
            "matched_skills": [],
            "key_gaps": ["Kubernetes", "distributed systems"],
            "stage_alignment": "mismatch",
            "match_score": 0.20,
        }
    )


async def test_pipeline_high_match_passes_all_gates():
    embed = FakeEmbeddingProvider([[1.0, 0.0], [1.0, 0.0]])  # cosine 1.0
    llm = FakeLLMProvider(response_text=_high_match_json())

    pipeline = build_pipeline(
        analyzer_llm=llm,
        analyzer_model="fake-llm",
        embedding_provider=embed,
        embedding_model="fake-emb",
        prefilter_threshold=0.6,
        analyzer_threshold=0.7,
    )

    final = await pipeline.ainvoke(
        {"jd_text": SAMPLE_JD, "profile": SAMPLE_PROFILE}
    )

    assert final["status"] == "passed"
    assert final["prefilter_score"] == pytest.approx(1.0)
    assert final["analyzer_score"] == 0.85
    assert len(llm.calls) == 1  # analyzer was called


async def test_pipeline_low_prefilter_short_circuits_analyzer():
    embed = FakeEmbeddingProvider([[1.0, 0.0], [0.0, 1.0]])  # cosine 0
    llm = FakeLLMProvider(response_text=_high_match_json())

    pipeline = build_pipeline(
        analyzer_llm=llm,
        analyzer_model="fake-llm",
        embedding_provider=embed,
        embedding_model="fake-emb",
        prefilter_threshold=0.6,
        analyzer_threshold=0.7,
    )

    final = await pipeline.ainvoke(
        {"jd_text": SAMPLE_JD, "profile": SAMPLE_PROFILE}
    )

    assert final["status"] == "rejected_prefilter"
    assert final["prefilter_score"] == pytest.approx(0.0, abs=1e-6)
    assert "analyzer_score" not in final
    assert len(llm.calls) == 0  # gated before analyzer


async def test_pipeline_high_prefilter_low_analyzer_rejects():
    embed = FakeEmbeddingProvider([[1.0, 0.0], [1.0, 0.0]])
    llm = FakeLLMProvider(response_text=_low_match_json())

    pipeline = build_pipeline(
        analyzer_llm=llm,
        analyzer_model="fake-llm",
        embedding_provider=embed,
        embedding_model="fake-emb",
        prefilter_threshold=0.6,
        analyzer_threshold=0.7,
    )

    final = await pipeline.ainvoke(
        {"jd_text": SAMPLE_JD, "profile": SAMPLE_PROFILE}
    )

    assert final["status"] == "rejected_analyzer"
    assert final["analyzer_score"] == 0.20
    assert len(llm.calls) == 1


async def test_pipeline_passing_match_reaches_tailor():
    embed = FakeEmbeddingProvider([[1.0, 0.0], [1.0, 0.0]])
    analyzer_llm = FakeLLMProvider(response_text=_high_match_json())
    tailor_response = json.dumps(
        {
            "selected_bullets": [
                {
                    "experience_id": "exp_test_hackathon",
                    "bullet_id": "b_test_1",
                    "original_text": "Shipped a multi-agent pipeline.",
                    "tailored_text": "Shipped a multi-agent LangGraph pipeline for the platform.",
                    "justification": "JD highlights LangGraph + multi-agent.",
                }
            ],
            "summary": "Agentic AI engineer with shipped multi-agent work.",
            "_warnings": [],
        }
    )
    tailor_llm = FakeLLMProvider(response_text=tailor_response)

    pipeline = build_pipeline(
        analyzer_llm=analyzer_llm,
        analyzer_model="fake-analyzer",
        tailor_llm=tailor_llm,
        tailor_model="fake-tailor",
        embedding_provider=embed,
        embedding_model="fake-emb",
        prefilter_threshold=0.6,
        analyzer_threshold=0.7,
    )

    final = await pipeline.ainvoke(
        {"jd_text": SAMPLE_JD, "profile": SAMPLE_PROFILE}
    )

    assert final["status"] == "passed"
    assert len(final["tailored_bullets"]) == 1
    assert final["tailored_bullets"][0]["bullet_id"] == "b_test_1"
    assert "LangGraph" in final["tailored_bullets"][0]["tailored_text"]
    assert final["tailor_warnings"] == []
    assert len(analyzer_llm.calls) == 1
    assert len(tailor_llm.calls) == 1


async def test_pipeline_cover_letter_without_tailor_raises():
    embed = FakeEmbeddingProvider([[1.0], [1.0]])
    analyzer_llm = FakeLLMProvider(response_text="{}")
    cover_letter_llm = FakeLLMProvider(response_text="{}")

    with pytest.raises(ValueError, match="cover_letter_llm requires tailor_llm"):
        build_pipeline(
            analyzer_llm=analyzer_llm,
            analyzer_model="fake",
            cover_letter_llm=cover_letter_llm,
            cover_letter_model="fake",
            embedding_provider=embed,
            embedding_model="fake",
            prefilter_threshold=0.6,
            analyzer_threshold=0.7,
        )


async def test_pipeline_full_flow_reaches_cover_letter():
    embed = FakeEmbeddingProvider([[1.0, 0.0], [1.0, 0.0]])
    analyzer_llm = FakeLLMProvider(response_text=_high_match_json())
    tailor_response = json.dumps(
        {
            "selected_bullets": [
                {
                    "experience_id": "exp_test_hackathon",
                    "bullet_id": "b_test_1",
                    "original_text": "Shipped a multi-agent pipeline.",
                    "tailored_text": "Shipped a multi-agent LangGraph pipeline.",
                    "justification": "JD highlights LangGraph.",
                }
            ],
            "summary": "Agentic AI engineer.",
            "_warnings": [],
        }
    )
    tailor_llm = FakeLLMProvider(response_text=tailor_response)
    cover_letter_response = json.dumps(
        {
            "company_name": "Anthropic",
            "role_title": "AI Engineer",
            "opener": "Anthropic's posting caught my eye.",
            "body_paragraphs": ["Body 1.", "Body 2."],
            "closer": "Happy to discuss.",
            "_warnings": [],
        }
    )
    cover_letter_llm = FakeLLMProvider(response_text=cover_letter_response)

    pipeline = build_pipeline(
        analyzer_llm=analyzer_llm,
        analyzer_model="fake-a",
        tailor_llm=tailor_llm,
        tailor_model="fake-t",
        cover_letter_llm=cover_letter_llm,
        cover_letter_model="fake-c",
        embedding_provider=embed,
        embedding_model="fake-emb",
        prefilter_threshold=0.6,
        analyzer_threshold=0.7,
    )

    final = await pipeline.ainvoke(
        {"jd_text": SAMPLE_JD, "profile": SAMPLE_PROFILE}
    )

    assert final["status"] == "passed"
    assert len(final["tailored_bullets"]) == 1
    assert final["cover_letter"]["company_name"] == "Anthropic"
    assert len(final["cover_letter"]["body_paragraphs"]) == 2
    assert len(analyzer_llm.calls) == 1
    assert len(tailor_llm.calls) == 1
    assert len(cover_letter_llm.calls) == 1


async def test_pipeline_rejected_analyzer_skips_tailor_and_cover_letter():
    embed = FakeEmbeddingProvider([[1.0, 0.0], [1.0, 0.0]])
    analyzer_llm = FakeLLMProvider(response_text=_low_match_json())
    tailor_llm = FakeLLMProvider(response_text="should not be called")
    cover_letter_llm = FakeLLMProvider(response_text="should not be called")

    pipeline = build_pipeline(
        analyzer_llm=analyzer_llm,
        analyzer_model="fake",
        tailor_llm=tailor_llm,
        tailor_model="fake",
        cover_letter_llm=cover_letter_llm,
        cover_letter_model="fake",
        embedding_provider=embed,
        embedding_model="fake-emb",
        prefilter_threshold=0.6,
        analyzer_threshold=0.7,
    )

    final = await pipeline.ainvoke(
        {"jd_text": SAMPLE_JD, "profile": SAMPLE_PROFILE}
    )

    assert final["status"] == "rejected_analyzer"
    assert len(tailor_llm.calls) == 0
    assert len(cover_letter_llm.calls) == 0


async def test_pipeline_rejected_analyzer_does_not_call_tailor():
    embed = FakeEmbeddingProvider([[1.0, 0.0], [1.0, 0.0]])
    analyzer_llm = FakeLLMProvider(response_text=_low_match_json())
    tailor_llm = FakeLLMProvider(response_text="should not be called")

    pipeline = build_pipeline(
        analyzer_llm=analyzer_llm,
        analyzer_model="fake-analyzer",
        tailor_llm=tailor_llm,
        tailor_model="fake-tailor",
        embedding_provider=embed,
        embedding_model="fake-emb",
        prefilter_threshold=0.6,
        analyzer_threshold=0.7,
    )

    final = await pipeline.ainvoke(
        {"jd_text": SAMPLE_JD, "profile": SAMPLE_PROFILE}
    )

    assert final["status"] == "rejected_analyzer"
    assert len(tailor_llm.calls) == 0
    assert "tailored_bullets" not in final