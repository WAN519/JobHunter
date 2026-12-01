"""Extract plain resume text from an uploaded .docx or .pdf file.

The onboarding LLM only consumes text, so this layer's only job is to turn
file bytes into a string. Legacy .doc (binary OLE) is intentionally not
supported — see README.
"""
from __future__ import annotations

import io
from pathlib import Path


class UnsupportedResumeFormat(ValueError):
    """Raised when a file can't be turned into resume text."""


def _extract_docx(data: bytes) -> str:
    from docx import Document

    doc = Document(io.BytesIO(data))
    parts = [p.text for p in doc.paragraphs]
    for table in doc.tables:
        for row in table.rows:
            for cell in row.cells:
                parts.append(cell.text)
    return "\n".join(p for p in parts if p.strip())


def _extract_pdf(data: bytes) -> str:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    pages = [page.extract_text() or "" for page in reader.pages]
    return "\n".join(pages).strip()


_EXTRACTORS = {".docx": _extract_docx, ".pdf": _extract_pdf}


def extract_resume_text(filename: str, data: bytes) -> str:
    """Dispatch on file extension and return extracted text.

    Raises UnsupportedResumeFormat for .doc, unknown types, or files that
    yield no extractable text (e.g. a scanned-image PDF).
    """
    ext = Path(filename).suffix.lower()
    if ext == ".doc":
        raise UnsupportedResumeFormat(
            "Legacy .doc files are not supported — open it in Word and "
            "save as .docx (or export to PDF), then re-upload."
        )
    extractor = _EXTRACTORS.get(ext)
    if extractor is None:
        raise UnsupportedResumeFormat(
            f"Unsupported file type {ext or '(none)'!r}. Upload a .docx or .pdf."
        )
    text = extractor(data)
    if not text.strip():
        raise UnsupportedResumeFormat(
            f"No text could be extracted from this {ext} file. If it's a "
            "scanned image, paste the text instead."
        )
    return text