# JobHunter

An open-source Chrome Extension that captures jobs from LinkedIn and jobright.ai, scores fit against your master profile, and writes a tailored resume + a short cover letter for every match — all driven by a LangGraph multi-agent pipeline, all on your machine.

<!-- TODO: drop a 10-second demo.gif here showing:
     Onboarding (upload .docx/.pdf) → Matches (auto-populated) → Evaluate (live LLM)
     → Export .docx (files appear in ~/Downloads/JobHunter/...)
-->

---

## What it does

1. While you browse LinkedIn or jobright.ai job pages in Chrome, a content script captures the JD into local storage and a cheap analyzer pass scores it.
2. On a schedule (`chrome.alarms`), JobHunter also opens search-result URLs you configured in background tabs and harvests listings, then deep-scrapes the top-ranked ones.
3. For any captured job, one click runs the JD through a four-node LangGraph pipeline (prefilter → analyzer → tailor → cover letter) on a local Python backend, then surfaces the result in the extension's side panel.
4. JobHunter exports `resume.docx` plus `cover_letter.docx` to `~/Downloads/JobHunter/<Company>_<Role>_<jobId>/`. If you onboarded with a `.docx`, the resume is **your own file edited in place** — tailored bullets, a JD-specific summary and a trimmed skills section swapped in, every font and margin kept.
5. Review each change in the side panel (summary and bullet diffs, suggested titles, cover letter) before you apply.

Nothing leaves your machine except the LLM calls — your profile and scraped JDs live in `chrome.storage.local`.

---

## Quick start

