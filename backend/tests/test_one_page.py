from __future__ import annotations

import base64
import io

from docx import Document
from docx.enum.text import WD_TAB_ALIGNMENT
from docx.shared import Inches, Pt
from fastapi.testclient import TestClient

from app.main import app
from app.output.docx_inplace import fit_to_one_page, render_tailored_docx
from app.output.page_estimate import FITS_ONE_PAGE, estimate_pages

LONG = "Built and validated an automated evaluation pipeline for production models " * 3


def _resume(n_bullets: int) -> Document:
    """1" margins, a tab-aligned header row, then n long 10pt bullets."""
    doc = Document()
    section = doc.sections[0]
    section.left_margin = section.right_margin = Inches(1)
    section.top_margin = section.bottom_margin = Inches(1)
    header = doc.add_paragraph()
    header.paragraph_format.tab_stops.add_tab_stop(Inches(6.5), WD_TAB_ALIGNMENT.RIGHT)
    header.add_run("QA Engineer\tAcme\tJan 2020 - Jan 2023")
    for i in range(n_bullets):
        p = doc.add_paragraph(style="List Bullet")
        p.add_run(f"B{i:02d} {LONG}").font.size = Pt(10)
    return doc


def _texts(doc) -> list[str]:
    return [p.text for p in doc.paragraphs]


def test_estimate_grows_with_content():
    assert estimate_pages(_resume(3)) < FITS_ONE_PAGE < estimate_pages(_resume(30))


def test_fit_leaves_a_one_page_doc_untouched():
    doc = _resume(3)
    dropped, est = fit_to_one_page(doc, [f"B00 {LONG}"])
    assert dropped == 0 and est <= FITS_ONE_PAGE
    assert doc.sections[0].left_margin == Inches(1)


def test_fit_compacts_margins_then_drops_in_order_until_it_fits():
    doc = _resume(30)
    sequence = [f"B{i:02d} {LONG}" for i in range(29, -1, -1)]
    dropped, est = fit_to_one_page(doc, sequence)

    assert est <= FITS_ONE_PAGE
    assert 0 < dropped < 30
    section = doc.sections[0]
    assert section.top_margin == Inches(0.5) and section.left_margin == Inches(0.7)
    # Right tab moved from the old right margin to the new one.
    tab = doc.paragraphs[0].paragraph_format.tab_stops[0]
    assert tab.position == section.page_width - 2 * Inches(0.7)
    # Dropped from the end of the sequence's order: earliest bullets survive.
    remaining = _texts(doc)
    assert remaining[1].startswith("B00") and not any(t.startswith("B29") for t in remaining)


def test_dropping_a_bullet_takes_its_indented_continuation_line():
    doc = _resume(30)
    # Inserted before B01, i.e. directly under bullet B00.
    cont = doc.paragraphs[2].insert_paragraph_before("Individual Award: Best Tester")
    cont.paragraph_format.left_indent = Inches(0.5)
    fit_to_one_page(doc, [f"B00 {LONG}"] + [
        f"B{i:02d} {LONG}" for i in range(29, 0, -1)
    ])
    assert "Individual Award: Best Tester" not in _texts(doc)


def test_group_title_goes_once_all_its_bullets_are_gone():
    doc = _resume(30)
    # A project title heading two deeper bullets, appended after the long list.
    title = doc.add_paragraph("Side Project", style="List Bullet")
    for name in ("child one", "child two"):
        child = doc.add_paragraph(name, style="List Bullet")
        child.paragraph_format.left_indent = Inches(1)
    title.paragraph_format.left_indent = Inches(0.25)
    fit_to_one_page(doc, ["child one", "child two"] + [
        f"B{i:02d} {LONG}" for i in range(29, -1, -1)
    ])
    remaining = _texts(doc)
    assert "Side Project" not in remaining
    assert remaining[1].startswith("B00")  # unrelated bullets still present


def test_render_docx_endpoint_reports_one_page_result():
    buf = io.BytesIO()
    _resume(30).save(buf)
    client = TestClient(app)
    resp = client.post(
        "/api/render-docx",
        json={
            "docx_base64": base64.b64encode(buf.getvalue()).decode(),
            "replacements": [],
            "one_page": True,
            "drop_texts": [
                f"B{i:02d} {LONG}" for i in range(29, -1, -1)
            ],
        },
    )
    assert resp.status_code == 200
    assert int(resp.headers["X-Dropped-Count"]) > 0
    assert float(resp.headers["X-Estimated-Pages"]) <= FITS_ONE_PAGE
