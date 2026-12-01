# Working Principles

## 1. Think Before Coding
Don't assume. Don't hide confusion. Surface tradeoffs.

Before implementing:

State your assumptions explicitly. If uncertain, ask.
If multiple interpretations exist, present them - don't pick silently.
If a simpler approach exists, say so. Push back when warranted.
If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First
Minimum code that solves the problem. Nothing speculative.

No features beyond what was asked.
No abstractions for single-use code.
No "flexibility" or "configurability" that wasn't requested.
No error handling for impossible scenarios.
If you write 200 lines and it could be 50, rewrite it.
Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes
Touch only what you must. Clean up only your own mess.

When editing existing code:

Don't "improve" adjacent code, comments, or formatting.
Don't refactor things that aren't broken.
Match existing style, even if you'd do it differently.
If you notice unrelated dead code, mention it - don't delete it.
When your changes create orphans:

Remove imports/variables/functions that YOUR changes made unused.
Don't remove pre-existing dead code unless asked.
The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution
Define success criteria. Loop until verified.

Transform tasks into verifiable goals:

"Add validation" → "Write tests for invalid inputs, then make them pass"
"Fix the bug" → "Write a test that reproduces it, then make it pass"
"Refactor X" → "Ensure tests pass before and after"
For multi-step tasks, state a brief plan:

1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

# JobHunter

Open-source Chrome Extension that automates job discovery, resume tailoring, and cover-letter generation using a multi-agent LangGraph pipeline. Designed to be usable by any tech-role job seeker.

---

## Current Status (2026-12-01)

- **Phase:** MVP-complete. All 13 tasks done.
- **Backend:** FastAPI + LangGraph pipeline (prefilter / analyzer / tailor / cover_letter), 4 OpenClaw-style skills, LLMProvider abstraction (Anthropic + Ollama + OpenAI-embed), 135 pytest tests passing. Endpoints: `/health`, `/api/onboard`, `/api/onboard/file`, `/api/evaluate`, `/api/render-docx`, `/api/extract-text`.
- **Extension:** Chrome Manifest V3 + React side panel with Onboarding / Matches / Detail / Settings views, LinkedIn + jobright.ai content scripts, chrome.alarms batch scraping, `.docx` export via `chrome.downloads`. 60 vitest tests passing.
- **Repo housekeeping done:** `profile.json`, `*.docx`, `*.pdf`, `.env*`, `.venv/`, `dist/`, `node_modules/` all in `.gitignore`.
- **Eval:** `backend/eval/` — six hand-labeled JDs against `profile.example.json`, opt-in with `RUN_EVAL=1` (default `uv run pytest` does not invoke the live LLM).
- **Cover letter examples (2026-10-27):** approved letters live in `profile.cover_letter_examples` and ride in the cached profile prompt as few-shot style references (never a fact source). Added from Settings (paste) or JobDetail ("Save as example"). Retrieval-based selection (embed JD, pick nearest example) is deferred to v0.2, once there are enough examples to retrieve from.
- **Job title edits (2026-10-27):** opt-in setting `allowTitleEdits` (default off). Tailor may propose same-function, same-level JD wording in `title_edits`; each needs an explicit tick in JobDetail before export. `experiences[].title` is never modified.
- **One-page mode (2026-10-28):** opt-in setting `onePage`. Tailor also returns `drop_order` (unselected bullets, least relevant first); the extension keeps one bullet per work/internship job; `/api/render-docx` compacts margins (min 0.5"/0.7"), folds the AWARDS section into one line (`app/output/awards_compact.py`), drops inline award lines the section repeats ("Individual" ones stay), then drops bullets until `app/output/page_estimate.py` says it fits, pruning project titles left with no bullets. The estimate is a char-count model calibrated against Word (`FITS_ONE_PAGE = 0.975`) — re-calibrate if it misjudges. Only works on the original-.docx path.
- **Tailored summary (2026-10-28):** Tailor's `summary` is a JD-tailored rewrite of `profile.summary` (≤45 words, profile facts only); export swaps it into the original .docx's Summary paragraph and JobDetail shows the before/after.
- **Skills trim (2026-10-28):** Tailor returns `relevant_skills`; `app/output/skills_filter.py` keeps only matching items in each SKILLS line (whole-word match) and removes lines left empty, before one-page fitting — so skills give way before projects. Certification/award lines are exempt.

---

## Goals

1. **Works end-to-end:** a daily job-hunt tool — polished, low-friction, no manual glue steps.
2. **Open source:** public on GitHub (MIT license), useful for any tech-role job seeker.

