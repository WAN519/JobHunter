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
    checkpointer: Any = None,
):
    """Compile the JD-evaluation LangGraph pipeline.

    Pipeline:
        START → prefilter → (gate) → analyzer → (gate) → tailor → END
                              ↓                     ↓
                             END                   END (rejected_analyzer)
                             (rejected_prefilter)

    If `tailor_llm` is None, the analyzer's "passed" path routes straight to
    END. This matches the early scaffolding usage; production should always
    pass a tailor provider.

    Caller constructs providers explicitly so tests can inject fakes.
    Use `build_default_pipeline()` to wire from settings/factory.
    """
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
        g.add_edge("tailor", END)
    else:
        g.add_edge("analyzer", END)

    if checkpointer is not None:
        return g.compile(checkpointer=checkpointer)
    return g.compile()


def build_default_pipeline(checkpointer: Any = None):
    """Wire providers and thresholds from settings/factory (production path)."""
    settings = get_settings()
    analyzer_llm, analyzer_model = get_llm_provider_and_model("analyzer")
    tailor_llm, tailor_model = get_llm_provider_and_model("tailor")
    embedding_provider, embedding_model = get_embedding_provider_and_model()
    return build_pipeline(
        analyzer_llm=analyzer_llm,
        analyzer_model=analyzer_model,
        tailor_llm=tailor_llm,
        tailor_model=tailor_model,
        embedding_provider=embedding_provider,
        embedding_model=embedding_model,
        prefilter_threshold=settings.prefilter_threshold,
        analyzer_threshold=settings.analyzer_threshold,
        checkpointer=checkpointer,
    )