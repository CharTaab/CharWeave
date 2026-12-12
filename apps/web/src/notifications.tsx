import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { notificationKind } from "@charweave/contracts";
import type {
  IssueNotification,
  NotificationKind,
  Page,
  Session,
} from "@charweave/contracts";
import { api } from "./api";
import { AsyncForm, Dialog, ErrorNote } from "./ui";

const labels = {
  assignment: "Assigned to you",
  mention: "Mentioned you in a comment",
  due: "Issue due soon",
  sprint: "Sprint status changed",
};

const preferenceLabels = {
  assignment: "Assignments",
  mention: "Mentions",
  due: "Due dates",
  sprint: "Sprint changes",
};

export function Inbox({
  session,
  close,
  open,
}: {
  session: Session;
  close: () => void;
  open: (item: IssueNotification) => void;
}) {
  const client = useQueryClient();
  const prefix = ["notifications", session.user.id];
  const inbox = useInfiniteQuery({
    queryKey: [...prefix, "inbox"],
    initialPageParam: "",
    queryFn: ({ pageParam }) =>
      api<Page<IssueNotification>>(
        `/notifications${pageParam ? `?cursor=${pageParam}` : ""}`,
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    refetchOnMount: "always",
    refetchInterval: 30000,
  });
  const preferences = useQuery({
    queryKey: [...prefix, "preferences"],
    queryFn: () =>
      api<{ disabled: NotificationKind[] }>("/notifications/preferences"),
  });
  const acknowledge = useMutation({
    mutationFn: (id?: string) =>
      api(`/notifications/${id ? `${id}/read` : "read-all"}`, {
        method: "POST",
        csrf: session.csrfToken,
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: prefix }),
  });
  const items = inbox.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <Dialog title="Notifications" onClose={close} drawer>
      <div className="feature-actions">
        <button
          type="button"
          className="button secondary"
          onClick={() => acknowledge.mutate(undefined)}
          disabled={
            acknowledge.isPending || !items.some(({ readAt }) => !readAt)
          }
        >
          Mark all as read
        </button>
      </div>
      <details className="feature-card">
        <summary>Notification preferences</summary>
        <ErrorNote error={preferences.error} />
        {preferences.isSuccess && (
          <AsyncForm
            submitLabel="Save preferences"
            onSubmit={async (form) => {
              const disabled = notificationKind.options.filter(
                (kind) => !form.has(kind),
              );
              const saved = await api<{ disabled: NotificationKind[] }>(
                "/notifications/preferences",
                {
                  method: "PATCH",
                  csrf: session.csrfToken,
                  body: { disabled },
                },
              );
              client.setQueryData([...prefix, "preferences"], saved);
            }}
          >
            <fieldset className="feature-list">
              <legend>Receive notifications for</legend>
              {notificationKind.options.map((kind) => (
                <label key={kind}>
                  <input
                    type="checkbox"
                    name={kind}
                    defaultChecked={!preferences.data.disabled.includes(kind)}
                  />
                  {preferenceLabels[kind]}
                </label>
              ))}
            </fieldset>
          </AsyncForm>
        )}
      </details>
      <ErrorNote error={inbox.error ?? acknowledge.error} />
      {inbox.isPending && <p role="status">Loading notifications…</p>}
      {inbox.isSuccess && !items.length && <p>No notifications yet.</p>}
      {inbox.isSuccess && items.length > 0 && (
        <ul className="issue-comment-list">
          {items.map((item) => (
            <li key={item.id}>
              <div className="feature-heading">
                <strong>{labels[item.kind]}</strong>
                <time dateTime={item.createdAt}>
                  {new Date(item.createdAt).toLocaleString()}
                </time>
              </div>
              <button
                type="button"
                className="card-title"
                disabled={acknowledge.isPending}
                onClick={async () => {
                  if (item.readAt) open(item);
                  else
                    await acknowledge.mutateAsync(item.id).then(
                      () => open(item),
                      () => undefined,
                    );
                }}
              >
                {item.key} · {item.title}
              </button>
              {!item.readAt && (
                <button
                  className="button text-button"
                  aria-label={`Mark notification for ${item.key} as read`}
                  disabled={acknowledge.isPending}
                  onClick={() => acknowledge.mutate(item.id)}
                >
                  Mark as read
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {inbox.hasNextPage && (
        <button
          type="button"
          className="button secondary"
          disabled={inbox.isFetchingNextPage}
          onClick={() => void inbox.fetchNextPage()}
        >
          Load older notifications
        </button>
      )}
    </Dialog>
  );
}
