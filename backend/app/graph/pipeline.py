from __future__ import annotations

from typing import Any

from langgraph.graph import END, START, StateGraph

from ..providers.base import EmbeddingProvider, LLMProvider
from ..providers.factory import (
    get_embedding_provider_and_model,
    get_llm_provider_and_model,
)
from ..settings import get_settings
from .nodes.analyzer import make_analyzer_node
from .nodes.cover_letter import make_cover_letter_node
from .nodes.prefilter import make_prefilter_node
from .nodes.tailor import make_tailor_node
from .state import PipelineState


def build_pipeline(
    *,
    analyzer_llm: LLMProvider,
    analyzer_model: str,
    embedding_provider: EmbeddingProvider,
    embedding_model: str,
    prefilter_threshold: float,
    analyzer_threshold: float,
    tailor_llm: LLMProvider | None = None,
    tailor_model: str | None = None,
    cover_letter_llm: LLMProvider | None = None,
    cover_letter_model: str | None = None,
    checkpointer: Any = None,
):
    """Compile the JD-evaluation LangGraph pipeline.

    Full pipeline (all nodes wired):
        START → prefilter → (gate) → analyzer → (gate) → tailor → cover_letter → END
                              ↓                     ↓
                             END                   END (rejected_analyzer)
                             (rejected_prefilter)

    If `tailor_llm` is None, analyzer's "passed" path goes straight to END.
    If `cover_letter_llm` is None, tailor's output goes straight to END.
    `cover_letter` requires `tailor` to be configured — otherwise the
    cover_letter node would never receive `tailored_bullets`.
    """
    if cover_letter_llm is not None and tailor_llm is None:
        raise ValueError(
            "cover_letter_llm requires tailor_llm — cover_letter consumes "
            "tailored_bullets produced by the tailor node."
        )

    prefilter = make_prefilter_node(
        embedding_provider=embedding_provider,
        embedding_model=embedding_model,
        threshold=prefilter_threshold,
    )
    analyzer = make_analyzer_node(
        llm_provider=analyzer_llm,
        llm_model=analyzer_model,
        threshold=analyzer_threshold,
    )

    g: StateGraph = StateGraph(PipelineState)
    g.add_node("prefilter", prefilter)
    g.add_node("analyzer", analyzer)

    g.add_edge(START, "prefilter")
    g.add_conditional_edges(
        "prefilter",
        lambda s: END if s.get("status") == "rejected_prefilter" else "analyzer",
        {END: END, "analyzer": "analyzer"},
    )

    if tailor_llm is not None and tailor_model is not None:
        tailor = make_tailor_node(
            llm_provider=tailor_llm,
            llm_model=tailor_model,
        )
        g.add_node("tailor", tailor)
        g.add_conditional_edges(
            "analyzer",
            lambda s: "tailor" if s.get("status") == "passed" else END,
            {"tailor": "tailor", END: END},
        )

        if cover_letter_llm is not None and cover_letter_model is not None:
            cover_letter = make_cover_letter_node(
                llm_provider=cover_letter_llm,
                llm_model=cover_letter_model,
            )
            g.add_node("cover_letter", cover_letter)
            g.add_edge("tailor", "cover_letter")
            g.add_edge("cover_letter", END)
        else:
            g.add_edge("tailor", END)
    else:
        g.add_edge("analyzer", END)

    if checkpointer is not None:
        return g.compile(checkpointer=checkpointer)
    return g.compile()


def build_default_pipeline(
    checkpointer: Any = None,
    *,
    prefilter_threshold: float | None = None,
    analyzer_threshold: float | None = None,
    analyze_only: bool = False,
):
    """Wire providers and thresholds from settings/factory (production path).

    `prefilter_threshold` / `analyzer_threshold` override the settings values
    when provided — used by the "tailor anyway" path, which passes 0.0 to
    bypass both gates so a user-chosen JD reaches tailor + cover_letter
    regardless of match score.

    `analyze_only=True` omits the tailor + cover_letter nodes (analyzer goes
    straight to END). Used by batch discovery to find passing jobs cheaply
    (Haiku only) — the expensive Sonnet tailoring runs later, on demand, for a
    job the user actually picks.
    """
    settings = get_settings()
    analyzer_llm, analyzer_model = get_llm_provider_and_model("analyzer")
    embedding_provider, embedding_model = get_embedding_provider_and_model()

    tailor_llm = tailor_model = cover_letter_llm = cover_letter_model = None
    if not analyze_only:
        tailor_llm, tailor_model = get_llm_provider_and_model("tailor")
        cover_letter_llm, cover_letter_model = get_llm_provider_and_model(
            "cover_letter"
        )
    return build_pipeline(
        analyzer_llm=analyzer_llm,
        analyzer_model=analyzer_model,
        tailor_llm=tailor_llm,
        tailor_model=tailor_model,
        cover_letter_llm=cover_letter_llm,
        cover_letter_model=cover_letter_model,
        embedding_provider=embedding_provider,
        embedding_model=embedding_model,
        prefilter_threshold=(
            settings.prefilter_threshold
            if prefilter_threshold is None
            else prefilter_threshold
        ),
        analyzer_threshold=(
            settings.analyzer_threshold
            if analyzer_threshold is None
            else analyzer_threshold
        ),
        checkpointer=checkpointer,
    )