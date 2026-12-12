import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { attachmentMaxBytes, hasProjectPermission } from "@charweave/contracts";
import type {
  Attachment,
  Checklist,
  Issue,
  Project,
  Session,
  Sprint,
} from "@charweave/contracts";
import { api } from "./api";
import { AsyncForm, ErrorNote, Field, field } from "./ui";

type Props = {
  issue: Issue;
  project: Project;
  session: Session;
  onOpen: (id: string) => void;
};
function useIssueTool<T>({ issue, session }: Props, name: string) {
  const client = useQueryClient();
  const path = `/issues/${issue.id}/${name}`;
  const queryKey = [path, session.user.id];
  const query = useQuery({ queryKey, queryFn: () => api<T>(path) });
  const refresh = () => client.invalidateQueries({ queryKey });
  const save = async (route: string, method: string, body?: unknown) => {
    await api(route, { method, body, csrf: session.csrfToken });
    await refresh();
  };
  const change = useMutation({
    mutationFn: ({
      route,
      method,
      body,
    }: {
      route: string;
      method: string;
      body?: unknown;
    }) => save(route, method, body),
  });
  return { path, query, refresh, save, change };
}

function ChecklistTools(props: Props) {
  const { issue, project } = props;
  const { path, query, save, change } = useIssueTool<Checklist[]>(
    props,
    "checklists",
  );
  const [creating, setCreating] = useState(false);
  const editable =
    !issue.archivedAt && hasProjectPermission(project, "checklists");
  return (
    <section className="issue-comments" aria-label="Issue checklists">
      <div className="feature-heading">
        <h4>Checklists</h4>
        {editable && !creating && (
          <button
            className="button secondary"
            onClick={() => setCreating(true)}
          >
            Add checklist
          </button>
        )}
      </div>
      <ErrorNote error={query.error ?? change.error} />
      {creating && editable && (
        <AsyncForm
          submitLabel="Create checklist"
          cancel={() => setCreating(false)}
          onSubmit={async (form) => {
            await save(path, "POST", { name: field(form, "name") });
            setCreating(false);
          }}
        >
          <Field label="Checklist name">
            <input name="name" required maxLength={100} />
          </Field>
        </AsyncForm>
      )}
      {query.isPending && <p role="status">Loading checklists…</p>}
      {query.isSuccess && query.data.length === 0 && <p>No checklists yet.</p>}
      {query.isSuccess &&
        query.data.map((checklist) => (
          <ChecklistCard
            key={checklist.id}
            {...{ checklist, issue, path, editable, save, change }}
          />
        ))}
    </section>
  );
}

