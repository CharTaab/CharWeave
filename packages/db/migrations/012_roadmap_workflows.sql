ALTER TABLE issues ADD COLUMN restricted boolean NOT NULL DEFAULT false;
ALTER TABLE issues ADD CHECK (parent_id IS NULL OR NOT restricted);

CREATE TABLE issue_readers (
    issue_id uuid NOT NULL,
    project_id uuid NOT NULL,
    user_id uuid NOT NULL,
    PRIMARY KEY (issue_id, user_id),
    FOREIGN KEY (project_id, issue_id) REFERENCES issues (project_id, id) ON DELETE CASCADE,
    FOREIGN KEY (project_id, user_id) REFERENCES project_members (project_id, user_id) ON DELETE CASCADE
);
CREATE INDEX issue_readers_membership ON issue_readers (project_id, user_id);
GRANT SELECT, INSERT, DELETE ON issue_readers TO cw_app;

CREATE TABLE issue_notifications (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    issue_id uuid NOT NULL REFERENCES issues (id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('assignment', 'mention', 'due', 'sprint')),
    event_key text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    read_at timestamptz,
    UNIQUE (user_id, issue_id, kind, event_key)
);
CREATE INDEX issue_notifications_inbox ON issue_notifications (user_id, id DESC);
CREATE TABLE notification_preferences (
    user_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    disabled text[] NOT NULL
);
GRANT SELECT, INSERT, UPDATE ON issue_notifications, notification_preferences TO cw_app;

CREATE TABLE issue_flow_events (
    issue_id uuid NOT NULL REFERENCES issues (id) ON DELETE CASCADE,
    version integer NOT NULL,
    category text NOT NULL,
    sprint_id uuid,
    archived boolean NOT NULL,
    baseline boolean NOT NULL DEFAULT false,
    occurred_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (issue_id, version)
);
CREATE INDEX issue_flow_events_history ON issue_flow_events (issue_id, occurred_at DESC, version DESC);
INSERT INTO issue_flow_events (issue_id, version, category, sprint_id, archived, baseline)
SELECT i.id, i.version, b.category, i.sprint_id, i.archived_at IS NOT NULL, true
FROM issues i JOIN board_columns b ON b.project_id = i.project_id AND b.id = i.status;

CREATE FUNCTION record_issue_flow() RETURNS trigger LANGUAGE plpgsql
SET search_path = cw, pg_catalog AS $$
BEGIN
    IF TG_OP = 'INSERT' OR (NEW.status, NEW.sprint_id, NEW.archived_at)
        IS DISTINCT FROM (OLD.status, OLD.sprint_id, OLD.archived_at) THEN
        INSERT INTO issue_flow_events (issue_id, version, category, sprint_id, archived)
        SELECT NEW.id, NEW.version, b.category, NEW.sprint_id, NEW.archived_at IS NOT NULL
        FROM board_columns b WHERE b.project_id = NEW.project_id AND b.id = NEW.status;
    END IF;
    RETURN NULL;
END;
$$;
CREATE TRIGGER issue_flow AFTER INSERT OR UPDATE OF status, sprint_id, archived_at
ON issues FOR EACH ROW EXECUTE FUNCTION record_issue_flow();
GRANT SELECT, INSERT ON issue_flow_events TO cw_app;

CREATE TABLE csv_issue_imports (
    project_id uuid NOT NULL,
    user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    external_id text NOT NULL,
    request_digest text NOT NULL,
    issue_id uuid NOT NULL,
    PRIMARY KEY (project_id, user_id, external_id),
    FOREIGN KEY (project_id, issue_id) REFERENCES issues (project_id, id) ON DELETE CASCADE
);
GRANT SELECT, INSERT ON csv_issue_imports TO cw_app;
