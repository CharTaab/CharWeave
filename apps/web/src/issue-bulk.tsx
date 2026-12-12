import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  issueBulkInput,
  priorities,
  priorityLabels,
} from "@charweave/contracts";
import type {
  BoardColumn,
  Issue,
  IssueAssignee,
  IssueBulkInput,
  IssueBulkResult,
  Project,
  Session,
} from "@charweave/contracts";
import { api } from "./api";
import { AsyncForm, Dialog, ErrorNote, Field } from "./ui";

type Props = {
  project: Project;
  session: Session;
  columns: BoardColumn[];
  issues: Issue[];
  archived: boolean;
  close: () => void;
  onComplete: (ids: string[]) => Promise<void>;
};

type Preview = {
  input: IssueBulkInput;
  results: IssueBulkResult[];
  key: string;
};

export function BulkIssueDialog({
  project,
  session,
  columns,
  issues,
  archived,
  close,
  onComplete,
}: Props) {
  const [action, setAction] = useState(archived ? "archive" : "status");
  const [value, setValue] = useState("");
  const [preview, setPreview] = useState<Preview>();
  const path = `/projects/${project.id}/issues/bulk`;
  const assignees = useQuery({
    queryKey: ["issue-assignees", session.user.id, project.id],
    queryFn: () =>
      api<IssueAssignee[]>(`/projects/${project.id}/issue-assignees`),
    enabled: action === "assignee",
  });
  const apply = useMutation({
    mutationFn: (plan: Preview) => {
      const ready = new Set(
        plan.results
          .filter((item) => item.outcome === "ready")
          .map(({ id }) => id),
      );
      return api<IssueBulkResult[]>(path, {
        method: "POST",
        csrf: session.csrfToken,
        headers: { "Idempotency-Key": plan.key },
        body: {
          ...plan.input,
          items: plan.input.items.filter(({ id }) => ready.has(id)),
        },
      });
    },
    onSuccess: (results) => onComplete(results.map(({ id }) => id)),
  });
  const applied = new Map(apply.data?.map((result) => [result.id, result]));
  const planned = new Map(
    preview?.results.map((result) => [result.id, result]),
  );
  const readyCount =
    preview?.results.filter((result) => result.outcome === "ready").length ?? 0;
  const updatedCount =
    apply.data?.filter((result) => result.outcome === "updated").length ?? 0;
  const proposed = preview?.input.action;
  const summary =
    proposed?.type === "status"
      ? `Set status to ${columns.find(({ id }) => id === proposed.value)?.name ?? proposed.value}`
      : proposed?.type === "priority"
        ? `Set priority to ${priorityLabels[proposed.value]}`
        : proposed?.type === "assignee"
          ? proposed.value
            ? `Assign to ${assignees.data?.find(({ id }) => id === proposed.value)?.displayName ?? "the selected user"}`
            : "Clear assignees"
          : proposed?.value
            ? "Archive issues"
            : "Restore issues";

  return (
    <Dialog
      title="Bulk issue update"
      onClose={close}
      lockClose={apply.isPending}
    >
      <p>{issues.length} selected</p>
      {preview ? (
        <>
          <h3>{summary}</h3>
          <p role="status">
            {apply.isSuccess
              ? `${updatedCount} of ${issues.length} issues updated.`
              : `${readyCount} of ${issues.length} issues ready to update.`}
          </p>
          <ul className="feature-list" aria-label="Issue results">
            {issues.map((issue) => {
              const result = applied.get(issue.id) ?? planned.get(issue.id);
              return (
                <li key={issue.id}>
                  <span>
                    <strong>{issue.key}</strong> {issue.title}
                  </span>
                  <span>
                    {result?.outcome === "blocked"
                      ? result.message
                      : result?.outcome === "updated"
                        ? "Updated"
                        : result?.outcome === "unchanged"
                          ? "No change needed"
                          : "Ready"}
                  </span>
                </li>
              );
            })}
          </ul>
          <ErrorNote error={apply.error} />
          <div className="form-actions">
            {apply.isSuccess ? (
              <button
                type="button"
                className="button primary"
                autoFocus
                onClick={close}
              >
                Done
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="button secondary"
                  autoFocus
                  disabled={apply.isPending || apply.isError}
                  onClick={() => setPreview(undefined)}
                >
                  Back
                </button>
                <button
                  type="button"
                  className="button primary"
                  disabled={!readyCount || apply.isPending}
                  onClick={() => apply.mutate(preview)}
                >
                  {apply.isPending
                    ? "Updating…"
                    : apply.isError
                      ? "Retry update"
                      : "Confirm update"}
                </button>
              </>
            )}
          </div>
        </>
      ) : (
        <AsyncForm
          submitLabel="Preview update"
          onSubmit={async () => {
            const target =
              action === "archive"
                ? !archived
                : action === "assignee" && value === "unassigned"
                  ? null
                  : value;
            const parsed = issueBulkInput.safeParse({
              items: issues.map(({ id, version }) => ({ id, version })),
              action: { type: action, value: target },
            });
            if (!parsed.success)
              throw new Error("Choose a value for this update.");
            const results = await api<IssueBulkResult[]>(`${path}/preview`, {
              method: "POST",
              csrf: session.csrfToken,
              body: parsed.data,
            });
            setPreview({
              input: parsed.data,
              results,
              key: crypto.randomUUID(),
            });
          }}
        >
          <Field label="Action">
            <select
              value={action}
              onChange={(event) => {
                setAction(event.target.value);
                setValue("");
              }}
            >
              {archived ? (
                <option value="archive">Restore issues</option>
              ) : (
                <>
                  <option value="status">Change status</option>
                  <option value="priority">Change priority</option>
                  <option value="assignee">Change assignee</option>
                  <option value="archive">Archive issues</option>
                </>
              )}
            </select>
          </Field>
          {action === "status" && (
            <Field label="New status">
              <select
                value={value}
                required
                onChange={(event) => setValue(event.target.value)}
              >
                <option value="" disabled>
                  Choose a status
                </option>
                {columns.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {action === "priority" && (
            <Field label="New priority">
              <select
                value={value}
                required
                onChange={(event) => setValue(event.target.value)}
              >
                <option value="" disabled>
                  Choose a priority
                </option>
                {priorities.map((value) => (
                  <option key={value} value={value}>
                    {priorityLabels[value]}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {action === "assignee" && (
            <Field label="New assignee">
              <select
                value={value}
                required
                onChange={(event) => setValue(event.target.value)}
              >
                <option value="" disabled>
                  Choose an assignee
                </option>
                <option value="unassigned">Unassigned</option>
                {assignees.data?.map(({ id, displayName }) => (
                  <option key={id} value={id}>
                    {displayName}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <ErrorNote error={assignees.error} />
        </AsyncForm>
      )}
    </Dialog>
  );
}