function ChecklistCard({
  checklist,
  issue,
  path,
  editable,
  save,
  change,
}: {
  checklist: Checklist;
  issue: Issue;
  path: string;
  editable: boolean;
  save: ReturnType<typeof useIssueTool>["save"];
  change: ReturnType<typeof useIssueTool>["change"];
}) {
  const [draft, setDraft] = useState("");
  return (
    <div className="feature-card">
      <div className="feature-heading">
        <h5>{checklist.name}</h5>
        <span>
          {checklist.items.filter((item) => item.done).length}/
          {checklist.items.length} complete
        </span>
      </div>
      <ul className="feature-list">
        {checklist.items.map((item) => {
          const route = `/issues/${issue.id}/checklist-items/${item.id}`;
          return (
            <li key={item.id}>
              <label>
                <input
                  type="checkbox"
                  checked={item.done}
                  disabled={!editable || change.isPending}
                  onChange={(event) =>
                    change.mutate({
                      route,
                      method: "PATCH",
                      body: { done: event.target.checked },
                    })
                  }
                />
                {item.title}
              </label>
              {editable && (
                <button
                  className="button text-button"
                  aria-label={`Remove ${item.title}`}
                  disabled={change.isPending}
                  onClick={() => change.mutate({ route, method: "DELETE" })}
                >
                  Remove
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {editable && (
        <>
          <AsyncForm
            submitLabel="Add item"
            onSubmit={async (form) => {
              const title = field(form, "title");
              await save(`${path}/${checklist.id}/items`, "POST", { title });
              setDraft((current) => (current === title ? "" : current));
            }}
          >
            <Field label="Checklist item">
              <input
                name="title"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                required
                maxLength={180}
              />
            </Field>
          </AsyncForm>
          <button
            className="button text-button"
            disabled={change.isPending}
            onClick={() => {
              if (window.confirm(`Delete “${checklist.name}” and its items?`))
                change.mutate({
                  route: `${path}/${checklist.id}`,
                  method: "DELETE",
                });
            }}
          >
            Delete checklist
          </button>
        </>
      )}
    </div>
  );
}

function Subtasks(props: Props) {
  const { issue, project, session, onOpen } = props;
  const { query, refresh } = useIssueTool<Issue[]>(props, "subtasks");
  const editable = !issue.archivedAt && hasProjectPermission(project, "issues");
  const [requestKey, setRequestKey] = useState<string>();
  const client = useQueryClient();
  return (
    <section className="issue-comments" aria-label="Issue subtasks">
      <div className="feature-heading">
        <h4>Subtasks</h4>
        {editable && !requestKey && (
          <button
            className="button secondary"
            onClick={() => setRequestKey(crypto.randomUUID())}
          >
            Add subtask
          </button>
        )}
      </div>
      <ErrorNote error={query.error} />
      {query.isPending && <p role="status">Loading subtasks…</p>}
      {query.isSuccess &&
        (query.data.length ? (
          <ul className="feature-list">
            {query.data.map((item) => (
              <li key={item.id}>
                <button className="table-issue" onClick={() => onOpen(item.id)}>
                  {item.key} · {item.title}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p>No subtasks yet.</p>
        ))}
      {requestKey && editable && (
        <AsyncForm
          submitLabel="Create subtask"
          cancel={() => setRequestKey(undefined)}
          onSubmit={async (form) => {
            await api(`/projects/${project.id}/issues`, {
              method: "POST",
              csrf: session.csrfToken,
              headers: { "Idempotency-Key": requestKey },
              body: { title: field(form, "title"), parentId: issue.id },
            });
            setRequestKey(undefined);
            await Promise.all([
              refresh(),
              client.invalidateQueries({
                queryKey: ["issues", session.user.id, project.id],
              }),
            ]);
          }}
        >
          <Field label="Subtask title">
            <input name="title" required maxLength={180} />
          </Field>
        </AsyncForm>
      )}
    </section>
  );
}

function fileBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("The file could not be read."));
    reader.readAsDataURL(file);
  });
}

function Attachments(props: Props) {
  const { issue, project, session } = props;
  const { path, query, save, change } = useIssueTool<Attachment[]>(
    props,
    "attachments",
  );
  const [uploading, setUploading] = useState(false);
  const editable =
    !issue.archivedAt && hasProjectPermission(project, "attachments");
  return (
    <section className="issue-comments" aria-label="Issue attachments">
      <div className="feature-heading">
        <h4>Attachments</h4>
        {editable && !uploading && (
          <button
            className="button secondary"
            onClick={() => setUploading(true)}
          >
            Add attachment
          </button>
        )}
      </div>
      <ErrorNote error={query.error ?? change.error} />
      {query.isPending && <p role="status">Loading attachments…</p>}
      {query.isSuccess &&
        (query.data.length ? (
          <ul className="feature-list">
            {query.data.map((file) => (
              <li key={file.id}>
                <a href={`/api/v1${path}/${file.id}`} download>
                  {file.name} ({Math.ceil(file.size / 1024)} KiB, unscanned)
                </a>
                {editable &&
                  (project.role === "admin" ||
                    file.uploaderId === session.user.id) && (
                    <button
                      className="button text-button"
                      disabled={change.isPending}
                      aria-label={`Delete ${file.name}`}
                      onClick={() => {
                        if (window.confirm(`Delete “${file.name}”?`))
                          change.mutate({
                            route: `${path}/${file.id}`,
                            method: "DELETE",
                          });
                      }}
                    >
                      Delete
                    </button>
                  )}
              </li>
            ))}
          </ul>
        ) : (
          <p>No attachments yet.</p>
        ))}
      {uploading && editable && (
        <AsyncForm
          submitLabel="Upload file"
          cancel={() => setUploading(false)}
          onSubmit={async (form) => {
            const file = form.get("file");
            if (
              !(file instanceof File) ||
              !file.size ||
              file.size > attachmentMaxBytes
            )
              throw new Error("Choose a file up to 1 MiB.");
            await save(path, "POST", {
              name: file.name,
              content: await fileBase64(file),
            });
            setUploading(false);
          }}
        >
          <Field
            label="File"
            hint="PNG, JPEG, or UTF-8 text up to 1 MiB. Uploads are unscanned."
          >
            <input
              name="file"
              type="file"
              accept=".png,.jpg,.jpeg,.txt"
              required
            />
          </Field>
        </AsyncForm>
      )}
    </section>
  );
}

export function IssueTools(props: Props) {
  const parentId = props.issue.parentId;
  return (
    <>
      {parentId ? (
        <button
          className="button secondary"
          onClick={() => props.onOpen(parentId)}
        >
          Open parent issue
        </button>
      ) : (
        <Subtasks {...props} />
      )}
      <ChecklistTools {...props} />
      <Attachments {...props} />
    </>
  );
}

export function IssueSprint({
  issue,
  project,
  session,
}: Omit<Props, "onOpen">) {
  const client = useQueryClient();
  const sprints = useQuery({
    queryKey: ["sprints", session.user.id, project.id],
    queryFn: () => api<Sprint[]>(`/projects/${project.id}/sprints`),
  });
  const change = useMutation({
    mutationFn: (sprintId: string | null) =>
      api(`/issues/${issue.id}/sprint`, {
        method: "PATCH",
        csrf: session.csrfToken,
        headers: { "If-Match": `"${issue.version}"` },
        body: { sprintId },
      }),
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({
          queryKey: ["issue", session.user.id, project.id, issue.id],
        }),
        client.invalidateQueries({
          queryKey: ["issues", session.user.id, project.id],
        }),
      ]);
    },
  });
  if (!sprints.data?.length) return <ErrorNote error={sprints.error} />;
  const current = sprints.data.find((item) => item.id === issue.sprintId);
  const open = (item: Sprint) =>
    item.state === "active" || item.state === "draft";
  return !issue.archivedAt &&
    hasProjectPermission(project, "sprintScope") &&
    (!current || open(current)) ? (
    <>
      <Field label="Sprint">
        <select
          value={issue.sprintId ?? ""}
          disabled={change.isPending}
          onChange={(event) => change.mutate(event.target.value || null)}
        >
          <option value="">Backlog</option>
          {sprints.data.filter(open).map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </Field>
      <ErrorNote error={change.error} />
    </>
  ) : (
    <p>Sprint: {current?.name ?? "Backlog"}</p>
  );
}
