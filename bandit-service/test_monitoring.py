from unittest.mock import Mock

import monitoring


def test_exception_scrubber():
    event = monitoring.sanitize({
        "user": {"email": "secret"}, "request": {"body": "secret"},
        "tags": {"session": "secret"}, "breadcrumbs": ["secret"], "extra": {"prompt": "secret"},
        "exception": {"values": [{"type": "secret", "value": "secret", "stacktrace": {"frames": [{
            "filename": "/secret/main.py", "lineno": 15, "vars": {"key": "secret"}, "context_line": "secret",
        }]}}]},
    }, {})
    assert "secret" not in str(event)
    assert event["exception"]["values"][0]["stacktrace"]["frames"][0]["filename"] == "main.py"
    assert monitoring.sanitize({"message": "secret"}, {}) is None


def test_no_dsn_and_sdk_error(monkeypatch, caplog):
    monkeypatch.delenv("SENTRY_DSN", raising=False)
    monkeypatch.delenv("SENTRY_OPTIMIZER_DSN", raising=False)
    monkeypatch.setattr(monitoring, "_sdk", None)
    monitoring.start()
    assert monitoring._sdk is None
    sdk = Mock()
    sdk.capture_exception.side_effect = RuntimeError("secret")
    monkeypatch.setattr(monitoring, "_sdk", sdk)
    monitoring.capture(ValueError("secret"))
    sdk.capture_exception.assert_called_once()
    assert "secret" not in caplog.text
