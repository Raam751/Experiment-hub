-- Workspace 1 preserves the original team's IDs, experiments and integrations.
CREATE TABLE workspaces (
    id SERIAL PRIMARY KEY,
    expires_at TIMESTAMPTZ,
    key_digest CHAR(64) UNIQUE,
    key_suffix VARCHAR(6),
    legacy_runtime BOOLEAN NOT NULL DEFAULT FALSE,
    CHECK (expires_at IS NULL OR (key_digest IS NULL AND NOT legacy_runtime))
);
INSERT INTO workspaces (legacy_runtime) VALUES (true);
CREATE INDEX workspaces_expiration ON workspaces(expires_at) WHERE expires_at IS NOT NULL;

ALTER TABLE users ADD COLUMN workspace_id INTEGER NOT NULL DEFAULT 1 REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE users ALTER COLUMN workspace_id DROP DEFAULT;
ALTER TABLE users ADD UNIQUE (workspace_id, id);

ALTER TABLE experiments ADD COLUMN workspace_id INTEGER NOT NULL DEFAULT 1 REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE experiments ALTER COLUMN workspace_id DROP DEFAULT;
ALTER TABLE experiments DROP CONSTRAINT experiments_name_key;
ALTER TABLE experiments ADD UNIQUE (workspace_id, name);
ALTER TABLE experiments ADD FOREIGN KEY (workspace_id, created_by) REFERENCES users(workspace_id, id);
CREATE INDEX workspace_experiments ON experiments(workspace_id, created_at DESC);
