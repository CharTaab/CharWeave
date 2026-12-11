import { useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import type { Issue, IssueComment, Page, Session } from "@charweave/contracts";
import { api } from "./api";
import { AsyncForm, ErrorNote, Field, field } from "./ui";

const dateTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

export function IssueComments({
  issue,
  session,
  editable,
}: {
  issue: Issue;
  session: Session;
  editable: boolean;
}) {
  const [draft, setDraft] = useState("");
  const lastRequest = useRef<{ body: string; requestKey: string }>(null);
  const path = `/issues/${issue.id}/comments`;
  const comments = useInfiniteQuery({
    queryKey: ["issue-comments", session.user.id, issue.projectId, issue.id],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api<Page<IssueComment>>(pageParam ? `${path}?cursor=${pageParam}` : path),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const items = comments.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <section className="issue-comments" aria-label="Issue comments">
      <h4>Comments</h4>
      {editable && (
        <AsyncForm
          submitLabel="Post comment"
          onSubmit={async (form) => {
            const body = field(form, "comment").trim();
            if (!lastRequest.current || lastRequest.current.body !== body)
              lastRequest.current = { body, requestKey: crypto.randomUUID() };
            await api<IssueComment>(path, {
              method: "POST",
              csrf: session.csrfToken,
              body: lastRequest.current,
            });
            lastRequest.current = null;
            setDraft((current) => (current.trim() === body ? "" : current));
            await comments.refetch();
          }}
        >
          <Field label="Add a comment">
            <textarea
              name="comment"
              rows={3}
              required
              maxLength={4000}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
          </Field>
        </AsyncForm>
      )}
      {comments.isPending && <p role="status">Loading comments…</p>}
      <ErrorNote error={comments.error} />
      {comments.isSuccess &&
        (items.length ? (
          <ul className="issue-comment-list">
            {items.map((item) => (
              <li key={item.id}>
                <header>
                  <strong>{item.author}</strong>{" "}
                  <time dateTime={item.createdAt}>
                    {dateTime.format(new Date(item.createdAt))}
                  </time>
                </header>
                <p dir="auto">{item.body}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p>No comments yet.</p>
        ))}
      {comments.hasNextPage && (
        <button
          type="button"
          className="button secondary"
          disabled={comments.isFetchingNextPage}
          onClick={() => void comments.fetchNextPage()}
        >
          {comments.isFetchingNextPage ? "Loading…" : "Load older comments"}
        </button>
      )}
    </section>
  );
}
