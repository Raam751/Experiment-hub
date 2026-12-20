-- Store a digest only. The random session ID travels exclusively in a cookie.
CREATE TABLE dashboard_sessions (
    digest CHAR(64) PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX dashboard_sessions_last_seen ON dashboard_sessions(last_seen);
CREATE INDEX dashboard_sessions_user ON dashboard_sessions(user_id);
