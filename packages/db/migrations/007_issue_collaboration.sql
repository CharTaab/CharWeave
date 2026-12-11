ALTER TABLE issues ADD COLUMN assignee_id uuid REFERENCES users (id);
CREATE INDEX issues_project_assignee_number ON issues (project_id, assignee_id, number);

CREATE TABLE issue_comments (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    issue_id uuid NOT NULL REFERENCES issues (id) ON DELETE CASCADE,
    author_id uuid NOT NULL REFERENCES users (id),
    request_key uuid NOT NULL,
    body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 4000),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (issue_id, author_id, request_key)
);
CREATE INDEX issue_comments_issue_id ON issue_comments (issue_id, id DESC);
GRANT SELECT, INSERT ON issue_comments TO cw_app;
