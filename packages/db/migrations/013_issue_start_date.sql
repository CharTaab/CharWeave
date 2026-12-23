ALTER TABLE issues ADD COLUMN start_date date;
ALTER TABLE issues ADD CONSTRAINT issues_date_order CHECK (
    start_date IS NULL OR due_date IS NULL OR start_date <= due_date
);
