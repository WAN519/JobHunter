"""Live-LLM eval for the analyzer prompt.

Skipped by default. To run:

    cd backend
    RUN_EVAL=1 ANTHROPIC_API_KEY=... uv run pytest eval/ -v

Costs ~$0.03 per full run on default Haiku 4.5 routing.
"""

from __future__ import annotations

import os

import pytest

if not os.environ.get("RUN_EVAL"):
    pytest.skip(
        "Eval suite — set RUN_EVAL=1 (and provide ANTHROPIC_API_KEY) to enable.",
        allow_module_level=True,
    )

# Imports below intentionally placed after the skip so the suite can still
# be collected (and skipped cleanly) on machines without API keys configured.

from app.graph.nodes.analyzer import make_analyzer_node  # noqa: E402
from app.providers.factory import get_llm_provider_and_model  # noqa: E402

from .cases import EvalCase, load_cases, load_example_profile  # noqa: E402


@pytest.fixture(scope="module")
def profile() -> dict:
    return load_example_profile()


@pytest.fixture(scope="module")
def analyzer():
    provider, model = get_llm_provider_and_model("analyzer")
    # threshold=0.0 so every case produces a result; gating is the
    # pipeline's job, not the eval's.
    return make_analyzer_node(llm_provider=provider, llm_model=model, threshold=0.0)


@pytest.mark.parametrize("case", load_cases(), ids=lambda c: c.id)
async def test_analyzer_meets_expectations(case: EvalCase, profile, analyzer):
    updates = await analyzer(
        {"jd_text": case.jd_text, "profile": profile}
    )

    exp = case.expected
    score = updates["analyzer_score"]
    stage = updates["stage_alignment"]
    matched_ids = updates.get("matched_experience_ids") or []
    matched_skills = updates.get("matched_skills") or []

    if "match_score_min" in exp:
        assert score >= exp["match_score_min"], (
            f"score {score:.2f} below min {exp['match_score_min']}"
        )
    if "match_score_max" in exp:
        assert score <= exp["match_score_max"], (
            f"score {score:.2f} above max {exp['match_score_max']}"
        )
    if "stage_alignment" in exp:
        assert stage == exp["stage_alignment"], (
            f"stage_alignment {stage!r} != expected {exp['stage_alignment']!r}"
        )
    if "must_include_experience_id" in exp:
        eid = exp["must_include_experience_id"]
        assert eid in matched_ids, (
            f"expected {eid!r} in matched_experience_ids {matched_ids}"
        )
    if "must_match_skill_substring" in exp:
        substring = exp["must_match_skill_substring"].lower()
        joined = " ".join(matched_skills).lower()
        assert substring in joined, (
            f"expected substring {substring!r} in matched_skills "
            f"{matched_skills}"
        )