---

## Hard Constraints

| Constraint | Value |
| --- | --- |
| **LLM API budget** | $20/month hard cap (target: <$15/mo actual) |
| **Distribution form** | Chrome Extension (Manifest V3, TypeScript) + Python FastAPI backend |
| **License** | MIT |
| **Target users** | Tech-role job seekers only (MVP scope — schema atoms assume engineering-style bullets) |
| **Language** | English only — no multi-language support in scope |
| **Timeline** | 3-week MVP |

---

## Architecture

```
┌─────────────────────────────────────────┐         ┌────────────────────────────┐
│ Chrome Extension (TS + React)           │         │ Python Backend (FastAPI)   │
│                                         │  HTTP   │                            │
│ - Content scripts (LinkedIn DOM scrape) │ ──────▶ │ - LangGraph orchestration  │
│ - Side panel UI (review/edit/approve)   │ ◀────── │ - LLM provider abstraction │
│ - chrome.alarms (batch scheduling)      │         │ - Embedding pre-filter     │
│ - chrome.storage.local (Profile, jobs)  │         │ - .docx output rendering   │
│ - chrome.downloads (deliver files)      │         │ - Eval harness (pytest)    │
└─────────────────────────────────────────┘         └─────────────┬──────────────┘
                                                                  │
                                                  ┌───────────────┼───────────────┐
                                            Anthropic         OpenAI(*)       Ollama
                                         (Tailor, CoverL)   (embeddings)    (localhost)
                                                  *OpenAI deferred to v0.2
```

### Two operating modes

- **Mode A — Batch (auto):** `chrome.alarms` fires on schedule → service worker opens LinkedIn search URL in background tabs (`active:false`) → content script scrapes listings → dedup by `jobId` → each JD opened in another background tab and scraped → batched into Analyzer pipeline → high-match results surface in side panel.
- **Mode B — On-demand:** User browses to any LinkedIn JD → "Tailor this" button injected by content script → click triggers same pipeline for a single JD.

Both modes use the **same backend pipeline**; only the trigger and input batch size differ.

### Pre-filter gate (cost control)

Required gating before expensive nodes — otherwise budget blows:

```
Scrape → Embedding cosine similarity (text-embedding-3-small)
       → drop if < 0.6
       → LLM Analyzer (Haiku 4.5) — match score 0-1
       → drop if < threshold (default 0.7, user-configurable)
       → Tailor (Sonnet 4.6)
       → Cover Letter (Sonnet 4.6)
       → Output (.docx)
```

Budget math at 600 JDs/month:
- Without gate: ~$33/mo ❌
- With gate (top 30% pass): ~$13/mo ✅

---

## Tech Stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Extension | TypeScript + React + Vite + CRX plugin | Manifest V3, side panel |
| Backend | Python 3.11+ + FastAPI | uvicorn for local dev |
| Orchestration | LangGraph (Python) | Multi-agent state machine |
| LLM providers | Anthropic + Ollama (MVP); OpenAI (v0.2) | Abstracted behind `LLMProvider` interface |
| Embeddings | OpenAI `text-embedding-3-small` | ~$0.02/1M tokens, effectively free for this volume |
| Doc output | `docx` npm package | ATS-friendly single-column .docx, not PDF |
| Storage (extension) | `chrome.storage.local` | Master Profile, settings, job history |
| Storage (backend) | SQLite (file) | Eval results, optional cache |
| Eval | pytest + golden JD fixtures | Run nightly, results published in README |

### LLM routing (default config)

| Task | Model | Why |
| --- | --- | --- |
| Embedding pre-filter | `text-embedding-3-small` (OpenAI) | Cheapest semantic match |
| Analyzer (match scoring) | `claude-haiku-4-5` (Anthropic) | Cheap, fast classification |
| Tailor (resume bullets) | `claude-sonnet-4-6` (Anthropic) | Quality matters; benefits from prompt caching |
| Cover Letter | `claude-sonnet-4-6` (Anthropic) | Same |
| Onboarding Agent | `claude-sonnet-4-6` (Anthropic) | One-time per user; quality matters |
| Local fallback | `qwen2.5:7b` or `qwen2.5:32b` via Ollama | For users who don't want API costs |

### Prompt caching (mandatory for Anthropic calls)

Master Profile (~5K tokens, fixed per user) goes at the **front** of every Tailor / Cover Letter prompt with `cache_control: {"type": "ephemeral"}`. Reduces per-call input cost ~90%. Provider abstraction must skip `cache_control` gracefully for Ollama (unsupported).

