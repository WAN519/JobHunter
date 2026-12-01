from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app


class _FakePipeline:
    def __init__(self, final_state: dict) -> None:
        self._final = final_state
        self.calls: list[dict] = []

    async def ainvoke(self, state: dict) -> dict:
        self.calls.append(state)
        return self._final


def test_evaluate_returns_200_with_passed_result(monkeypatch):
    fake_pipeline = _FakePipeline(
        final_state={
            "status": "passed",
            "prefilter_score": 0.91,
            "analyzer_score": 0.86,
            "matched_experience_ids": ["exp_x"],
            "matched_skills": ["langgraph"],
            "key_gaps": [],
            "stage_alignment": "match",
            "tailored_bullets": [
                {
                    "experience_id": "exp_x",
                    "bullet_id": "b_1",
                    "original_text": "Built X.",
                    "tailored_text": "Shipped X with LangGraph.",
                    "justification": "JD highlights X.",
                }
            ],
            "tailor_summary": "summary",
            "cover_letter": {
                "company_name": "Anthropic",
                "role_title": "AI Engineer",
                "opener": "...",
                "body_paragraphs": ["p1", "p2"],
                "closer": "...",
            },
            "total_cost_usd": 0.03,
        }
    )
    monkeypatch.setattr("app.main.build_default_pipeline", lambda **kw: fake_pipeline)

    client = TestClient(app)
    resp = client.post(
        "/api/evaluate",
        json={"jd_text": "JD here", "profile": {"version": "1.0"}},
    )

    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "passed"
    assert body["analyzer_score"] == 0.86
    assert body["cover_letter"]["company_name"] == "Anthropic"
    assert len(body["tailored_bullets"]) == 1
    # State got forwarded to the pipeline
    assert len(fake_pipeline.calls) == 1
    assert fake_pipeline.calls[0]["jd_text"] == "JD here"


def test_evaluate_returns_rejected_status(monkeypatch):
    fake_pipeline = _FakePipeline(
        final_state={
            "status": "rejected_prefilter",
            "prefilter_score": 0.12,
            "total_cost_usd": 0.0001,
        }
    )
    monkeypatch.setattr("app.main.build_default_pipeline", lambda **kw: fake_pipeline)

    client = TestClient(app)
    resp = client.post(
        "/api/evaluate",
        json={"jd_text": "totally unrelated", "profile": {"version": "1.0"}},
    )

    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "rejected_prefilter"
    assert body["tailored_bullets"] is None
    assert body["cover_letter"] is None


def test_evaluate_force_bypasses_gates(monkeypatch):
    captured: dict = {}

    fake_pipeline = _FakePipeline(
        final_state={
            "status": "passed",
            "analyzer_score": 0.42,
            "tailored_bullets": [
                {
                    "experience_id": "exp_x",
                    "bullet_id": "b_1",
                    "original_text": "Built X.",
                    "tailored_text": "Built X.",
                    "justification": "forced",
                }
            ],
            "total_cost_usd": 0.02,
        }
    )

    def fake_build(checkpointer=None, **kwargs):
        captured.update(kwargs)
        return fake_pipeline

    monkeypatch.setattr("app.main.build_default_pipeline", fake_build)

    client = TestClient(app)
    resp = client.post(
        "/api/evaluate",
        json={"jd_text": "JD here", "profile": {"version": "1.0"}, "force": True},
    )

    assert resp.status_code == 200
    # force => both gates dropped to 0.0 so tailor/cover run regardless of score
    assert captured == {"prefilter_threshold": 0.0, "analyzer_threshold": 0.0, "analyze_only": False}
    assert len(resp.json()["tailored_bullets"]) == 1


def test_evaluate_analyze_only_passes_flag(monkeypatch):
    captured: dict = {}
    fake_pipeline = _FakePipeline(
        final_state={"status": "passed", "analyzer_score": 0.8, "total_cost_usd": 0.001}
    )

    def fake_build(checkpointer=None, **kwargs):
        captured.update(kwargs)
        return fake_pipeline

    monkeypatch.setattr("app.main.build_default_pipeline", fake_build)

    client = TestClient(app)
    resp = client.post(
        "/api/evaluate",
        json={
            "jd_text": "JD here",
            "profile": {"version": "1.0"},
            "analyze_only": True,
        },
    )
    assert resp.status_code == 200
    assert captured == {"analyze_only": True}


def test_evaluate_empty_jd_returns_422():
    client = TestClient(app)
    resp = client.post(
        "/api/evaluate",
        json={"jd_text": "  ", "profile": {"version": "1.0"}},
    )
    assert resp.status_code == 422
    assert "jd_text" in resp.json()["detail"]


def test_evaluate_empty_profile_returns_422():
    client = TestClient(app)
    resp = client.post(
        "/api/evaluate",
        json={"jd_text": "JD", "profile": {}},
    )
    assert resp.status_code == 422
    assert "profile" in resp.json()["detail"]


def test_cors_allows_chrome_extension_origin():
    client = TestClient(app)
    resp = client.options(
        "/api/evaluate",
        headers={
            "Origin": "chrome-extension://abc123",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Content-Type",
        },
    )
    # CORS middleware should respond with 200 and the allow-origin header.
    assert resp.status_code == 200
    assert resp.headers.get("access-control-allow-origin") == "*"

def test_evaluate_forwards_title_edit_opt_in_and_returns_edits(monkeypatch):
    edit = {
        "experience_id": "exp_x",
        "original_title": "QA Engineer",
        "tailored_title": "Software QA Engineer",
        "justification": "JD wording.",
    }
    fake_pipeline = _FakePipeline(
        final_state={"status": "passed", "title_edits": [edit], "total_cost_usd": 0.0}
    )
    monkeypatch.setattr(
        "app.main.build_default_pipeline", lambda checkpointer=None, **kw: fake_pipeline
    )

    client = TestClient(app)
    resp = client.post(
        "/api/evaluate",
        json={
            "jd_text": "JD here",
            "profile": {"version": "1.0"},
            "allow_title_edits": True,
        },
    )
    assert resp.status_code == 200
    assert fake_pipeline.calls[0]["allow_title_edits"] is True
    assert resp.json()["title_edits"] == [edit]
