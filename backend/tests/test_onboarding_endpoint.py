from __future__ import annotations

import json

from fastapi.testclient import TestClient

from app.main import app

from .helpers import FakeLLMProvider


def _valid_profile() -> dict:
    return {
        "version": "1.0",
        "meta": {"career_stage": "intern"},
        "basic": {"name": "Test User", "email": "test@example.com"},
        "experiences": [],
        "skills": {},
    }


def test_health_endpoint_returns_ok():
    client = TestClient(app)
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


def test_onboard_returns_200_with_profile(monkeypatch):
    fake = FakeLLMProvider(response_text=json.dumps(_valid_profile()))
    monkeypatch.setattr(
        "app.main.get_llm_provider_and_model",
        lambda task: (fake, "fake-model"),
    )

    client = TestClient(app)
    resp = client.post("/api/onboard", json={"resume_text": "Wan Luo, Seattle, ..."})

    assert resp.status_code == 200
    body = resp.json()
    assert body["profile"]["version"] == "1.0"
    assert body["warnings"] == []
    assert body["tokens_in"] == 100
    assert body["model"] == "fake-model"


def test_onboard_empty_resume_returns_422():
    client = TestClient(app)
    resp = client.post("/api/onboard", json={"resume_text": "   \n  "})
    assert resp.status_code == 422


def test_onboard_invalid_llm_output_returns_502(monkeypatch):
    fake = FakeLLMProvider(response_text="Sorry I cannot help.")
    monkeypatch.setattr(
        "app.main.get_llm_provider_and_model",
        lambda task: (fake, "fake-model"),
    )

    client = TestClient(app)
    resp = client.post("/api/onboard", json={"resume_text": "anything"})

    assert resp.status_code == 502
    assert "LLM output unusable" in resp.json()["detail"]


def test_onboard_surfaces_warnings(monkeypatch):
    p = _valid_profile()
    p["_warnings"] = ["career_stage inferred from education"]
    fake = FakeLLMProvider(response_text=json.dumps(p))
    monkeypatch.setattr(
        "app.main.get_llm_provider_and_model",
        lambda task: (fake, "fake-model"),
    )

    client = TestClient(app)
    resp = client.post("/api/onboard", json={"resume_text": "..."})

    assert resp.status_code == 200
    assert "career_stage inferred from education" in resp.json()["warnings"]