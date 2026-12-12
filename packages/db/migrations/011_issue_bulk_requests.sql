CREATE TABLE issue_bulk_requests (
    project_id uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    idempotency_key text NOT NULL CHECK (char_length(idempotency_key) BETWEEN 1 AND 100),
    request_digest text NOT NULL,
    results jsonb NOT NULL CHECK (jsonb_typeof(results) = 'array'),
    PRIMARY KEY (project_id, user_id, idempotency_key)
);

GRANT SELECT, INSERT ON issue_bulk_requests TO cw_app;
