"""CLI runner for the analyzer eval suite.

Runs every golden case through the analyzer node, compares against
expectations, and writes a Markdown summary to ./results/latest.md
(also printed to stdout). Exits non-zero if any case fails.

Usage (from backend/):

    ANTHROPIC_API_KEY=... uv run python -m eval.run_eval
"""

from __future__ import annotations

import asyncio
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.graph.nodes.analyzer import make_analyzer_node
from app.providers.factory import get_llm_provider_and_model

from .cases import EvalCase, load_cases, load_example_profile


RESULTS_DIR = Path(__file__).resolve().parent / "results"


def evaluate(case: EvalCase, actual: dict[str, Any]) -> list[str]:
    """Return list of failure reasons; empty means PASS."""
    issues: list[str] = []
    exp = case.expected
    score = actual.get("analyzer_score")
    stage = actual.get("stage_alignment")
    matched_ids = actual.get("matched_experience_ids") or []
    matched_skills = actual.get("matched_skills") or []

    if "match_score_min" in exp and (score is None or score < exp["match_score_min"]):
        issues.append(f"score {score} < min {exp['match_score_min']}")
    if "match_score_max" in exp and (score is None or score > exp["match_score_max"]):
        issues.append(f"score {score} > max {exp['match_score_max']}")
    if "stage_alignment" in exp and stage != exp["stage_alignment"]:
        issues.append(f"stage {stage!r} != {exp['stage_alignment']!r}")
    if "must_include_experience_id" in exp:
        eid = exp["must_include_experience_id"]
        if eid not in matched_ids:
            issues.append(f"missing experience {eid!r}")
    if "must_match_skill_substring" in exp:
        sub = exp["must_match_skill_substring"].lower()
        if sub not in " ".join(matched_skills).lower():
            issues.append(f"no matched_skill contains {sub!r}")
    return issues


async def main() -> int:
    cases = load_cases()
    if not cases:
        print("No golden cases found.", file=sys.stderr)
        return 1

    profile = load_example_profile()
    provider, model = get_llm_provider_and_model("analyzer")
    analyzer = make_analyzer_node(
        llm_provider=provider, llm_model=model, threshold=0.0
    )

    rows: list[dict[str, Any]] = []
    total_cost = 0.0
    for case in cases:
        try:
            actual = await analyzer(
                {"jd_text": case.jd_text, "profile": profile}
            )
            issues = evaluate(case, actual)
            total_cost += actual.get("total_cost_usd", 0.0)
            rows.append(
                {
                    "case": case,
                    "actual": actual,
                    "issues": issues,
                    "status": "PASS" if not issues else "FAIL",
                }
            )
        except Exception as e:
            rows.append(
                {
                    "case": case,
                    "actual": None,
                    "issues": [f"runtime error: {e}"],
                    "status": "ERROR",
                }
            )

    passed = sum(1 for r in rows if r["status"] == "PASS")
    total = len(rows)

    lines = [
        f"# Analyzer Eval — {datetime.now(timezone.utc).isoformat(timespec='seconds')}",
        "",
        f"Model: `{model}`  ",
        f"Cases: **{total}**  ·  Passed: **{passed} / {total}**  ·  ",
        f"Total cost: **${total_cost:.4f}**",
        "",
        "| ID | Category | Score | Stage | Status | Issues |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    for r in rows:
        c: EvalCase = r["case"]
        a = r["actual"] or {}
        score = a.get("analyzer_score")
        score_s = f"{score:.2f}" if isinstance(score, (int, float)) else "-"
        stage = a.get("stage_alignment") or "-"
        issues_s = "; ".join(r["issues"]) or "-"
        lines.append(
            f"| `{c.id}` | {c.category} | {score_s} | {stage} | "
            f"**{r['status']}** | {issues_s} |"
        )
    report = "\n".join(lines) + "\n"

    RESULTS_DIR.mkdir(exist_ok=True)
    out_path = RESULTS_DIR / "latest.md"
    out_path.write_text(report, encoding="utf-8")

    print(report)
    print(f"Wrote {out_path}")

    return 0 if passed == total else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))