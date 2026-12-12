import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  hasProjectPermission,
  issueTypes,
  priorities,
  priorityLabels,
  projectPermissions,
  typeLabels,
} from "@charweave/contracts";
import type {
  AutomationRule,
  AutomationRun,
  BoardColumn,
  CustomRole,
  Project,
  Session,
  Sprint,
  SprintHistory,
} from "@charweave/contracts";
import { api } from "./api";
import { AgileReports } from "./agile-reports";
import { AsyncForm, Dialog, ErrorNote, Field, field } from "./ui";

type Props = { project: Project; session: Session; close: () => void };
const labels = Object.entries(projectPermissions);

export function ProjectRoles({
  path,
  session,
}: {
  path: string;
  session: Session;
}) {
  const [editing, setEditing] = useState<CustomRole | "new">();
  const client = useQueryClient();
  const queryKey = [path, session.user.id];
  const roles = useQuery({ queryKey, queryFn: () => api<CustomRole[]>(path) });
  const remove = useMutation({
    mutationFn: (id: string) =>
      api(`${path}/${id}`, { method: "DELETE", csrf: session.csrfToken }),
    onSuccess: () => client.invalidateQueries({ queryKey }),
  });
  const current = editing === "new" ? undefined : editing;
  return (
    <section className="members" aria-label="Custom project roles">
      <div className="feature-heading">
        <h3>Custom roles</h3>
        {!editing && (
          <button
            className="button secondary"
            onClick={() => setEditing("new")}
          >
            New role
          </button>
        )}
      </div>
      <p>
        Custom roles can read the project and gain the actions you select.
        Project administrators manage access and board columns.
      </p>
      <ErrorNote error={roles.error ?? remove.error} />
      {editing && (
        <AsyncForm
          key={current?.id ?? "new"}
          submitLabel="Save role"
          cancel={() => setEditing(undefined)}
          onSubmit={async (form) => {
            await api(current ? `${path}/${current.id}` : path, {
              method: current ? "PATCH" : "POST",
              csrf: session.csrfToken,
              body: {
                name: field(form, "name"),
                permissions: form.getAll("permissions"),
              },
            });
            setEditing(undefined);
            await client.invalidateQueries({ queryKey });
          }}
        >
          <Field label="Role name">
            <input
              name="name"
              required
              maxLength={100}
              defaultValue={current?.name}
            />
          </Field>
          <fieldset className="feature-list">
            <legend>Permissions</legend>
            {labels.map(([permission, label]) => (
              <label key={permission}>
                <input
                  type="checkbox"
                  name="permissions"
                  value={permission}
                  defaultChecked={current?.permissions.some(
                    (item) => item === permission,
                  )}
                />{" "}
                {label}
              </label>
            ))}
          </fieldset>
        </AsyncForm>
      )}
      {roles.isSuccess && (
        <ul className="feature-list">
          {roles.data.map((role) => (
            <li key={role.id}>
              <span>
                <strong>{role.name}</strong>
                <br />
                {role.permissions.length
                  ? role.permissions
                      .map((item) => projectPermissions[item])
                      .join(", ")
                  : "Read project"}
              </span>
              <div className="feature-actions">
                <button
                  className="button secondary"
                  onClick={() => setEditing(role)}
                >
                  Edit
                </button>
                <button
                  className="button text-button"
                  onClick={() => {
                    if (window.confirm(`Delete the “${role.name}” role?`))
                      remove.mutate(role.id);
                  }}
                  disabled={remove.isPending}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function Sprints({
  project,
  session,
  close,
  showIssues,
}: Props & { showIssues: (value: string) => void }) {
  const client = useQueryClient();
  const path = `/projects/${project.id}/sprints`;
  const queryKey = ["sprints", session.user.id, project.id];
  const query = useQuery({ queryKey, queryFn: () => api<Sprint[]>(path) });
  const [editing, setEditing] = useState<"new" | Sprint>();
  const [historyId, setHistoryId] = useState<string>();
  const [cancelling, setCancelling] = useState<string>();
  const [showReport, setShowReport] = useState(false);
  const canManage = hasProjectPermission(project, "sprints");
  const current = editing === "new" ? undefined : editing;
  const history = useQuery({
    queryKey: [...queryKey, historyId, "history"],
    queryFn: () => api<SprintHistory[]>(`${path}/${historyId}/history`),
    enabled: Boolean(historyId),
  });
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey }),
      client.invalidateQueries({
        queryKey: ["issues", session.user.id, project.id],
      }),
      client.invalidateQueries({
        queryKey: ["issue", session.user.id, project.id],
      }),
    ]);
  const transition = (id: string, state: string, reason?: string) =>
    api(`${path}/${id}/transition`, {
      method: "POST",
      csrf: session.csrfToken,
      body: { state, reason },
    });
  const change = useMutation({
    mutationFn: ({ id, state }: { id: string; state: string }) =>
      transition(id, state),
    onSuccess: refresh,
  });
  if (showReport && hasProjectPermission(project, "reports"))
    return (
      <AgileReports
        project={project}
        session={session}
        sprints={query.data ?? []}
        close={() => setShowReport(false)}
      />
    );
  return (
    <Dialog title="Sprints" onClose={close} drawer>
      <div className="feature-actions">
        <button
          className="button secondary"
          onClick={() => showIssues("backlog")}
        >
          View backlog
        </button>
        {hasProjectPermission(project, "reports") && (
          <button
            type="button"
            className="button secondary"
            onClick={() => setShowReport(true)}
          >
            Agile reports
          </button>
        )}
        {canManage && !editing && (
          <button className="button primary" onClick={() => setEditing("new")}>
            New sprint
          </button>
        )}
      </div>
      <ErrorNote error={query.error ?? change.error} />
      {editing && canManage && (
        <AsyncForm
          key={current?.id ?? "new"}
          submitLabel={current ? "Save sprint" : "Create sprint"}
          cancel={() => setEditing(undefined)}
          onSubmit={async (form) => {
            await api(current ? `${path}/${current.id}` : path, {
              method: current ? "PATCH" : "POST",
              csrf: session.csrfToken,
              body: {
                name: field(form, "name"),
                goal: field(form, "goal"),
                startDate: field(form, "startDate"),
                endDate: field(form, "endDate"),
              },
            });
            setEditing(undefined);
            await refresh();
          }}
        >
          <Field label="Sprint name">
            <input
              name="name"
              defaultValue={current?.name}
              required
              maxLength={100}
            />
          </Field>
          <Field label="Sprint goal">
            <textarea
              name="goal"
              defaultValue={current?.goal}
              required
              maxLength={500}
            />
          </Field>
          <div className="form-row">
            <Field label="Start date">
              <input
                name="startDate"
                type="date"
                defaultValue={current?.startDate}
                required
              />
            </Field>
            <Field label="End date">
              <input
                name="endDate"
                type="date"
                defaultValue={current?.endDate}
                required
              />
            </Field>
          </div>
        </AsyncForm>
      )}
      {query.isPending && <p role="status">Loading sprints…</p>}
      {query.isSuccess && query.data.length === 0 && <p>No sprints yet.</p>}
      {query.isSuccess &&
        query.data.map((sprint) => (
          <section className="feature-card" key={sprint.id}>
            <div className="feature-heading">
              <h3>{sprint.name}</h3>
              <span>{sprint.state}</span>
            </div>
            <p>{sprint.goal}</p>
            <p>
              <time dateTime={sprint.startDate}>{sprint.startDate}</time> to{" "}
              <time dateTime={sprint.endDate}>{sprint.endDate}</time>
            </p>
            {sprint.closeReason && <p>{sprint.closeReason}</p>}
            <div className="feature-actions">
              <button
                className="button secondary"
                onClick={() => showIssues(sprint.id)}
              >
                View issues
              </button>
              <button
                className="button secondary"
                onClick={() =>
                  setHistoryId(historyId === sprint.id ? undefined : sprint.id)
                }
              >
                {historyId === sprint.id ? "Hide history" : "History"}
              </button>
              {canManage && sprint.state === "draft" && (
                <>
                  <button
                    className="button secondary"
                    onClick={() => setEditing(sprint)}
                  >
                    Edit sprint
                  </button>
                  <button
                    className="button secondary"
                    disabled={change.isPending}
                    onClick={() =>
                      change.mutate({ id: sprint.id, state: "active" })
                    }
                  >
                    Start sprint
                  </button>
                </>
              )}
              {canManage && sprint.state === "active" && (
                <button
                  className="button secondary"
                  disabled={change.isPending}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Complete the sprint and return unfinished issues to the backlog?",
                      )
                    )
                      change.mutate({ id: sprint.id, state: "completed" });
                  }}
                >
                  Complete sprint
                </button>
              )}
              {canManage &&
                (sprint.state === "draft" || sprint.state === "active") &&
                cancelling !== sprint.id && (
                  <button
                    className="button text-button"
                    onClick={() => setCancelling(sprint.id)}
                  >
                    Cancel sprint
                  </button>
                )}
            </div>
            {canManage && cancelling === sprint.id && (
              <AsyncForm
                submitLabel="Confirm cancellation"
                cancel={() => setCancelling(undefined)}
                onSubmit={async (form) => {
                  await transition(
                    sprint.id,
                    "cancelled",
                    field(form, "reason"),
                  );
                  setCancelling(undefined);
                  await refresh();
                }}
              >
                <Field label="Cancellation reason">
                  <input name="reason" required maxLength={100} />
                </Field>
              </AsyncForm>
            )}
            {historyId === sprint.id && (
              <>
                <ErrorNote error={history.error} />
                {history.isPending && (
                  <p role="status">Loading sprint history…</p>
                )}
                {history.isSuccess &&
                  (history.data.length ? (
                    <ul>
                      {history.data.map((event) => (
                        <li key={event.id}>
                          {event.event} ·{" "}
                          {new Date(event.createdAt).toLocaleString()} ·{" "}
                          {event.issues.filter((issue) => issue.done).length} of{" "}
                          {event.issues.length} complete
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>No sprint history yet.</p>
                  ))}
              </>
            )}
          </section>
        ))}
    </Dialog>
  );
}

export function Automation({ project, session, close }: Props) {
  const client = useQueryClient();
  const path = `/projects/${project.id}/automation`;
  const key = [path, session.user.id];
  const [creating, setCreating] = useState(false);
  const [action, setAction] = useState<"priority" | "status">("priority");
  const rules = useQuery({
    queryKey: key,
    queryFn: () => api<AutomationRule[]>(path),
  });
  const runs = useQuery({
    queryKey: [...key, "runs"],
    queryFn: () => api<AutomationRun[]>(`${path}-runs`),
  });
  const columns = useQuery({
    queryKey: ["board-columns", session.user.id, project.id],
    queryFn: () => api<BoardColumn[]>(`/projects/${project.id}/board/columns`),
  });
  const change = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled?: boolean }) =>
      api(`${path}/${id}`, {
        method: enabled === undefined ? "DELETE" : "PATCH",
        csrf: session.csrfToken,
        body: enabled === undefined ? undefined : { enabled },
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: key }),
  });
  return (
    <Dialog title="Automation" onClose={close} drawer>
      {!creating && hasProjectPermission(project, "issues") && (
        <button className="button primary" onClick={() => setCreating(true)}>
          New rule
        </button>
      )}
      <ErrorNote error={rules.error ?? change.error ?? columns.error} />
      {creating && (
        <AsyncForm
          submitLabel="Create rule"
          cancel={() => setCreating(false)}
          onSubmit={async (form) => {
            await api(path, {
              method: "POST",
              csrf: session.csrfToken,
              body: {
                name: field(form, "name"),
                trigger: field(form, "trigger"),
                issueType: field(form, "issueType") || undefined,
                status: field(form, "status") || undefined,
                action: { type: action, value: field(form, "value") },
              },
            });
            setCreating(false);
            await client.invalidateQueries({ queryKey: key });
          }}
        >
          <Field label="Rule name">
            <input name="name" required maxLength={100} />
          </Field>
          <Field label="When">
            <select name="trigger">
              <option value="issue.created">An issue is created</option>
              <option value="issue.moved">An issue changes status</option>
            </select>
          </Field>
          <div className="form-row">
            <Field label="Issue type">
              <select name="issueType">
                <option value="">Any type</option>
                {issueTypes.map((type) => (
                  <option key={type} value={type}>
                    {typeLabels[type]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Current status">
              <select name="status">
                <option value="">Any status</option>
                {columns.data?.map((column) => (
                  <option key={column.id} value={column.id}>
                    {column.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Then">
            <select
              value={action}
              onChange={(event) =>
                setAction(
                  event.target.value === "status" ? "status" : "priority",
                )
              }
            >
              <option value="priority">Set priority</option>
              <option value="status">Move to status</option>
            </select>
          </Field>
          <Field
            label={
              action === "priority" ? "New priority" : "Destination status"
            }
          >
            <select name="value" key={action} required>
              {action === "priority"
                ? priorities.map((value) => (
                    <option key={value} value={value}>
                      {priorityLabels[value]}
                    </option>
                  ))
                : columns.data?.map((column) => (
                    <option key={column.id} value={column.id}>
                      {column.name}
                    </option>
                  ))}
            </select>
          </Field>
        </AsyncForm>
      )}
      {rules.isPending && <p role="status">Loading rules…</p>}
      {rules.isSuccess && rules.data.length === 0 && (
        <p>No automation rules yet.</p>
      )}
      {rules.isSuccess && (
        <ul className="feature-list">
          {rules.data.map((rule) => (
            <li key={rule.id}>
              <div>
                <strong>{rule.name}</strong>
                <br />
                {rule.enabled ? "Enabled" : "Disabled"} ·{" "}
                {rule.trigger === "issue.created"
                  ? "Issue created"
                  : "Issue moved"}
              </div>
              {(project.role === "admin" ||
                rule.ownerId === session.user.id) && (
                <div className="feature-actions">
                  <button
                    className="button secondary"
                    disabled={change.isPending}
                    onClick={() =>
                      change.mutate({ id: rule.id, enabled: !rule.enabled })
                    }
                  >
                    {rule.enabled ? "Disable" : "Enable"}
                  </button>
                  <button
                    className="button text-button"
                    disabled={change.isPending}
                    onClick={() => {
                      if (window.confirm(`Delete “${rule.name}”?`))
                        change.mutate({ id: rule.id });
                    }}
                  >
                    Delete
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <section className="members">
        <h3>Recent runs</h3>
        <ErrorNote error={runs.error} />
        {runs.isSuccess &&
          (runs.data.length ? (
            <ul className="feature-list">
              {runs.data.map((run) => (
                <li key={run.id}>
                  {run.ruleName} · {run.issueKey} · {run.outcome} ·{" "}
                  {new Date(run.createdAt).toLocaleString()}
                </li>
              ))}
            </ul>
          ) : (
            <p>No rules have run yet.</p>
          ))}
      </section>
    </Dialog>
  );
}
