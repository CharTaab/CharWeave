import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Issue, IssueAccess, Session } from "@charweave/contracts";
import { api } from "./api";
import { AsyncForm, ErrorNote, Field, PasswordField, field } from "./ui";

export function IssueAccessEditor({
  issue,
  session,
  close,
  save,
}: {
  issue: Issue;
  session: Session;
  close: () => void;
  save: (issue: Issue) => void;
}) {
  const [restricted, restrict] = useState(issue.restricted);
  const path = `/issues/${issue.id}/access`;
  const access = useQuery({
    queryKey: ["issue-access", session.user.id, issue.id, issue.version],
    queryFn: () => api<IssueAccess>(path),
  });
  if (access.isPending) return <p role="status">Loading issue access…</p>;
  if (access.isError) return <ErrorNote error={access.error} />;
  return (
    <AsyncForm
      submitLabel="Save issue access"
      cancel={close}
      onSubmit={async (form) => {
        save(
          await api<Issue>(path, {
            method: "PATCH",
            csrf: session.csrfToken,
            headers: { "If-Match": `"${issue.version}"` },
            body: {
              access: {
                restricted,
                readers: restricted
                  ? [session.user.id, ...form.getAll("reader")]
                  : [],
              },
              password: field(form, "current-password"),
            },
          }),
        );
        close();
      }}
    >
      <Field label="Who can read this issue?">
        <select
          value={restricted ? "restricted" : "project"}
          onChange={(event) => restrict(event.target.value === "restricted")}
          data-initial-focus
        >
          <option value="project">Everyone in this project</option>
          <option value="restricted">Selected project members</option>
        </select>
      </Field>
      <p>Subtasks use the same access settings.</p>
      {restricted && (
        <fieldset className="feature-list">
          <legend>People with access</legend>
          {access.data.members.map((member) => (
            <label key={member.id}>
              <input
                type="checkbox"
                name="reader"
                value={member.id}
                disabled={member.id === session.user.id}
                defaultChecked={
                  member.id === session.user.id ||
                  access.data.readers.includes(member.id)
                }
              />
              {member.displayName} · @{member.username}
            </label>
          ))}
        </fieldset>
      )}
      <PasswordField label="Current password" autoComplete="current-password" />
    </AsyncForm>
  );
}