Requires Python ≥ 3.11, Node ≥ 20, [uv](https://docs.astral.sh/uv/), and Chrome.

```bash
# 1. Clone
git clone https://github.com/WAN519/JobHunter.git
cd JobHunter

# 2. Backend
cd backend
uv sync
cp .env.example .env       # then fill in ANTHROPIC_API_KEY (and optionally OPENAI_API_KEY)
uv run uvicorn app.main:app --reload

# 3. Extension (in another terminal)
cd ../extension
npm install
npm run build
```

Then in Chrome:

1. Open `chrome://extensions/`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked** and pick `JobHunter/extension/dist/`
4. Click the JobHunter toolbar icon to open the side panel

First run shows an Onboarding screen — upload your resume (`.docx` or `.pdf`) or paste the text, and a one-shot LLM call turns it into a structured profile saved to `chrome.storage.local`. Legacy `.doc` is not supported; save it as `.docx` or export to PDF first.

---

## How it works

```mermaid
flowchart TD
    subgraph Browser["Chrome"]
        CS["Content scripts<br/>LinkedIn + jobright.ai"]
        SW["Service worker<br/>chrome.alarms + batch"]
        SP["Side panel<br/>React UI"]
    end

    subgraph Storage["chrome.storage.local"]
        Profile["profile"]
        Settings["settings"]
        JDs["jd:* / listing:*"]
        Results["result:*"]
    end

    subgraph Backend["Python backend (FastAPI)"]
        API["/api/onboard · /api/evaluate<br/>/api/render-docx · /api/extract-text"]
        Pipeline["LangGraph pipeline"]
        Skills["skills/ — SKILL.md prompts"]
        Providers["LLM providers"]
    end

    CS --> JDs
    SW --> CS
    SP <--> Storage
    SP <-->|HTTP localhost| API
    API --> Pipeline
    Pipeline --> Skills
    Pipeline --> Providers
    Providers --> Anthropic
    Providers --> OpenAI["OpenAI (embeddings)"]
    Providers --> Ollama["Ollama (localhost)"]

    SP -->|chrome.downloads| Output["~/Downloads/JobHunter/...docx"]
```

The pipeline itself is a four-node LangGraph state machine with cost-gating at each transition:

```mermaid
flowchart LR
    Start([JD + Profile]) --> Pre[Prefilter<br/>cosine similarity]
    Pre -->|< 0.6| Drop1[Rejected]
    Pre -->|>= 0.6| Analyzer[Analyzer<br/>Haiku 4.5]
    Analyzer -->|< 0.7| Drop2[Rejected]
    Analyzer -->|>= 0.7| Tailor[Tailor<br/>Sonnet 4.6]
    Tailor --> CL[Cover Letter<br/>Sonnet 4.6]
    CL --> Out([Tailored bullets<br/>+ Cover letter])
```

Reject decisions short-circuit: a JD that fails the embedding gate never hits the LLM analyzer; one that fails the analyzer never hits the Sonnet calls. This is what keeps the API budget under $15/month for ~600 JDs/month.

---

## Skills

LLM prompts live as separate Markdown files under `backend/app/skills/<name>/SKILL.md` following the [OpenClaw skill convention](https://github.com/openclaw/openclaw). Each has YAML frontmatter (name, description, version, owner, eval suite, model hint, cache policy) and a lean body covering the rubric, anti-hallucination rules, and output schema.

| Skill | Role | Default model |
| --- | --- | --- |
| `onboarding` | Resume text → structured profile JSON (conforms to `profile.schema.json`). | Sonnet 4.6 |
| `analyzer` | JD + profile → match score (0–1), matched experience IDs, key gaps, stage alignment. | Haiku 4.5 |
| `tailor` | Pick 4–6 strongest bullets and lightly edit them; rewrite the summary for the JD; list relevant skills; rank the rest for one-page trimming; optionally suggest same-level title wording. Never invents. | Sonnet 4.6 |
| `cover_letter` | Weave tailored bullets into a short letter led by the JD's core function, styled after letters you approved (`cover_letter_examples`); banned-phrasing list prevents "passionate about" / "self-starter" tells. | Sonnet 4.6 |

Editing a prompt is just editing the `.md`. Run the test suite to verify the loader still finds it.

---

## Tech stack

| Layer | Choice |
| --- | --- |
| Extension | TypeScript, React 19, Vite 6, @crxjs/vite-plugin (Manifest V3) |
| Backend | Python 3.11+, FastAPI, uv |
| Orchestration | LangGraph (Python) |
| LLM | Anthropic Claude (Haiku 4.5 + Sonnet 4.6), with optional Ollama for local-only running |
| Embeddings | OpenAI `text-embedding-3-small` or Ollama `nomic-embed-text` |
| Output | `python-docx` edits your original resume in place; `docx` (npm) for the cover letter and the fallback template; `chrome.downloads` for delivery |
| Storage | `chrome.storage.local` (no external database) |
| Testing | pytest (backend) + vitest + happy-dom (extension) |

---

## Cost model

Per CLAUDE.md, the project is built to fit a **$20/month hard cap**, with actual spend usually under $15.

Math at 600 JDs/month, default routing:

| Stage | Calls / month | Per call | Subtotal |
| --- | --- | --- | --- |
| Embedding prefilter | 600 (JD) + ~1 (profile, cached) | $0.00004 | ~$0.03 |
| Analyzer (Haiku) | 600 | ~$0.005 | ~$3 |
| Tailor (Sonnet, w/ cache) | ~180 (top 30%) | ~$0.035 | ~$6.30 |
| Cover Letter (Sonnet, w/ cache) | ~180 | ~$0.025 | ~$4.50 |
| **Total** | | | **~$14/month** |

Levers if you need to shrink further:
- Tighten `ANALYZER_THRESHOLD` (default 0.7) — fewer JDs reach the expensive Sonnet calls.
- Route Tailor and Cover Letter to Ollama — `<provider>:<model>` in `.env` is per-task.
- Reduce `MAX_JOBS_PER_BATCH` in Settings.

Anthropic prompt caching is applied to the master profile context in every Sonnet/Haiku call (`cache: ephemeral` in each skill's frontmatter), cutting input-token cost ~90% after the first call.

---

## Configuration

Two layers:

**Backend `.env`** — provider keys + per-task model routing:

```
ANTHROPIC_API_KEY=sk-ant-...
OPENAI_API_KEY=sk-...                     # only needed for embeddings
OLLAMA_BASE_URL=http://localhost:11434

ANALYZER_MODEL=anthropic:claude-haiku-4-5
TAILOR_MODEL=anthropic:claude-sonnet-4-6
COVER_LETTER_MODEL=anthropic:claude-sonnet-4-6
ONBOARDING_MODEL=anthropic:claude-sonnet-4-6
EMBEDDING_MODEL=openai:text-embedding-3-small

PREFILTER_THRESHOLD=0.6
ANALYZER_THRESHOLD=0.7
```

**Extension Settings panel** — user-facing knobs:

- LinkedIn search URLs to harvest on schedule (one per line)
- Batch interval (`chrome.alarms.periodInMinutes`, default 360 = 6h)
- Max jobs per batch (default 6)
- Tab dwell time (default 6000ms — gives the content script time to run)
- **One-page resume** (off by default): tighten margins, fold awards into one line, then drop the bullets least relevant to the JD until the page estimate fits
- **Suggest JD-worded job titles** (off by default): same function and level only; every suggestion needs your tick before export
- **Cover letter examples**: upload or paste letters you approved; new letters copy their structure and tone, never their facts
- **Replace resume**: re-run onboarding on a new file (examples are kept)

Settings are stored in `chrome.storage.local` and reapplied to the alarm on extension load.

---

## Project structure

```
JobHunter/
├── README.md
├── CLAUDE.md                       project spec / convention guide
├── LICENSE                         MIT
├── profile.schema.json             master profile JSON Schema (public)
├── profile.example.json            fictional "Jane Doe" example
│
├── backend/                        Python FastAPI
│   ├── pyproject.toml
│   ├── app/
│   │   ├── main.py                 FastAPI app + endpoints
│   │   ├── settings.py             Pydantic Settings (env-backed)
│   │   ├── providers/              LLMProvider abstraction (anthropic, openai, ollama)
│   │   ├── graph/                  LangGraph state, nodes, pipeline
│   │   ├── skills/                 OpenClaw skill folders (SKILL.md)
│   │   │   ├── analyzer/SKILL.md
│   │   │   ├── tailor/SKILL.md
│   │   │   ├── cover_letter/SKILL.md
│   │   │   └── onboarding/SKILL.md
│   │   ├── onboarding/             resume → profile agent, .docx/.pdf text extraction
│   │   └── output/                 in-place .docx editing, skills trim, awards fold, page estimate
│   └── tests/                      pytest, 135 tests
│
└── extension/                      Chrome Extension (TS + React)
    ├── manifest (defined in vite.config.ts)
    ├── src/
    │   ├── service-worker/         background.ts + batch-runner.ts
    │   ├── content-scripts/        linkedin.ts + jobright.ts (DOM scraping)
    │   ├── side-panel/             React UI (Matches / Detail / Settings / Onboarding)
    │   └── shared/                 api, types, docx, scrape, batch, settings
    └── tests/                      vitest + happy-dom, 60 tests
```

---

## Status

| # | Task | Status |
| --- | --- | --- |
| 1 | Onboarding agent + endpoint | done |
| 2 | Monorepo skeleton | done |
| 3 | LLMProvider abstraction (Anthropic + Ollama + OpenAI embeddings) | done |
| 4 | LangGraph pipeline + Analyzer + embedding gate | done |
| 5 | Tailor node | done |
| 6 | Cover Letter node | done |
| 7 | Chrome Extension scaffold (Manifest V3, side panel) | done |
| 8 | LinkedIn content scripts (JD detail + listings) | done |
| 9 | chrome.alarms batch scraping + Settings UI | done |
| 10 | Side-panel review UI (bullet diff + cover letter preview) | done |
| 11 | `.docx` export via chrome.downloads | done |
| 12 | Eval harness with golden JDs | done |
| 13 | README polish + demo gif | done |

Since the MVP: jobright.ai capture, in-place `.docx` export, JD-tailored summary, skills trim, one-page mode, cover letter examples, opt-in title suggestions.

Skip-listed (intentional, see CLAUDE.md):

- Other job boards (Greenhouse / Lever / Ashby) — v0.2
- Multi-language (Chinese resumes) — out of scope
- Fully automated submission — human-in-the-loop stays mandatory
- Multiple resume templates — single ATS-friendly template only

---

## Limitations

- **LinkedIn ToS.** Scraping LinkedIn programmatically violates their Terms of Service. JobHunter sidesteps the worst risk by running inside *your own logged-in browser session* using content scripts (not headless Playwright bots), and rate-limits tab opens to roughly one every 6 seconds. Your account, your risk — use at your own discretion.
- **DOM selectors drift.** LinkedIn changes its class names frequently. Each scraped field has a 3–5-selector fallback chain in `extension/src/shared/scrape/selectors.ts`; when something breaks, inspect the live DOM and prepend the new selector.
- **One-page is an estimate.** python-docx has no layout engine, so page fit comes from a character-count model calibrated against Microsoft Word (`backend/app/output/page_estimate.py`). Unusual fonts or layouts can misjudge by a line — open the file before sending.
- **jobright.ai layout.** The JD block is found by its section headings, not class names; a layout without the usual headings falls back to a looser guess.
- **ATS variance.** The exported `.docx` is single-column, Calibri, native paragraph bullets, no tables — which works for most major ATS parsers (Greenhouse, Lever, Workday). Some boutique ATS still struggle. Always preview before submitting.
- **Prompt calibration.** The golden-JD eval covers the analyzer only; tailor and cover-letter output are not yet evaluated automatically, so review them. Match scores drift for ambiguous seniority. The `_warnings` field on every skill output flags self-uncertain decisions for review.
- **Service-worker lifecycle.** Chrome MV3 service workers can be killed during a batch run. `seen:<jobId>` is marked *before* the JD tab opens, so a crashed batch doesn't re-queue everything next cycle. The cost: a transient scrape failure isn't retried.

---

## Development

```bash
# Backend tests (mocked — no LLM calls, $0)
cd backend
uv run pytest -v

# Live-LLM eval against six golden JDs (opt-in, ~$0.03/run)
ANTHROPIC_API_KEY=... uv run python -m eval.run_eval

# Extension tests
cd ../extension
npm run test

# Extension dev mode (HMR for the side panel)
npm run dev
```

The eval suite (`backend/eval/`) hand-labels six JDs against the Jane Doe example profile across five regression dimensions: strong match, stage mismatch, off-domain reject, weak overlap, low-signal vague JD. Default `uv run pytest` does not invoke it; the harness is opt-in via `RUN_EVAL=1` or the `run_eval` CLI to keep CI free of LLM cost. Results land at `backend/eval/results/latest.md` as a Markdown table.

Conventions covered in [CLAUDE.md](./CLAUDE.md):

- Prompts live as `skills/<name>/SKILL.md` (OpenClaw convention).
- Profile data is a per-user concern; the schema is universal and lives in `profile.schema.json`. Never commit a real `profile.json`.
- Don't add features for hypothetical futures; don't refactor adjacent code while working on a task.

---

## Contributing

Issues and PRs welcome. Before opening one:

- Read [CLAUDE.md](./CLAUDE.md) for project scope and conventions.
- Run the full test suite (`pytest` and `npm run test`) and confirm green.
- For prompt changes, include before/after eval output (`python -m eval.run_eval`).

---

## License

MIT