CREATE TABLE saved_views (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id uuid NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    owner_id uuid NOT NULL REFERENCES users (id),
    name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
    visibility text NOT NULL CHECK (visibility IN ('personal', 'project')),
    settings jsonb NOT NULL CHECK (jsonb_typeof(settings) = 'object')
);

CREATE INDEX saved_views_project ON saved_views (project_id, owner_id);
CREATE UNIQUE INDEX saved_views_personal_name ON saved_views (project_id, owner_id, lower(name))
    WHERE visibility = 'personal';
CREATE UNIQUE INDEX saved_views_project_name ON saved_views (project_id, lower(name))
    WHERE visibility = 'project';

CREATE TABLE saved_view_pins (
    view_id uuid NOT NULL REFERENCES saved_views (id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    PRIMARY KEY (view_id, user_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON saved_views TO cw_app;
GRANT SELECT, INSERT, DELETE ON saved_view_pins TO cw_app;
