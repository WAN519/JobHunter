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
from .state import PipelineState


def build_pipeline(
    *,
    llm_provider: LLMProvider,
    llm_model: str,
    embedding_provider: EmbeddingProvider,
    embedding_model: str,
    prefilter_threshold: float,
    analyzer_threshold: float,
    checkpointer: Any = None,
):
    """Compile the JD-evaluation LangGraph pipeline.

    Pipeline:
        START → prefilter → (gate) → analyzer → END
                            ↓
                           END (rejected_prefilter)

    Caller is responsible for providing fully-constructed LLM and embedding
    providers. Use `build_default_pipeline()` to wire from settings/factory.
    """
    prefilter = make_prefilter_node(
        embedding_provider=embedding_provider,
        embedding_model=embedding_model,
        threshold=prefilter_threshold,
    )
    analyzer = make_analyzer_node(
        llm_provider=llm_provider,
        llm_model=llm_model,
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
    g.add_edge("analyzer", END)

    if checkpointer is not None:
        return g.compile(checkpointer=checkpointer)
    return g.compile()


def build_default_pipeline(checkpointer: Any = None):
    """Wire providers and thresholds from settings/factory (production path)."""
    settings = get_settings()
    llm_provider, llm_model = get_llm_provider_and_model("analyzer")
    embedding_provider, embedding_model = get_embedding_provider_and_model()
    return build_pipeline(
        llm_provider=llm_provider,
        llm_model=llm_model,
        embedding_provider=embedding_provider,
        embedding_model=embedding_model,
        prefilter_threshold=settings.prefilter_threshold,
        analyzer_threshold=settings.analyzer_threshold,
        checkpointer=checkpointer,
    )