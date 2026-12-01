"""In-place .docx editing: swap tailored bullet text into the user's original
resume, preserving all formatting.

The onboarding pipeline keeps only extracted text, so a generated resume can't
reproduce the user's layout. Instead we take their original .docx and replace
just the paragraphs whose text matches a tailored bullet's source — every font,
margin, heading, and bullet glyph is left untouched.
"""
from __future__ import annotations

import io
import re
from collections.abc import Iterator
from dataclasses import dataclass

from docx import Document
from docx.oxml.ns import qn
from docx.shared import Emu, Inches
from docx.text.paragraph import Paragraph

from .page_estimate import FITS_ONE_PAGE, estimate_pages, is_numbered, left_indent_pt
from .awards_compact import drop_repeated_inline_awards, merge_awards_section
from .skills_filter import filter_skill_lines

_WS = re.compile(r"\s+")


def _normalize(text: str) -> str:
    return _WS.sub(" ", text).strip()


def _iter_paragraphs(doc) -> Iterator[Paragraph]:
    """All paragraphs in the document body and inside any tables."""
    yield from doc.paragraphs
    for table in doc.tables:
        for row in table.rows:
            for cell in row.cells:
                yield from cell.paragraphs


def _set_paragraph_text(para: Paragraph, text: str) -> None:
    """Replace a paragraph's text, keeping its first run's character formatting.

    Intra-paragraph formatting (e.g. a single bolded word) is not preserved —
    the whole bullet takes the first run's style. Paragraph-level formatting
    (style, bullet glyph, indentation, spacing) is fully preserved.
    """
    if not para.runs:
        para.add_run(text)
        return
    para.runs[0].text = text
    for run in para.runs[1:]:
        run.text = ""


@dataclass
class RenderResult:
    docx_bytes: bytes
    replaced: int
    unmatched: list[str]
    dropped: int = 0
    estimated_pages: float | None = None


# One-page mode never tightens margins beyond these.
_COMPACT_TOP_BOTTOM = Inches(0.5)
_COMPACT_LEFT_RIGHT = Inches(0.7)


def _compact_margins(doc) -> None:
    """Shrink margins to the compact minimum, moving right-aligned tab stops
    that sat on the old right margin (dates in header rows) to the new one."""
    section = doc.sections[0]
    old_width = Emu(section.page_width - section.left_margin - section.right_margin)
    section.top_margin = min(section.top_margin, _COMPACT_TOP_BOTTOM)
    section.bottom_margin = min(section.bottom_margin, _COMPACT_TOP_BOTTOM)
    section.left_margin = min(section.left_margin, _COMPACT_LEFT_RIGHT)
    section.right_margin = min(section.right_margin, _COMPACT_LEFT_RIGHT)
    new_width = Emu(section.page_width - section.left_margin - section.right_margin)
    old_twips, new_twips = str(old_width.twips), str(new_width.twips)
    for tab in doc.element.body.iter(qn("w:tab")):
        if tab.get(qn("w:val")) == "right" and tab.get(qn("w:pos")) == old_twips:
            tab.set(qn("w:pos"), new_twips)


def _is_continuation(para: Paragraph) -> bool:
    """An indented, un-numbered, untabbed line hanging under a bullet (e.g. an
    "Award: ..." line) belongs to that bullet and goes when it goes."""
    if is_numbered(para):
        return False
    indent = para.paragraph_format.left_indent
    return bool(para.text.strip()) and "\t" not in para.text and bool(indent and indent > 0)


def _is_child_of(para: Paragraph, header: Paragraph) -> bool:
    return is_numbered(para) and left_indent_pt(para) > left_indent_pt(header)


def _group_headers(doc) -> list[Paragraph]:
    """Bullets that head a group of deeper bullets (project / sub-project titles)."""
    paras = doc.paragraphs
    return [
        p for p, nxt in zip(paras, paras[1:])
        if is_numbered(p) and _is_child_of(nxt, p)
    ]


def _prune_orphan_headers(doc, headers: list[Paragraph]) -> None:
    """Remove group headers whose child bullets have all been dropped."""
    for header in headers:
        if header._p.getparent() is None:
            continue
        nxt = header._p.getnext()
        if nxt is None or nxt.tag != qn("w:p") or not _is_child_of(
            Paragraph(nxt, header._parent), header
        ):
            _remove_paragraph(header)


def _remove_paragraph(para: Paragraph) -> None:
    para._p.getparent().remove(para._p)


def _drop_text(doc, text: str) -> bool:
    if not isinstance(text, str) or not text.strip():
        return False
    key = _normalize(text)
    paras = doc.paragraphs
    for i, para in enumerate(paras):
        if _normalize(para.text) == key:
            following = paras[i + 1] if i + 1 < len(paras) else None
            _remove_paragraph(para)
            if following is not None and _is_continuation(following):
                _remove_paragraph(following)
            return True
    return False


