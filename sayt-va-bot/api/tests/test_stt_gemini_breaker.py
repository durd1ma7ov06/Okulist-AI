"""Gemini ishlamasa, harf tanish har safar 2,6 s kutmasligi: ketma-ket xatolardan keyin vaqtincha o'chadi."""

import logging
from types import SimpleNamespace

import httpx

from app.services import stt

SETTINGS = SimpleNamespace(ai_api_key="SECRET-KEY-123", environment="production", ai_model="gemini-2.5-flash")


def _reset():
    stt._gemini_state.update({"fails": 0, "skip_until": 0.0})


def test_repeated_failures_disable_gemini_temporarily(monkeypatch, caplog):
    _reset()
    calls = {"n": 0}

    def fake_post(*args, **kwargs):
        calls["n"] += 1
        raise httpx.ReadTimeout("timed out")

    monkeypatch.setattr(stt.httpx, "post", fake_post)
    with caplog.at_level(logging.WARNING, logger="okulist.stt"):
        for _ in range(stt.GEMINI_MAX_FAILS):
            assert stt._gemini_classify_letter(b"wav", "letters", SETTINGS) == (None, "")
    assert calls["n"] == stt.GEMINI_MAX_FAILS
    assert not stt.gemini_available()
    assert "ReadTimeout" in caplog.text
    assert "SECRET-KEY-123" not in caplog.text  # kalit logga tushmaydi
    _reset()


def test_http_error_is_logged_without_key(monkeypatch, caplog):
    _reset()
    monkeypatch.setattr(
        stt.httpx, "post",
        lambda *a, **k: SimpleNamespace(status_code=400, text='{"error": "API key not valid"}'),
    )
    with caplog.at_level(logging.WARNING, logger="okulist.stt"):
        assert stt._gemini_classify_letter(b"wav", "sivtsev", SETTINGS) == (None, "")
    assert "HTTP 400" in caplog.text and "SECRET-KEY-123" not in caplog.text
    assert stt.gemini_available()  # bitta xato hali o'chirmaydi
    _reset()


def test_success_resets_failure_counter(monkeypatch):
    _reset()
    stt._gemini_state["fails"] = stt.GEMINI_MAX_FAILS - 1
    ok = SimpleNamespace(
        status_code=200,
        text="",
        json=lambda: {"candidates": [{"content": {"parts": [{"text": "К"}]}}]},
    )
    monkeypatch.setattr(stt.httpx, "post", lambda *a, **k: ok)
    assert stt._gemini_classify_letter(b"wav", "sivtsev", SETTINGS)[0] == "К"
    assert stt._gemini_state["fails"] == 0
    _reset()