---

## Repository Structure (planned)

```
/JobHunter
  ├── CLAUDE.md                   ← this file
  ├── README.md                   ← public-facing intro + install + demo
  ├── LICENSE                     ← MIT
  ├── .gitignore                  ← profile.json, .env, node_modules, __pycache__, *.docx, *.pdf
  ├── profile.schema.json         ← Master Profile JSON Schema (public)
  ├── profile.example.json        ← Jane Doe fake example (public)
  │
  ├── backend/                    ← Python FastAPI
  │   ├── pyproject.toml
  │   ├── app/
  │   │   ├── main.py             ← FastAPI app
  │   │   ├── settings.py         ← Pydantic Settings (env)
  │   │   ├── providers/          ← LLMProvider abstraction (anthropic, ollama, openai)
  │   │   ├── graph/              ← LangGraph state machine + nodes (analyzer, tailor, cover_letter)
  │   │   ├── skills/             ← Prompt skills (OpenClaw-style SKILL.md + frontmatter)
  │   │   │   └── <skill>/SKILL.md
  │   │   ├── onboarding/         ← Onboarding Agent
  │   │   └── output/             ← .docx rendering
  │   └── tests/
  │
  ├── extension/                  ← Chrome Extension
  │   ├── package.json
  │   ├── manifest.json
  │   ├── src/
  │   │   ├── service-worker/     ← Background orchestration, chrome.alarms
  │   │   ├── content-scripts/    ← LinkedIn JD + listing scrapers
  │   │   ├── side-panel/         ← React UI
  │   │   └── shared/             ← Types, API client
  │   └── public/
  │
  ├── eval/                       ← Evaluation harness
  │   ├── golden_jds/             ← ~20 hand-labeled JDs
  │   └── run_eval.py
  │
  └── docs/                       ← Architecture diagrams, design notes
```

---

## Key Design Principles

### 1. Strict separation: product code vs user data

The schema, prompts, eval fixtures, and example profile are public (in repo). The user's actual filled-in `profile.json` lives in `chrome.storage.local` and **never enters the repo**. `.gitignore` enforces this. When designing any feature, ask "does this require hardcoding one user's preferences?" — if yes, redesign.

### 2. Human-in-the-loop by default

Both batch and on-demand modes produce drafts the user reviews before download/submit. The side panel shows the diff between `raw_text` and tailored output, and the cover letter is editable inline. No fully-automated submission in MVP.

### 3. Atoms decompose, raw_text rewrites

Each resume bullet has:
- `raw_text`: the user's original sentence (used as base for rewriting)
- `atoms`: structured decomposition (actions, deliverable, components, scale, metric, outcome) used for SELECTION/RANKING by the Tailor node

Tailor matches `atoms.tech` and `tags` against the JD, then rewrites the chosen `raw_text` in the user's `writing_style`. Atoms are for retrieval; rewriting is from the source sentence.

### 4. Surface priority controls "default visibility"

`bullets[].surface_priority` (`high` / `medium` / `low`):
- `high`: Tailor always considers
- `medium`: considered when relevant
- `low`: surfaces only when JD strongly matches the bullet's domain (e.g., niche telecom bullets surface only for telecom-adjacent roles)

### 5. Open-source friendly defaults

Out-of-box config should let a new user run JobHunter for $0 (all Ollama). API providers are an upgrade path, not a requirement. README's "quick start" assumes Ollama path.

### 6. No backward-compat hacks

Pre-v1.0, schema can break. Don't add migrations or fallback handling — when the schema changes, update the example, update the prompt, move on.

---

## Master Profile

Defined in `profile.schema.json`. Reference example in `profile.example.json` (fictional "Jane Doe").

**High-level structure:**

```
profile.json
├── version           "1.0"
├── meta              { career_stage, last_updated }
├── basic             { name, email, location, links }
├── languages         [ {name, level}, ... ]
├── summary           "1-3 sentence positioning"
├── education         [ ... ]
├── experiences       [ { type, status, bullets: [ {raw_text, atoms, tags, ...} ] } ]
├── skills            { languages, ml_ai, backend_db, frontend, tools_infra, domain, certifications }
├── preferences       { target_roles, locations, salary, deal_breakers, ... }
├── writing_style     { tone, verbs, length_per_bullet, ... }
├── recommenders      [ ... ]
└── paragraph_templates  { cover_letter_opener, ... }
```

