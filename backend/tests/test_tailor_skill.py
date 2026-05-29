from __future__ import annotations

from app.skills._loader import load_skill


def test_load_tailor_skill_returns_full_metadata():
    skill = load_skill("tailor")
    assert skill.name == "tailor"
    assert "rewrite" in skill.description.lower()
    assert skill.metadata["version"] == "2026-05-29-v1"
    assert skill.metadata["output_format"] == "json"
    assert skill.metadata["cache"] == "ephemeral"


def test_tailor_skill_body_contains_key_sections():
    body = load_skill("tailor").body
    assert "Selection rules" in body
    assert "Rewriting rules" in body
    assert "Anti-hallucination" in body
    assert "experience_id" in body
    assert "bullet_id" in body
    assert "original_text" in body
    assert "tailored_text" in body