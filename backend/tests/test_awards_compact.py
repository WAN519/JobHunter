from __future__ import annotations

from docx import Document
from docx.shared import Inches

from app.output.awards_compact import drop_repeated_inline_awards, merge_awards_section


def _doc(award_lines):
    doc = Document()
    doc.add_paragraph("Authored the first automated test case.", style="List Bullet")
    for label in ("Team Award: TC Recognition Award", "Individual Award: Youth Award"):
        p = doc.add_paragraph(label)
        p.paragraph_format.left_indent = Inches(0.5)
    doc.add_heading("AWARDS", level=2)
    for name, rest in award_lines:
        p = doc.add_paragraph()
        p.add_run(name).bold = True
        p.add_run(rest)
    doc.add_heading("PUBLICATIONS", level=2)
    doc.add_paragraph("Untouched line.")
    return doc


THREE = [
    ("Youth Award", " (Individual), Acme\t"),
    ("Innovation Award", " (Individual), Acme"),
    ("TC Recognition Award", " (Team), Acme"),
]


def _texts(doc):
    return [p.text for p in doc.paragraphs]


def test_merges_section_into_one_line_and_factors_shared_org():
    doc = _doc(THREE)
    assert merge_awards_section(doc) is True
    merged = (
        "Youth Award (Individual) · Innovation Award (Individual) · "
        "TC Recognition Award (Team), Acme"
    )
    assert merged in _texts(doc)
    line = next(p for p in doc.paragraphs if p.text == merged)
    bold = [r.text for r in line.runs if r.bold]
    assert bold == ["Youth Award", "Innovation Award", "TC Recognition Award"]
    assert "Untouched line." in _texts(doc)


def test_single_award_line_is_left_alone():
    doc = _doc(THREE[:1])
    assert merge_awards_section(doc) is False


def test_drops_repeated_inline_award_but_keeps_individual_ones():
    doc = _doc(THREE)
    assert drop_repeated_inline_awards(doc) == 1
    texts = _texts(doc)
    assert "Team Award: TC Recognition Award" not in texts
    assert "Individual Award: Youth Award" in texts
