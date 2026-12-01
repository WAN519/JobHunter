import base64
import binascii

from fastapi import FastAPI, File, HTTPException, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from .graph.pipeline import build_default_pipeline
from .onboarding.agent import (
    OnboardingResult,
    default_schema_json,
    parse_resume_to_profile,
)
from .onboarding.extract import UnsupportedResumeFormat, extract_resume_text
from .output.docx_inplace import render_tailored_docx
from .providers.factory import get_llm_provider_and_model

_DOCX_MEDIA_TYPE = (
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
)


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


async def _run_onboarding(resume_text: str) -> OnboardResponse:
    provider, model = get_llm_provider_and_model("onboarding")
    try:
        result: OnboardingResult = await parse_resume_to_profile(
            resume_text=resume_text,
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


@app.post("/api/onboard", response_model=OnboardResponse)
async def onboard(req: OnboardRequest) -> OnboardResponse:
    if not req.resume_text.strip():
        raise HTTPException(status_code=422, detail="resume_text is empty")
    return await _run_onboarding(req.resume_text)


@app.post("/api/onboard/file", response_model=OnboardResponse)
async def onboard_file(file: UploadFile = File(...)) -> OnboardResponse:
    data = await file.read()
    if not data:
        raise HTTPException(status_code=422, detail="uploaded file is empty")
    try:
        resume_text = extract_resume_text(file.filename or "", data)
    except UnsupportedResumeFormat as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    return await _run_onboarding(resume_text)


class ExtractTextResponse(BaseModel):
    text: str


@app.post("/api/extract-text", response_model=ExtractTextResponse)
async def extract_text(file: UploadFile = File(...)) -> ExtractTextResponse:
    """Plain text of an uploaded .docx/.pdf (e.g. an approved cover letter)."""
    data = await file.read()
    if not data:
        raise HTTPException(status_code=422, detail="uploaded file is empty")
    try:
        text = extract_resume_text(file.filename or "", data)
    except UnsupportedResumeFormat as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    return ExtractTextResponse(text=text)


class EvaluateRequest(BaseModel):
    jd_text: str
    profile: dict
    # "Tailor anyway": bypass the prefilter + analyzer gates so a user-chosen
    # JD reaches tailor + cover_letter regardless of match score.
    force: bool = False
    # Batch discovery: run analyzer only (cheap), skip tailor + cover_letter.
    analyze_only: bool = False
    # Opt-in: let Tailor propose JD-worded job titles (user approves each).
    allow_title_edits: bool = False
    # One-page mode: Tailor also ranks unselected bullets for dropping.
    one_page: bool = False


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
    title_edits: list[dict] | None = None
    drop_order: list[dict] | None = None
    relevant_skills: list[str] | None = None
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

    pipeline = (
        build_default_pipeline(
            prefilter_threshold=0.0,
            analyzer_threshold=0.0,
            analyze_only=req.analyze_only,
        )
        if req.force
        else build_default_pipeline(analyze_only=req.analyze_only)
    )
    try:
        final = await pipeline.ainvoke(
            {
                "jd_text": req.jd_text,
                "profile": req.profile,
                "allow_title_edits": req.allow_title_edits,
                "one_page": req.one_page,
            }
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
        title_edits=final.get("title_edits"),
        drop_order=final.get("drop_order"),
        relevant_skills=final.get("relevant_skills"),
        tailor_summary=final.get("tailor_summary"),
        tailor_warnings=final.get("tailor_warnings"),
        cover_letter=final.get("cover_letter"),
        cover_letter_warnings=final.get("cover_letter_warnings"),
        total_cost_usd=final.get("total_cost_usd", 0.0),
    )


class RenderDocxRequest(BaseModel):
    docx_base64: str
    # Loose dicts: a forced low-match tailor can emit null/missing fields;
    # render_tailored_docx skips malformed entries rather than 422-ing here.
    replacements: list[dict]
    # {original_title, tailored_title} pairs the user approved in review.
    title_replacements: list[dict] = []
    # One-page mode: drop these original bullet texts, least relevant first,
    # until the estimate fits one page (after compacting margins).
    one_page: bool = False
    drop_texts: list[str] = []
    # Skills the JD needs; the SKILLS section keeps only matching items.
    relevant_skills: list[str] = []


@app.post("/api/render-docx")
async def render_docx(req: RenderDocxRequest) -> Response:
    """Swap tailored bullets into the user's original .docx, preserving format."""
    try:
        docx_bytes = base64.b64decode(req.docx_base64, validate=True)
    except (binascii.Error, ValueError) as e:
        raise HTTPException(status_code=422, detail=f"invalid docx_base64: {e}") from e

    try:
        result = render_tailored_docx(
            docx_bytes,
            req.replacements,
            req.title_replacements,
            one_page=req.one_page,
            drop_texts=req.drop_texts,
            relevant_skills=req.relevant_skills,
        )
    except Exception as e:  # python-docx raises on a non-docx / corrupt file
        raise HTTPException(
            status_code=422, detail=f"could not edit .docx: {e}"
        ) from e

    return Response(
        content=result.docx_bytes,
        media_type=_DOCX_MEDIA_TYPE,
        headers={
            "X-Replaced-Count": str(result.replaced),
            "X-Unmatched-Count": str(len(result.unmatched)),
            "X-Dropped-Count": str(result.dropped),
            "X-Estimated-Pages": (
                "" if result.estimated_pages is None
                else f"{result.estimated_pages:.2f}"
            ),
        },
    )