import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { hasProjectPermission } from "@charweave/contracts";
import type {
  Project,
  SavedView,
  SavedViewSettings,
  Session,
} from "@charweave/contracts";
import { api } from "./api";
import type { Search } from "./navigation";
import { AsyncForm, Dialog, ErrorNote, Field, field } from "./ui";

type Props = {
  project: Project;
  session: Session;
  search: Search;
  close: () => void;
  open: (settings: SavedViewSettings) => void;
};

export function SavedViews({ project, session, search, close, open }: Props) {
  const [editing, setEditing] = useState<SavedView | "new">();
  const saveButton = useRef<HTMLButtonElement>(null);
  const client = useQueryClient();
  const queryKey = ["saved-views", session.user.id, project.id];
  const path = `/projects/${project.id}/views`;
  const query = useQuery({ queryKey, queryFn: () => api<SavedView[]>(path) });
  const refresh = () => client.invalidateQueries({ queryKey });
  const setPin = useMutation({
    mutationFn: (view: SavedView) =>
      api(`${path}/${view.id}/pin`, {
        method: "PATCH",
        csrf: session.csrfToken,
        body: { pinned: !view.pinned },
      }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (view: SavedView) =>
      api(`${path}/${view.id}`, {
        method: "DELETE",
        csrf: session.csrfToken,
      }),
    onSuccess: async () => {
      saveButton.current?.focus();
      await refresh();
    },
  });
  const current = editing === "new" ? undefined : editing;
  const updatingList = setPin.isPending || remove.isPending;
  useEffect(() => {
    if (!editing) saveButton.current?.focus();
  }, [editing]);

  return (
    <Dialog title="Saved views" onClose={close}>
      {editing ? (
        <AsyncForm
          key={current?.id ?? "new"}
          cancel={() => setEditing(undefined)}
          submitLabel={current ? "Save changes" : "Save view"}
          onSubmit={async (form) => {
            const {
              view,
              month,
              q,
              status,
              priority,
              assignee,
              sprint,
              sort,
              groupBy,
            } = search;
            const settings =
              current && !form.has("useCurrent")
                ? current.settings
                : {
                    view,
                    month:
                      view === "calendar" || view === "gantt"
                        ? month
                        : undefined,
                    q,
                    status,
                    priority,
                    assignee: assignee === session.user.id ? "me" : assignee,
                    sprint,
                    sort,
                    groupBy:
                      view === "list" || view === "archive"
                        ? groupBy
                        : undefined,
                  };
            const draft = { name: field(form, "name"), settings };
            await api(current ? `${path}/${current.id}` : path, {
              method: current ? "PATCH" : "POST",
              csrf: session.csrfToken,
              body: current
                ? draft
                : {
                    ...draft,
                    visibility: field(form, "visibility") || "personal",
                  },
            });
            await refresh();
            setEditing(undefined);
          }}
        >
          <Field label="View name">
            <input
              name="name"
              required
              maxLength={100}
              defaultValue={current?.name}
              autoFocus
            />
          </Field>
          {!current && hasProjectPermission(project, "sharedViews") && (
            <Field label="Visibility">
              <select name="visibility" defaultValue="personal">
                <option value="personal">Only me</option>
                <option value="project">Everyone in this project</option>
              </select>
            </Field>
          )}
          {current && (
            <label>
              <input type="checkbox" name="useCurrent" /> Use current view and
              filters
            </label>
          )}
        </AsyncForm>
      ) : (
        <button
          ref={saveButton}
          data-initial-focus
          className="button primary"
          onClick={() => setEditing("new")}
        >
          Save current view
        </button>
      )}
      <ErrorNote error={query.error ?? setPin.error ?? remove.error} />
      {query.isPending && <p role="status">Loading saved views…</p>}
      {query.isSuccess && query.data.length === 0 && <p>No saved views yet.</p>}
      {query.isSuccess && query.data.length > 0 && (
        <ul className="feature-list">
          {query.data.map((view) => (
            <li key={view.id}>
              <span>
                <strong>{view.name}</strong>
                <br />
                {view.visibility === "personal"
                  ? "Personal"
                  : "Shared with this project"}
              </span>
              <div className="feature-actions">
                <button
                  className="button secondary"
                  aria-label={`Open ${view.name}`}
                  onClick={() => {
                    const { assignee, ...settings } = view.settings;
                    open({
                      ...settings,
                      assignee: assignee === "me" ? session.user.id : assignee,
                    });
                  }}
                >
                  Open
                </button>
                <button
                  className="button secondary"
                  aria-label={`${view.pinned ? "Unpin" : "Pin"} ${view.name}`}
                  aria-disabled={updatingList}
                  onClick={() => {
                    if (!updatingList) setPin.mutate(view);
                  }}
                >
                  {view.pinned ? "Unpin" : "Pin"}
                </button>
                {view.editable && (
                  <>
                    <button
                      className="button secondary"
                      aria-label={`Edit ${view.name}`}
                      onClick={() => setEditing(view)}
                    >
                      Edit
                    </button>
                    <button
                      className="button text-button"
                      aria-label={`Delete ${view.name}`}
                      aria-disabled={updatingList}
                      onClick={() => {
                        if (updatingList) return;
                        if (window.confirm(`Delete the “${view.name}” view?`)) {
                          if (current?.id === view.id) setEditing(undefined);
                          remove.mutate(view);
                        }
                      }}
                    >
                      Delete
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
