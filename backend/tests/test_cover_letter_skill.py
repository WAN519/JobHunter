from __future__ import annotations

from app.skills._loader import load_skill


def test_load_cover_letter_skill_returns_full_metadata():
    skill = load_skill("cover_letter")
    assert skill.name == "cover_letter"
    assert "cover letter" in skill.description.lower()
    assert skill.metadata["version"] == "2026-05-29-v1"
    assert skill.metadata["output_format"] == "json"
    assert skill.metadata["cache"] == "ephemeral"


def test_cover_letter_skill_body_contains_key_sections():
    body = load_skill("cover_letter").body
    assert "Structure" in body
    assert "Anti-hallucination" in body
    assert "Banned phrasing" in body
    assert "opener" in body
    assert "body_paragraphs" in body
    assert "closer" in body
    # Verify the banned phrases are explicitly listed
    assert "passionate about" in body
    assert "self-starter" in body or "quick learner" in body