from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from .onboarding.agent import (
    OnboardingResult,
    default_schema_json,
    parse_resume_to_profile,
)
from .providers.factory import get_llm_provider_and_model


app = FastAPI(title="JobHunter Backend", version="0.1.0")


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