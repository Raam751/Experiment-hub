"""Report optimizer failures without request data, exception text or local variables."""
import logging
import os

_sdk = None


def sanitize(event, hint):
    errors = event.get("exception", {}).get("values", [])
    if not errors:
        return None
    error = errors[-1]
    frames = error.get("stacktrace", {}).get("frames", [])[-30:]
    safe_type = error.get("type")
    if safe_type not in {"HTTPError", "ConnectionError", "Timeout", "ValueError", "TypeError"}:
        safe_type = "Exception"
    return {
        **{k: event[k] for k in ("event_id", "timestamp", "level", "environment", "release") if k in event},
        "platform": "python",
        "tags": {"service": "experimenthub-optimizer"},
        "exception": {"values": [{
            "type": safe_type, "value": "Optimizer failure",
            "stacktrace": {"frames": [
                {"filename": os.path.basename(f.get("filename") or "unknown"),
                 "lineno": f.get("lineno"), "in_app": f.get("in_app")}
                for f in frames
            ]},
        }]},
    }


def start():
    global _sdk
    dsn = (os.getenv("SENTRY_OPTIMIZER_DSN") or os.getenv("SENTRY_DSN") or "").strip()
    if not dsn:
        return
    try:
        import sentry_sdk
        sentry_sdk.init(
            dsn=dsn, environment=os.getenv("SENTRY_ENVIRONMENT") or os.getenv("NODE_ENV", "production"),
            default_integrations=False, auto_enabling_integrations=False,
            include_local_variables=False, send_default_pii=False, max_request_body_size="never",
            max_breadcrumbs=0, send_client_reports=False, before_send=sanitize,
        )
        _sdk = sentry_sdk
    except Exception:
        logging.warning("Optimizer Sentry unavailable. Check the DSN.")


def capture(error):
    if _sdk:
        try:
            _sdk.capture_exception(error)
        except Exception:
            logging.warning("Optimizer Sentry capture failed")


def flush():
    if _sdk:
        _sdk.flush(timeout=2)
