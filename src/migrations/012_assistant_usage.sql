-- One counter per workspace. Never persist prompts, responses or credentials.
CREATE TABLE assistant_usage (
    workspace_id INTEGER PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
    usage_day DATE NOT NULL,
    requests INTEGER NOT NULL
);
