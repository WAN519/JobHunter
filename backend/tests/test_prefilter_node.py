from __future__ import annotations

import pytest

from app.graph.nodes.prefilter import (
    _cosine,
    _derive_profile_text,
    make_prefilter_node,
)

from .helpers import SAMPLE_PROFILE, FakeEmbeddingProvider


def test_cosine_identical_vectors():
    assert _cosine([1.0, 0.0, 0.0], [1.0, 0.0, 0.0]) == pytest.approx(1.0)


def test_cosine_orthogonal_vectors():
    assert _cosine([1.0, 0.0, 0.0], [0.0, 1.0, 0.0]) == pytest.approx(0.0, abs=1e-6)


def test_cosine_zero_vector_returns_zero():
    assert _cosine([0.0, 0.0, 0.0], [1.0, 1.0, 1.0]) == 0.0


def test_derive_profile_text_includes_summary_and_bullets():
    text = _derive_profile_text(SAMPLE_PROFILE)
    assert "MS student building agentic LLM systems." in text
    assert "Shipped a multi-agent pipeline." in text
    assert "langgraph" in text
    assert "Python" in text


def test_derive_profile_text_handles_empty_profile():
    assert _derive_profile_text({}) == ""


async def test_prefilter_passes_when_above_threshold():
    fake = FakeEmbeddingProvider([[1.0, 0.0, 0.0], [1.0, 0.0, 0.0]])
    node = make_prefilter_node(
        embedding_provider=fake, embedding_model="fake", threshold=0.6
    )

    updates = await node({"jd_text": "anything", "profile": SAMPLE_PROFILE})

    assert updates["status"] == "pending"
    assert updates["prefilter_score"] == pytest.approx(1.0)


async def test_prefilter_rejects_below_threshold():
    fake = FakeEmbeddingProvider([[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]])
    node = make_prefilter_node(
        embedding_provider=fake, embedding_model="fake", threshold=0.6
    )

    updates = await node({"jd_text": "anything", "profile": SAMPLE_PROFILE})

    assert updates["status"] == "rejected_prefilter"
    assert updates["prefilter_score"] == pytest.approx(0.0, abs=1e-6)


async def test_prefilter_calls_embedding_for_jd_and_profile():
    fake = FakeEmbeddingProvider([[1.0], [1.0]])
    node = make_prefilter_node(
        embedding_provider=fake, embedding_model="m", threshold=0.5
    )

    await node({"jd_text": "JD goes here", "profile": SAMPLE_PROFILE})

    assert len(fake.calls) == 2
    assert fake.calls[0]["text"] == "JD goes here"
    assert "agentic" in fake.calls[1]["text"]