import { useState } from "react";
import { useInfiniteQuery, useMutation } from "@tanstack/react-query";
import type { Issue, IssueActivity, Page, Session } from "@charweave/contracts";
import { api } from "./api";
import { ErrorNote } from "./ui";

const eventLabels: Record<string, string> = {
  "issue.create": "Created the issue",
  "issue.clone": "Duplicated the issue",
  "issue.edit": "Edited the issue",
  "issue.access": "Changed issue access",
  "issue.transition": "Changed status",
  "issue.sprint": "Changed sprint",
  "issue.automation": "Ran automation",
  "issue.archive": "Archived the issue",
  "issue.restore": "Restored the issue",
};

export function IssueActivityLog({
  issue,
  session,
}: {
  issue: Issue;
  session: Session;
}) {
  const [open, setOpen] = useState(false);
  const query = useInfiniteQuery({
    queryKey: ["issue-activity", session.user.id, issue.id, issue.version],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api<Page<IssueActivity>>(
        `/issues/${issue.id}/activity${pageParam ? `?cursor=${pageParam}` : ""}`,
      ),
    enabled: open,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  return (
    <details
      className="issue-comments"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Issue activity</summary>
      {open && (
        <>
          <ErrorNote error={query.error} />
          {query.isPending && <p role="status">Loading activity…</p>}
          {query.isSuccess && (
            <ul className="issue-comment-list">
              {query.data.pages
                .flatMap(({ items }) => items)
                .map((event) => (
                  <li key={event.version}>
                    <strong>{event.actor}</strong> ·{" "}
                    {eventLabels[event.type] ?? "Updated the issue"}
                    <p>
                      <time dateTime={event.occurredAt}>
                        {new Date(event.occurredAt).toLocaleString()}
                      </time>
                    </p>
                  </li>
                ))}
            </ul>
          )}
          {query.hasNextPage && (
            <button
              className="button secondary"
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              Load older activity
            </button>
          )}
        </>
      )}
    </details>
  );
}

export function IssueLifecycleActions({
  issue,
  session,
  onChange,
  onOpen,
  reload,
}: {
  issue: Issue;
  session: Session;
  onChange: (issue: Issue) => void;
  onOpen: (issueId: string) => void;
  reload: () => void;
}) {
  const [cloneKey] = useState(() => crypto.randomUUID());
  const archive = useMutation({
    mutationFn: (archived: boolean) =>
      api<Issue>(`/issues/${issue.id}/archive`, {
        method: "PATCH",
        csrf: session.csrfToken,
        headers: { "If-Match": `"${issue.version}"` },
        body: { archived },
      }),
    onSuccess: onChange,
    onError: reload,
  });
  const duplicate = useMutation({
    mutationFn: () =>
      api<Issue>(`/issues/${issue.id}/clone`, {
        method: "POST",
        csrf: session.csrfToken,
        headers: { "Idempotency-Key": cloneKey },
      }),
    onSuccess: (copy) => {
      onChange(copy);
      onOpen(copy.id);
    },
  });
  const busy = archive.isPending || duplicate.isPending;
  return (
    <div className="issue-comments">
      <div className="feature-actions">
        <button
          className="button secondary"
          disabled={busy}
          onClick={() => duplicate.mutate()}
        >
          Duplicate issue
        </button>
        <button
          className="button secondary"
          disabled={busy}
          onClick={() => {
            if (
              issue.archivedAt ||
              window.confirm(
                `Archive ${issue.key}? It will move to the project archive.`,
              )
            )
              archive.mutate(!issue.archivedAt);
          }}
        >
          {issue.archivedAt ? "Restore issue" : "Archive issue"}
        </button>
      </div>
      <ErrorNote error={archive.error ?? duplicate.error} />
    </div>
  );
}
