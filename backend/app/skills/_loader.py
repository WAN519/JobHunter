from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml


SKILLS_ROOT = Path(__file__).parent


@dataclass(frozen=True)
class Skill:
    name: str
    description: str
    metadata: dict[str, Any]
    body: str


@lru_cache(maxsize=None)
def load_skill(name: str) -> Skill:
    """Load skills/<name>/SKILL.md → frontmatter + body.

    SKILL.md format (OpenClaw convention):

        ---
        name: <skill-name>
        description: "<short trigger phrase>"
        metadata:
          version: ...
          owner: ...
        ---

        # Skill body (markdown)
        ...
    """
    path = SKILLS_ROOT / name / "SKILL.md"
    text = path.read_text(encoding="utf-8")

    if not text.startswith("---\n"):
        raise ValueError(f"Skill {name!r} missing YAML frontmatter at {path}")

    parts = text.split("---\n", 2)
    if len(parts) < 3:
        raise ValueError(f"Skill {name!r} has malformed frontmatter at {path}")

    frontmatter = yaml.safe_load(parts[1]) or {}
    body = parts[2].strip()

    if "name" not in frontmatter:
        raise ValueError(f"Skill {name!r} frontmatter missing required 'name'")
    if "description" not in frontmatter:
        raise ValueError(f"Skill {name!r} frontmatter missing required 'description'")

    return Skill(
        name=frontmatter["name"],
        description=frontmatter["description"],
        metadata=frontmatter.get("metadata", {}) or {},
        body=body,
    )