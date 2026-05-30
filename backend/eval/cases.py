from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any


_HERE = Path(__file__).resolve().parent
GOLDEN_DIR = _HERE / "golden_jds"
PROFILE_PATH = _HERE.parent.parent / "profile.example.json"


@dataclass(frozen=True)
class EvalCase:
    id: str
    title: str
    category: str
    jd_text: str
    expected: dict[str, Any]


def load_cases() -> list[EvalCase]:
    """Load every JSON case under golden_jds/ in filename order."""
    cases: list[EvalCase] = []
    for path in sorted(GOLDEN_DIR.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        cases.append(EvalCase(**data))
    return cases


def load_example_profile() -> dict[str, Any]:
    """Load profile.example.json with non-schema fields stripped."""
    raw = json.loads(PROFILE_PATH.read_text(encoding="utf-8"))
    return {k: v for k, v in raw.items() if not k.startswith(("$", "_"))}