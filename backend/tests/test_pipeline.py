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
        llm_provider=llm,
        llm_model="fake-llm",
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
        llm_provider=llm,
        llm_model="fake-llm",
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
        llm_provider=llm,
        llm_model="fake-llm",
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