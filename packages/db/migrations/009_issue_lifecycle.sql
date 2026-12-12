ALTER TABLE issues ADD COLUMN archived_at timestamptz;
CREATE INDEX issues_project_archive ON issues (project_id, (archived_at IS NOT NULL), number);
CREATE INDEX issues_project_due ON issues (project_id, due_date)
    WHERE archived_at IS NULL AND due_date IS NOT NULL;
GRANT SELECT ON domain_events TO cw_app;
