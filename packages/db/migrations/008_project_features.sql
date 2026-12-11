CREATE TABLE project_roles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    name text NOT NULL,
    permissions text[] NOT NULL,
    UNIQUE (project_id, id)
);
CREATE UNIQUE INDEX project_roles_name ON project_roles (project_id, lower(name));
ALTER TABLE project_members ADD COLUMN custom_role_id uuid;
ALTER TABLE project_members ADD FOREIGN KEY (project_id, custom_role_id)
    REFERENCES project_roles (project_id, id);
ALTER TABLE project_members ADD CHECK (custom_role_id IS NULL OR role = 'viewer');

CREATE TABLE sprints (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    name text NOT NULL,
    goal text NOT NULL,
    start_date date NOT NULL,
    end_date date NOT NULL CHECK (end_date >= start_date),
    state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'active', 'completed', 'cancelled')),
    started_at timestamptz,
    closed_at timestamptz,
    close_reason text,
    UNIQUE (project_id, id)
);
CREATE UNIQUE INDEX sprints_one_active ON sprints (project_id) WHERE state = 'active';
CREATE TABLE sprint_history (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sprint_id uuid NOT NULL REFERENCES sprints (id) ON DELETE CASCADE,
    actor_id uuid NOT NULL REFERENCES users (id),
    event text NOT NULL,
    issues jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sprint_history_by_sprint ON sprint_history (sprint_id, id DESC);

ALTER TABLE issues ADD COLUMN parent_id uuid;
ALTER TABLE issues ADD COLUMN sprint_id uuid;
ALTER TABLE issues ADD UNIQUE (project_id, id);
ALTER TABLE issues ADD FOREIGN KEY (project_id, parent_id) REFERENCES issues (project_id, id);
ALTER TABLE issues ADD FOREIGN KEY (project_id, sprint_id) REFERENCES sprints (project_id, id);
CREATE INDEX issues_project_parent ON issues (project_id, parent_id);
CREATE INDEX issues_project_sprint ON issues (project_id, sprint_id, number);

CREATE TABLE issue_checklists (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    issue_id uuid NOT NULL REFERENCES issues (id) ON DELETE CASCADE,
    name text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX issue_checklists_issue ON issue_checklists (issue_id);
CREATE TABLE checklist_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    checklist_id uuid NOT NULL REFERENCES issue_checklists (id) ON DELETE CASCADE,
    title text NOT NULL,
    done boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX checklist_items_checklist ON checklist_items (checklist_id);

CREATE TABLE issue_attachments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    issue_id uuid NOT NULL REFERENCES issues (id) ON DELETE CASCADE,
    uploader_id uuid NOT NULL REFERENCES users (id),
    name text NOT NULL,
    size integer NOT NULL CHECK (size BETWEEN 1 AND 1048576),
    content bytea NOT NULL CHECK (octet_length(content) = size),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX issue_attachments_issue ON issue_attachments (issue_id);

CREATE TABLE automation_rules (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    owner_id uuid NOT NULL REFERENCES users (id),
    name text NOT NULL,
    enabled boolean NOT NULL DEFAULT true,
    definition jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX automation_rules_project ON automation_rules (project_id);
CREATE TABLE automation_runs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    rule_id uuid REFERENCES automation_rules (id) ON DELETE SET NULL,
    project_id uuid NOT NULL REFERENCES projects (id),
    issue_id uuid NOT NULL REFERENCES issues (id),
    rule_name text NOT NULL,
    trigger text NOT NULL,
    outcome text NOT NULL CHECK (outcome IN ('applied', 'skipped')),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX automation_runs_project ON automation_runs (project_id, id DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON project_roles, issue_checklists, checklist_items, issue_attachments, automation_rules TO cw_app;
GRANT SELECT, INSERT, UPDATE ON sprints TO cw_app;
GRANT SELECT, INSERT ON sprint_history, automation_runs TO cw_app;
