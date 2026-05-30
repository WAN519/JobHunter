from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from .graph.pipeline import build_default_pipeline
from .onboarding.agent import (
    OnboardingResult,
    default_schema_json,
    parse_resume_to_profile,
)
from .providers.factory import get_llm_provider_and_model


app = FastAPI(title="JobHunter Backend", version="0.1.0")

# Open CORS for local development. Chrome extensions have rotating
# extension IDs; locking origins down here adds friction without
# meaningful security since the backend already only listens on
# localhost.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


class OnboardRequest(BaseModel):
    resume_text: str


class OnboardResponse(BaseModel):
    profile: dict
    warnings: list[str]
    cost_usd: float
    tokens_in: int
    tokens_out: int
    model: str


@app.post("/api/onboard", response_model=OnboardResponse)
async def onboard(req: OnboardRequest) -> OnboardResponse:
    if not req.resume_text.strip():
        raise HTTPException(status_code=422, detail="resume_text is empty")

    provider, model = get_llm_provider_and_model("onboarding")
    try:
        result: OnboardingResult = await parse_resume_to_profile(
            resume_text=req.resume_text,
            schema_json=default_schema_json(),
            llm_provider=provider,
            llm_model=model,
        )
    except ValueError as e:
        raise HTTPException(status_code=502, detail=f"LLM output unusable: {e}") from e

    return OnboardResponse(
        profile=result.profile,
        warnings=result.warnings,
        cost_usd=result.cost_usd,
        tokens_in=result.tokens_in,
        tokens_out=result.tokens_out,
        model=result.model,
    )


class EvaluateRequest(BaseModel):
    jd_text: str
    profile: dict


class EvaluateResponse(BaseModel):
    status: str
    prefilter_score: float | None = None
    analyzer_score: float | None = None
    analyzer_reasoning: str | None = None
    matched_experience_ids: list[str] | None = None
    matched_skills: list[str] | None = None
    key_gaps: list[str] | None = None
    stage_alignment: str | None = None
    tailored_bullets: list[dict] | None = None
    tailor_summary: str | None = None
    tailor_warnings: list[str] | None = None
    cover_letter: dict | None = None
    cover_letter_warnings: list[str] | None = None
    total_cost_usd: float = 0.0


@app.post("/api/evaluate", response_model=EvaluateResponse)
async def evaluate(req: EvaluateRequest) -> EvaluateResponse:
    if not req.jd_text.strip():
        raise HTTPException(status_code=422, detail="jd_text is empty")
    if not req.profile:
        raise HTTPException(status_code=422, detail="profile is empty")

    pipeline = build_default_pipeline()
    try:
        final = await pipeline.ainvoke(
            {"jd_text": req.jd_text, "profile": req.profile}
        )
    except ValueError as e:
        raise HTTPException(status_code=502, detail=f"Pipeline failed: {e}") from e

    return EvaluateResponse(
        status=final.get("status", "unknown"),
        prefilter_score=final.get("prefilter_score"),
        analyzer_score=final.get("analyzer_score"),
        analyzer_reasoning=final.get("analyzer_reasoning"),
        matched_experience_ids=final.get("matched_experience_ids"),
        matched_skills=final.get("matched_skills"),
        key_gaps=final.get("key_gaps"),
        stage_alignment=final.get("stage_alignment"),
        tailored_bullets=final.get("tailored_bullets"),
        tailor_summary=final.get("tailor_summary"),
        tailor_warnings=final.get("tailor_warnings"),
        cover_letter=final.get("cover_letter"),
        cover_letter_warnings=final.get("cover_letter_warnings"),
        total_cost_usd=final.get("total_cost_usd", 0.0),
    )