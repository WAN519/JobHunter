from __future__ import annotations

from docx import Document

from app.output.skills_filter import filter_skill_lines


def _doc():
    doc = Document()
    doc.add_heading("SKILLS", level=2)
    for label, items in [
        ("Data & AI", "Machine Learning, PyTorch, Survival Analysis (Cox PH), Computer Vision (YOLOv8)."),
        ("Programming", "Python, SQL, TTCN-3."),
        ("Tools", "Wireshark, 5G Protocols."),
        ("Certifications", "Stanford Algorithms Specialization (Coursera)"),
    ]:
        p = doc.add_paragraph()
        p.add_run(f"{label}:").bold = True
        p.add_run(f" {items}")
    doc.add_heading("AWARDS", level=2)
    doc.add_paragraph("Tools: not a skills line, outside the section.")
    return doc


def _texts(doc):
    return [p.text for p in doc.paragraphs]


def test_keeps_only_relevant_items_and_label_formatting():
    doc = _doc()
    changed = filter_skill_lines(doc, ["Python", "PyTorch", "YOLOv8", "SQL"])
    texts = _texts(doc)
    assert "Data & AI: PyTorch, Computer Vision (YOLOv8)." in texts
    assert "Programming: Python, SQL." in texts
    line = next(p for p in doc.paragraphs if p.text.startswith("Programming"))
    assert line.runs[0].bold is True and not line.runs[1].bold
    assert changed == 3  # Data & AI, Programming trimmed; Tools removed


def test_removes_lines_with_nothing_relevant_but_keeps_certifications():
    doc = _doc()
    filter_skill_lines(doc, ["Python"])
    texts = _texts(doc)
    assert not any(t.startswith("Tools: Wireshark") for t in texts)
    assert any(t.startswith("Certifications:") for t in texts)
    # Paragraphs after the next heading are never touched.
    assert "Tools: not a skills line, outside the section." in texts


def test_label_run_that_includes_the_trailing_space_stays_label_only():
    doc = _doc()
    p = doc.paragraphs[2]  # "Programming:" line
    p.runs[0].text, p.runs[1].text = "Programming: ", "Python, SQL, TTCN-3."
    filter_skill_lines(doc, ["Python"])
    assert p.text == "Programming: Python."
    assert p.runs[0].text == "Programming: " and p.runs[0].bold is True
    assert not p.runs[1].bold


def test_whole_word_matching_only():
    doc = _doc()
    filter_skill_lines(doc, ["R", "Python"])  # "R" must not keep anything by substring
    assert "Programming: Python." in _texts(doc)


def test_empty_keep_list_is_a_no_op():
    doc = _doc()
    before = _texts(doc)
    assert filter_skill_lines(doc, []) == 0
    assert _texts(doc) == before
