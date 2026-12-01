from __future__ import annotations

from typing import Any, Literal, TypedDict


Status = Literal[
    "pending",
    "rejected_prefilter",
    "rejected_analyzer",
    "passed",
]


class PipelineState(TypedDict, total=False):
    """State threaded through the JD-evaluation pipeline.

    `total=False` so each node can return a partial dict that LangGraph
    merges into the running state. See `backend/app/graph/pipeline.py`.
    """

    # Inputs (set by caller)
    jd_text: str
    jd_url: str
    jd_id: str
    profile: dict[str, Any]
    allow_title_edits: bool
    one_page: bool

    # Prefilter (embedding cosine similarity) outputs
    prefilter_score: float

    # Analyzer (LLM scoring) outputs
    analyzer_score: float
    analyzer_reasoning: str
    matched_experience_ids: list[str]
    matched_skills: list[str]
    key_gaps: list[str]
    stage_alignment: Literal["match", "stretch_up", "stretch_down", "mismatch"]

    # Tailor outputs
    tailored_bullets: list[dict[str, Any]]
    title_edits: list[dict[str, Any]]
    drop_order: list[dict[str, Any]]
    relevant_skills: list[str]
    tailor_summary: str
    tailor_warnings: list[str]

    # Cover Letter outputs
    cover_letter: dict[str, Any]
    cover_letter_warnings: list[str]

    # Aggregated outputs
    status: Status
    total_cost_usd: float