def fit_to_one_page(doc, drop_texts: list[str]) -> tuple[int, float]:
    """Make `doc` fit one page: compact margins, fold AWARDS into one line,
    drop inline award lines the AWARDS section repeats, then remove bullets in `drop_texts` order (least relevant first)
    until the estimate fits. A
    project / sub-project title is removed once all its bullets are gone.
    Returns (bullets dropped, final estimated pages). If the list runs out
    first, the result is still > 1 page and the caller should warn.
    """
    if estimate_pages(doc) <= FITS_ONE_PAGE:
        return 0, estimate_pages(doc)
    _compact_margins(doc)
    if estimate_pages(doc) > FITS_ONE_PAGE:
        merge_awards_section(doc)
    if estimate_pages(doc) > FITS_ONE_PAGE:
        drop_repeated_inline_awards(doc)
    headers = _group_headers(doc)
    dropped = 0
    for text in drop_texts:
        if estimate_pages(doc) <= FITS_ONE_PAGE:
            break
        if _drop_text(doc, text):
            dropped += 1
            _prune_orphan_headers(doc, headers)
    return dropped, estimate_pages(doc)


def _replace_title(para: Paragraph, original: str, tailored: str, org: str) -> bool:
    """Swap a job title at the start of a header line, leaving the rest intact.

    Header lines are usually "<title><tab><org><tab><dates>" across several
    runs, so the paragraph is never rewritten wholesale — only the run that
    contains the title is edited (python-docx keeps "\\t" as a real tab). The
    line must start with the title and, when given, mention the org, so the
    same title at two employers is only changed on the approved one. A title
    split across runs is not handled and is reported as unmatched.
    """
    text = _normalize(para.text)
    if not text.startswith(_normalize(original)):
        return False
    if org and _normalize(org) not in text:
        return False
    for run in para.runs:
        if original in run.text:
            run.text = run.text.replace(original, tailored, 1)
            return True
    return False


def render_tailored_docx(
    docx_bytes: bytes,
    replacements: list[dict],
    title_replacements: list[dict] | None = None,
    one_page: bool = False,
    drop_texts: list[str] | None = None,
    relevant_skills: list[str] | None = None,
) -> RenderResult:
    """Apply {original_text -> tailored_text} swaps to the original .docx.

    Only paragraphs whose normalized text equals a replacement's normalized
    `original_text` are changed. No-op replacements (tailored == original),
    malformed entries (non-string / missing fields), and unmatched originals
    are skipped; unmatched originals are reported so the caller can surface a
    warning. The rest of the document is untouched.

    `title_replacements` ({original_title, tailored_title, org?}) are applied
    to job-title header lines via `_replace_title`, one line per entry.

    `relevant_skills` trims the SKILLS section to JD-relevant items before
    any page fitting, so skills give way before projects do.

    `one_page` runs `fit_to_one_page` last, after all text swaps, so the
    estimate sees the final wording. `drop_texts` are original bullet texts,
    least relevant first.
    """
    by_original: dict[str, str] = {}
    for r in replacements:
        original_raw = r.get("original_text")
        tailored = r.get("tailored_text")
        if not isinstance(original_raw, str) or not isinstance(tailored, str):
            continue
        original = _normalize(original_raw)
        if original and _normalize(tailored) != original:
            by_original[original] = tailored

    doc = Document(io.BytesIO(docx_bytes))
    replaced = 0
    matched: set[str] = set()
    for para in _iter_paragraphs(doc):
        key = _normalize(para.text)
        if key in by_original:
            _set_paragraph_text(para, by_original[key])
            matched.add(key)
            replaced += 1

    unmatched_titles: list[str] = []
    for t in title_replacements or []:
        original = t.get("original_title")
        tailored = t.get("tailored_title")
        org = t.get("org") or ""
        if not isinstance(original, str) or not isinstance(tailored, str):
            continue
        if not original.strip() or original == tailored or not isinstance(org, str):
            continue
        if any(_replace_title(p, original, tailored, org) for p in _iter_paragraphs(doc)):
            replaced += 1
        else:
            unmatched_titles.append(original)

    filter_skill_lines(doc, relevant_skills or [])

    dropped, estimated = 0, None
    if one_page:
        dropped, estimated = fit_to_one_page(doc, drop_texts or [])

    out = io.BytesIO()
    doc.save(out)
    unmatched = [orig for orig in by_original if orig not in matched]
    unmatched.extend(unmatched_titles)
    return RenderResult(
        docx_bytes=out.getvalue(),
        replaced=replaced,
        unmatched=unmatched,
        dropped=dropped,
        estimated_pages=estimated,
    )