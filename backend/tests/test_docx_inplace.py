from __future__ import annotations

import base64
import io

from docx import Document
from docx.shared import Pt
from fastapi.testclient import TestClient

from app.main import app
from app.output.docx_inplace import render_tailored_docx


def _build_docx() -> bytes:
    doc = Document()
    doc.add_heading("Jane Doe", level=0)
    p = doc.add_paragraph(style="List Bullet")
    run = p.add_run("Built a RAG assistant over 50K documents using pgvector.")
    run.bold = True
    run.font.size = Pt(11)
    doc.add_paragraph("Won Best AI Tooling at TreeHacks.", style="List Bullet")
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def _texts(docx_bytes: bytes) -> list[str]:
    return [p.text for p in Document(io.BytesIO(docx_bytes)).paragraphs]


def test_replaces_matching_paragraph_and_preserves_formatting():
    original = _build_docx()
    result = render_tailored_docx(
        original,
        [
            {
                "original_text": "Built a RAG assistant over 50K documents using pgvector.",
                "tailored_text": "Built a production RAG assistant over 50K documents using pgvector (Anthropic API).",
            }
        ],
    )
    assert result.replaced == 1
    assert result.unmatched == []

    doc = Document(io.BytesIO(result.docx_bytes))
    bullet = next(p for p in doc.paragraphs if "RAG assistant" in p.text)
    assert "Anthropic API" in bullet.text
    # Paragraph style and the first run's formatting survive the swap.
    assert bullet.style.name == "List Bullet"
    assert bullet.runs[0].bold is True
    assert bullet.runs[0].font.size == Pt(11)
    # The untouched bullet is unchanged.
    assert any("Won Best AI Tooling at TreeHacks." == t for t in _texts(result.docx_bytes))


def test_noop_when_tailored_equals_original():
    original = _build_docx()
    text = "Won Best AI Tooling at TreeHacks."
    result = render_tailored_docx(
        original, [{"original_text": text, "tailored_text": text}]
    )
    assert result.replaced == 0


def test_whitespace_differences_still_match():
    original = _build_docx()
    result = render_tailored_docx(
        original,
        [
            {
                "original_text": "Won  Best AI Tooling   at TreeHacks. ",
                "tailored_text": "Won the Best AI Tooling award at TreeHacks.",
            }
        ],
    )
    assert result.replaced == 1


def test_unmatched_original_is_reported_not_applied():
    original = _build_docx()
    result = render_tailored_docx(
        original,
        [{"original_text": "A bullet that is not in the doc.", "tailored_text": "x"}],
    )
    assert result.replaced == 0
    assert result.unmatched == ["A bullet that is not in the doc."]


def test_render_docx_endpoint_returns_modified_file():
    original = _build_docx()
    client = TestClient(app)
    resp = client.post(
        "/api/render-docx",
        json={
            "docx_base64": base64.b64encode(original).decode(),
            "replacements": [
                {
                    "original_text": "Won Best AI Tooling at TreeHacks.",
                    "tailored_text": "Won the Best AI Tooling award at TreeHacks (1 of 400+ teams).",
                }
            ],
        },
    )
    assert resp.status_code == 200
    assert resp.headers["X-Replaced-Count"] == "1"
    assert "400+ teams" in " ".join(_texts(resp.content))


def test_render_skips_malformed_entries_without_error():
    original = _build_docx()
    result = render_tailored_docx(
        original,
        [
            {"original_text": "Won Best AI Tooling at TreeHacks.", "tailored_text": None},
            {"original_text": None, "tailored_text": "x"},
            {"tailored_text": "missing original"},
        ],
    )
    assert result.replaced == 0  # all skipped, no exception


def test_render_docx_endpoint_accepts_null_fields(monkeypatch):
    original = _build_docx()
    client = TestClient(app)
    resp = client.post(
        "/api/render-docx",
        json={
            "docx_base64": base64.b64encode(original).decode(),
            "replacements": [
                {
                    "original_text": "Won Best AI Tooling at TreeHacks.",
                    "tailored_text": None,
                }
            ],
        },
    )
    # null tailored_text must not 422 — it's skipped, file returned unchanged.
    assert resp.status_code == 200
    assert resp.headers["X-Replaced-Count"] == "0"


def test_render_docx_endpoint_rejects_non_docx():
    client = TestClient(app)
    resp = client.post(
        "/api/render-docx",
        json={
            "docx_base64": base64.b64encode(b"not a docx").decode(),
            "replacements": [],
        },
    )
    assert resp.status_code == 422

def _build_header_docx() -> bytes:
    """Two employers sharing a title, each on a "<title><tab><org><tab><dates>" line."""
    doc = Document()
    for org in ("Acme", "Globex"):
        p = doc.add_paragraph()
        p.add_run("QA Engineer, Cloud Core\t").bold = True
        p.add_run(org).bold = True
        p.add_run("\tApr 2018 - Jan 2023").italic = True
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def test_title_replacement_edits_only_the_approved_employer_line():
    result = render_tailored_docx(
        _build_header_docx(),
        [],
        [
            {
                "original_title": "QA Engineer, Cloud Core",
                "tailored_title": "Software QA Engineer, Cloud Core",
                "org": "Acme",
            }
        ],
    )
    assert result.replaced == 1
    assert result.unmatched == []
    acme, globex = Document(io.BytesIO(result.docx_bytes)).paragraphs
    assert acme.text == "Software QA Engineer, Cloud Core\tAcme\tApr 2018 - Jan 2023"
    # Formatting of the edited run and the tab layout survive the swap.
    assert acme.runs[0].bold is True
    assert acme.runs[2].italic is True
    assert globex.text.startswith("QA Engineer, Cloud Core\tGlobex")


def test_unmatched_title_is_reported():
    result = render_tailored_docx(
        _build_header_docx(),
        [],
        [{"original_title": "Data Scientist", "tailored_title": "ML Engineer"}],
    )
    assert result.replaced == 0
    assert result.unmatched == ["Data Scientist"]