**Experience types** (`experiences[].type`):  
`work` / `internship` / `project` / `hackathon` / `competition` / `research` / `open-source` / `paper` / `talk` / `teaching` / `volunteer`

**Career stages** (`meta.career_stage`):  
`intern` / `new-grad` / `junior` / `mid` / `senior` / `staff` / `principal`

The user enters the profile via the **Onboarding Agent**: paste resume text → LLM parses to schema → user reviews and edits in side panel.

---

## 3-Week Plan

Tracked as 13 tasks (see TaskList for live status).

### Week 1 — Backend + Pipeline foundation
- #2 Set up monorepo + FastAPI skeleton + .gitignore + LICENSE
- #3 LLMProvider abstraction (Anthropic + Ollama)
- #4 LangGraph pipeline + Analyzer node + embedding gate
- #1 Onboarding Agent (prompt + endpoint)

### Week 2 — Extension + scraping
- #7 Chrome Extension scaffold (Manifest V3, React side panel)
- #8 LinkedIn content scripts (JD detail + search listing)
- #9 chrome.alarms batch flow (background tabs + rate limit + dedup)

### Week 3 — Content generation + polish
- #5 Tailor node (bullet selection + rewrite)
- #6 Cover Letter node
- #10 Side-panel review UI (matches list, diff, preview)
- #11 .docx output via `docx` npm + chrome.downloads
- #12 Eval harness (~20 golden JDs, pytest)
- #13 README polish (mermaid, demo gif, install guide)

### What's deferred to v0.2 (do NOT scope-creep these into MVP)
- OpenAI provider (Anthropic + Ollama cover MVP needs)
- Non-LinkedIn platforms (Greenhouse / Lever / Ashby)
- Autofill of application forms
- Multiple .docx templates
- Multi-language (non-English resumes) — out of scope
- Fully-automated submission (HITL stays mandatory)
- Onboarding wizard beyond paste-JSON or paste-resume-text

---

## Cost Management Cheat Sheet

| Lever | Action |
| --- | --- |
| Pre-filter | Embedding similarity gate (drop <0.6) before LLM Analyzer |
| Two-stage gate | LLM Analyzer threshold (default 0.7) before Tailor/CoverLetter |
| Model routing | Haiku for classification; Sonnet only for content generation |
| Prompt caching | Master Profile at front of prompt with `cache_control: ephemeral` |
| Local fallback | Ollama option keeps total cost at $0 if user opts in |
| Token budget telemetry | Backend logs per-task cost; warn when monthly projection > $15 |

---

## Open-Source Policy

- **License:** MIT.
- **Never commit:** real `profile.json`, `.env`, API keys, real resumes, real cover letters, batch result history, any maintainer PII beyond what's in `README` author credit.
- **`.gitignore` must include:** `profile.json`, `*.docx`, `*.pdf`, `.env*`, `chrome.storage.local.dump`, `eval/results/`, `node_modules/`, `__pycache__/`, `.venv/`, `dist/`, `build/`.
- **Example files use the fictional "Jane Doe" profile** in `profile.example.json`. Do not introduce maintainer data into any committed file.
- **Onboarding flow** is the canonical path for users to enter their data — README points there, never to "edit profile.json by hand" (though that's possible for power users).

---

## Conventions

### When working on this project (any Claude session)

- **Update CLAUDE.md** when architecture or scope changes — this is the single source of truth.
- **Schema changes** to `profile.schema.json` require parallel updates to `profile.example.json` and any backend validation code.
- **Prompts live in `backend/app/skills/<name>/SKILL.md`** following the [OpenClaw](https://github.com/openclaw/openclaw) skill convention: YAML frontmatter with required `name` + `description` (quoted, short trigger phrase), plus a `metadata` block carrying `version`, `owner`, `eval`, `output_format`, `model_hint`, `cache`. Body is markdown. Keep it lean — move long examples to `references/`, scripts to `scripts/`, templates to `assets/`. Loaded via `app.skills._loader.load_skill(name)`.
- **Eval before merging** prompt changes: run `eval/run_eval.py` on the golden JD set, ensure no regressions.
- **No new dependencies without justification** — every npm/pip package added needs a comment explaining why it beats stdlib/existing tooling.
- **No emojis in code or shipped UI** unless explicitly requested.
- **Verbose ≠ better:** README, prompts, and docs should be tight. Diagrams and tables over walls of text.

---

## Contact / Maintainer

Wan Luo — github.com/WAN519