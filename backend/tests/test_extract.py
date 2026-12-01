from __future__ import annotations

import io
from pathlib import Path

import pytest
from docx import Document

from app.onboarding.extract import UnsupportedResumeFormat, extract_resume_text

_PDF_FIXTURE = Path(__file__).parent / "fixtures" / "sample_resume.pdf"


def _make_docx(*paragraphs: str) -> bytes:
    doc = Document()
    for p in paragraphs:
        doc.add_paragraph(p)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def test_extract_docx_returns_text():
    data = _make_docx("Jane Doe", "Built a RAG pipeline with pgvector.")
    text = extract_resume_text("resume.docx", data)
    assert "Jane Doe" in text
    assert "RAG pipeline" in text


def test_extract_pdf_returns_text():
    text = extract_resume_text("resume.pdf", _PDF_FIXTURE.read_bytes())
    assert "Jane Doe" in text


def test_extract_doc_is_rejected():
    with pytest.raises(UnsupportedResumeFormat, match="Legacy .doc"):
        extract_resume_text("resume.doc", b"anything")


def test_extract_unknown_extension_is_rejected():
    with pytest.raises(UnsupportedResumeFormat, match="Unsupported file type"):
        extract_resume_text("resume.txt", b"anything")


def test_extract_empty_docx_is_rejected():
    with pytest.raises(UnsupportedResumeFormat, match="No text"):
        extract_resume_text("resume.docx", _make_docx("", "   "))

def test_extract_text_endpoint_returns_docx_paragraphs():
    import io

    from docx import Document
    from fastapi.testclient import TestClient

    from app.main import app

    doc = Document()
    for line in ("Dear Hiring Manager,", "Body paragraph.", "Sincerely,"):
        doc.add_paragraph(line)
    buf = io.BytesIO()
    doc.save(buf)
    resp = TestClient(app).post(
        "/api/extract-text",
        files={"file": ("letter.docx", buf.getvalue())},
    )
    assert resp.status_code == 200
    assert resp.json()["text"].splitlines() == [
        "Dear Hiring Manager,",
        "Body paragraph.",
        "Sincerely,",
    ]
