import { useMemo, useState } from "react";
import type { DragEvent, ReactNode } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { InfiniteData } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  Bug,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Circle,
  PriorityUrgent,
  CircleDot,
  CircleEllipsis,
  Equal,
  DownloadIcon,
  Flag,
  GripVertical,
  ListFilter,
  MoveIcon,
  ClockIcon,
  WarningIcon,
  ListTodo,
  Pencil,
  Plus,
  SearchX,
  SquareCheck,
  Story,
} from "./icons";
import {
  issueTypes,
  issueGrouping,
  maxBulkIssues,
  hasProjectPermission,
  priorities,
  priorityLabels,
  statusLabels,
  typeLabels,
} from "@charweave/contracts";
import type {
  Issue,
  IssueAssignee,
  BoardColumn,
  BoardStatus,
  StatusCategory,
  Page,
  Priority,
  Project,
  Session,
} from "@charweave/contracts";
import { api, download, RequestError } from "./api";
import { IssueComments } from "./issue-comments";
import { IssueGantt } from "./issue-gantt";
import { IssueAccessEditor } from "./issue-access";
import { CsvImport } from "./csv-import";
import { BulkIssueDialog } from "./issue-bulk";
import { IssueActivityLog, IssueLifecycleActions } from "./issue-lifecycle";
import {
  calendarDates,
  currentCalendarMonth,
  IssueCalendar,
} from "./issue-calendar";
import { IssueSprint, IssueTools } from "./issue-tools";
import type { Search } from "./navigation";
import {
  AsyncForm,
  Avatar,
  DataCell,
  DataTable,
  dismissDisclosure,
  Dialog,
  Empty,
  ErrorNote,
  Field,
  field,
} from "./ui";

const statusIcons = {
  todo: Circle,
  in_progress: CircleDot,
  done: CheckCircle2,
};
const priorityIcons = {
  urgent: PriorityUrgent,
  high: ArrowUp,
  normal: Equal,
  low: ArrowDown,
};
const typeIcons = { task: SquareCheck, bug: Bug, story: Story };
const statusName = (value: BoardStatus, columns: BoardColumn[]) =>
  columns.find((column) => column.id === value)?.name ??
  statusLabels[value as keyof typeof statusLabels] ??
  "Unknown status";
const statusCategory = (
  value: BoardStatus,
  columns: BoardColumn[],
): StatusCategory =>
  columns.find((column) => column.id === value)?.category ??
  (value in statusLabels ? (value as StatusCategory) : "todo");

function groupIssues(
  items: Issue[],
  groupBy: Search["groupBy"],
  columns: BoardColumn[],
) {
  if (!groupBy) return [{ key: "", label: "", items }];
  const groups = new Map<
    string,
    { key: string; label: string; items: Issue[] }
  >();
  for (const item of items) {
    const key =
      groupBy === "assignee" ? (item.assignee?.id ?? "") : item[groupBy];
    let group = groups.get(key);
    if (!group) {
      const label =
        groupBy === "status"
          ? statusName(item.status, columns)
          : groupBy === "priority"
            ? priorityLabels[item.priority]
            : (item.assignee?.displayName ?? "Unassigned");
      group = { key, label, items: [] };
      groups.set(key, group);
    }
    group.items.push(item);
  }
  return [...groups.values()];
}
const printDate = (date: string) =>
  new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));

function DueDate({ date, done = false }: { date: string; done?: boolean }) {
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const offset = (Date.parse(date + "T00:00:00Z") - today) / 86400000;
  const state =
    !done && offset < 0 ? "late" : !done && offset <= 1 ? "soon" : "";
  const Icon =
    state === "late"
      ? WarningIcon
      : state === "soon"
        ? ClockIcon
        : CalendarDays;
  const label =
    state === "late"
      ? `${-offset} ${offset === -1 ? "day" : "days"} late`
      : state === "soon"
        ? offset === 0
          ? "Today"
          : "Tomorrow"
        : printDate(date);
  return (
    <time
      dateTime={date}
      title={printDate(date)}
      className={`card-date ${state}`}
    >
      <Icon size={14} />
      {label}
    </time>
  );
}

function StatusPill({
  value,
  columns,
}: {
  value: BoardStatus;
  columns: BoardColumn[];
}) {
  const Icon = statusIcons[statusCategory(value, columns)];
  return (
    <span className={`status-pill ${statusCategory(value, columns)}`}>
      <Icon aria-hidden="true" size={15} />
      <span>{statusName(value, columns)}</span>
    </span>
  );
}

function PriorityLabel({ value }: { value: Priority }) {
  const Icon = priorityIcons[value];
  return (
    <span className={`priority-label priority-${value}`}>
      <Icon aria-hidden="true" size={15} />
      {priorityLabels[value]}
    </span>
  );
}

function IssueCard({
  item,
  onOpen,
  onDragStart,
  onDragEnd,
  columns,
  onMove,
  onPriorityChange,
  priorityBusy,
  priorityError,
  selection,
}: {
  item: Issue;
  onOpen: () => void;
  onDragStart?: (event: DragEvent) => void;
  onDragEnd: () => void;
  columns: BoardColumn[];
  onMove?: (status: BoardStatus) => void;
  onPriorityChange?: (priority: Priority) => void;
  priorityBusy?: boolean;
  priorityError?: unknown;
  selection?: ReactNode;
}) {
  const Type = typeIcons[item.type];
  return (
    <article
      className="issue-card"
      draggable={Boolean(onDragStart)}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
    >
      <div className="card-top">
        {selection}
        <span className="issue-key">
          <Type aria-label={typeLabels[item.type]} size={15} />
          <bdi>{item.key}</bdi>
        </span>
        {onDragStart && (
          <GripVertical className="drag-grip" aria-hidden="true" size={17} />
        )}
      </div>
      <button type="button" onClick={onOpen} className="card-title">
        {item.title}
      </button>
      <div className="card-bottom">
        {onPriorityChange ? (
          <details className="card-priority" onKeyDown={dismissDisclosure}>
            <summary
              aria-label={`Change priority for ${item.key}, current priority ${priorityLabels[item.priority]}`}
            >
              <PriorityLabel value={item.priority} />
              <ChevronDown size={13} aria-hidden="true" />
            </summary>
            <div className="card-destinations">
              {priorities
                .filter((value) => value !== item.priority)
                .map((value) => (
                  <button
                    type="button"
                    className="utility-link"
                    key={value}
                    disabled={priorityBusy}
                    onClick={(event) => {
                      const menu = event.currentTarget.closest("details");
                      if (menu) {
                        menu.open = false;
                        menu.querySelector("summary")?.focus();
                      }
                      onPriorityChange(value);
                    }}
                  >
                    <PriorityLabel value={value} />
                  </button>
                ))}
            </div>
          </details>
        ) : (
          <PriorityLabel value={item.priority} />
        )}
        {item.dueDate && (
          <DueDate
            date={item.dueDate}
            done={
              columns.find(({ id }) => id === item.status)?.category === "done"
            }
          />
        )}
      </div>
      <ErrorNote error={priorityError} />
      {item.assignee && (
        <span className="card-assignee">
          <Avatar name={item.assignee.displayName} />
          <bdi>{item.assignee.displayName}</bdi>
        </span>
      )}
      {onMove && columns.length > 1 && (
        <details className="card-move" onKeyDown={dismissDisclosure}>
          <summary aria-label={`Move ${item.key}`}>
            <MoveIcon size={15} /> Move to
          </summary>
          <div className="card-destinations">
            {columns
              .filter(({ id }) => id !== item.status)
              .map(({ id, name }) => (
                <button
                  type="button"
                  key={id}
                  className="utility-link"
                  onClick={(event) => {
                    const menu = event.currentTarget.closest("details");
                    if (menu) {
                      menu.open = false;
                      menu.querySelector("summary")?.focus();
                    }
                    onMove(id);
                  }}
                >
                  {name}
                </button>
              ))}
          </div>
        </details>
      )}
    </article>
  );
}

function IssueFields({
  issue,
  session,
  projectId,
}: {
  issue?: Issue;
  session: Session;
  projectId: string;
}) {
  const assignees = useQuery({
    queryKey: ["issue-assignees", session.user.id, projectId],
    queryFn: () =>
      api<IssueAssignee[]>(`/projects/${projectId}/issue-assignees`),
  });
  const options = assignees.isSuccess ? assignees.data : [];
  const assigned = issue?.assignee;
  const [selectedAssignee, setSelectedAssignee] = useState(assigned?.id ?? "");
  return (
    <>
      <Field label="Title">
        <input
          data-initial-focus
          name="title"
          required
          maxLength={180}
          defaultValue={issue?.title}
          placeholder="Give this issue a clear title"
        />
      </Field>
      <Field label="Description">
        <textarea
          name="description"
          rows={5}
          maxLength={12000}
          defaultValue={issue?.description}
          placeholder="Add details or acceptance criteria"
        />
      </Field>
      <div className="form-row">
        <Field label="Type">
          <select name="type" defaultValue={issue?.type ?? "task"}>
            {issueTypes.map((value) => (
              <option key={value} value={value}>
                {typeLabels[value]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Priority">
          <select name="priority" defaultValue={issue?.priority ?? "normal"}>
            {priorities.map((value) => (
              <option key={value} value={value}>
                {priorityLabels[value]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="form-row">
        <Field label="Start date">
          <input
            name="startDate"
            type="date"
            max="9999-12-31"
            defaultValue={issue?.startDate ?? ""}
          />
        </Field>
        <Field label="Assignee">
          <select
            name="assignee"
            value={selectedAssignee}
            disabled={!assignees.isSuccess}
            onChange={(event) => setSelectedAssignee(event.target.value)}
          >
            <option value="">Unassigned</option>
            {assigned && !options.some(({ id }) => id === assigned.id) && (
              <option value={assigned.id}>{assigned.displayName}</option>
            )}
            {options.map(({ id, displayName }) => (
              <option key={id} value={id}>
                {displayName}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Due date">
          <input
            name="dueDate"
            type="date"
            max="9999-12-31"
            defaultValue={issue?.dueDate ?? ""}
          />
        </Field>
      </div>
      <ErrorNote error={assignees.error} />
    </>
  );
}

const issueFields = (form: FormData) => ({
  title: field(form, "title"),
  description: field(form, "description"),
  priority: field(form, "priority"),
  type: field(form, "type"),
  dueDate: field(form, "dueDate") || null,
  startDate: field(form, "startDate") || null,
  assigneeId: form.has("assignee")
    ? field(form, "assignee") || null
    : undefined,
});

function NewIssue({
  project,
  columns,
  status,
  session,
  onClose,
  onCreated,
}: {
  project: Project;
  columns: BoardColumn[];
  status: BoardStatus;
  session: Session;
  onClose: () => void;
  onCreated: (issue: Issue) => void;
}) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  return (
    <Dialog title="New issue" onClose={onClose}>
      <p className="dialog-intro">Add work to {project.name}.</p>
      <AsyncForm
        cancel={onClose}
        submitLabel="Create issue"
        onSubmit={async (form) => {
          const result = await api<Issue>(`/projects/${project.id}/issues`, {
            method: "POST",
            csrf: session.csrfToken,
            headers: { "Idempotency-Key": idempotencyKey },
            body: {
              ...issueFields(form),
              status: field(form, "status"),
              restrictToMe: form.has("restrictToMe") || undefined,
            },
          });
          onCreated(result);
        }}
      >
        <IssueFields projectId={project.id} session={session} />
        <Field label="Status">
          <select name="status" defaultValue={status}>
            {columns.map((column) => (
              <option key={column.id} value={column.id}>
                {column.name}
              </option>
            ))}
          </select>
        </Field>
        {project.role === "admin" && (
          <label>
            <input type="checkbox" name="restrictToMe" /> Restrict this issue to
            me
          </label>
        )}
      </AsyncForm>
    </Dialog>
  );
}

function BoardColumnEditor({
  project,
  session,
  column,
  onClose,
  onSaved,
}: {
  project: Project;
  session: Session;
  column?: BoardColumn;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <Dialog
      title={column ? "Rename column" : "Add board column"}
      onClose={onClose}
    >
      <p className="dialog-intro">
        {column
          ? "Choose a new name for this stage."
          : "Create a stage for work in this project."}
      </p>
      <AsyncForm
        cancel={onClose}
        submitLabel={column ? "Save name" : "Add column"}
        onSubmit={async (form) => {
          const name = field(form, "name");
          await api<BoardColumn>(
            column
              ? `/projects/${project.id}/board/columns/${column.id}`
              : `/projects/${project.id}/board/columns`,
            {
              method: column ? "PATCH" : "POST",
              csrf: session.csrfToken,
              body: column
                ? { name }
                : { name, category: field(form, "category") },
            },
          );
          onSaved();
        }}
      >
        <Field label="Column name">
          <input
            name="name"
            required
            maxLength={48}
            defaultValue={column?.name}
            placeholder="Planning"
          />
        </Field>
        {!column && (
          <Field label="Status category">
            <select name="category" defaultValue="todo">
              <option value="todo">To do</option>
              <option value="in_progress">In progress</option>
              <option value="done">Complete</option>
            </select>
          </Field>
        )}
      </AsyncForm>
    </Dialog>
  );
}

function IssueDetail({
  issueId,
  session,
  project,
  columns,
  editable,
  onClose,
  onChange,
  onTransition,
  busy,
  moveError,
  onOpen,
}: {
  issueId: string;
  session: Session;
  project: Project;
  columns: BoardColumn[];
  editable: boolean;
  onClose: () => void;
  onChange: (issue: Issue) => void;
  onTransition: (issue: Issue, status: BoardStatus) => void;
  busy: boolean;
  moveError: unknown;
  onOpen: (issueId: string) => void;
}) {
  const [editingVersion, setEditingVersion] = useState<number>();
  const [editingAccess, setEditingAccess] = useState(false);
  const query = useQuery({
    queryKey: ["issue", session.user.id, project.id, issueId],
    queryFn: async () => {
      const issue = await api<Issue>(`/issues/${issueId}`);
      if (issue.projectId !== project.id)
        throw new Error("This issue is unavailable in this project.");
      return issue;
    },
  });
  const issue = query.data;
  const canEdit = editable && !issue?.archivedAt;

  return (
    <Dialog
      title={query.isError ? "Issue" : (issue?.key ?? "Issue")}
      onClose={onClose}
      drawer
    >
      {query.isPending && <p role="status">Loading issue…</p>}
      <ErrorNote error={query.error} />
      {!query.isError && issue && (
        <>
          {editingAccess && canEdit && project.role === "admin" ? (
            <IssueAccessEditor
              issue={issue}
              session={session}
              close={() => setEditingAccess(false)}
              save={onChange}
            />
          ) : editingVersion && canEdit ? (
            <AsyncForm
              submitLabel="Save changes"
              cancel={() => setEditingVersion(undefined)}
              onSubmit={async (form) => {
                try {
                  const updated = await api<Issue>(`/issues/${issue.id}`, {
                    method: "PATCH",
                    csrf: session.csrfToken,
                    headers: { "If-Match": `"${editingVersion}"` },
                    body: issueFields(form),
                  });
                  onChange(updated);
                  setEditingVersion(undefined);
                } catch (error) {
                  if (error instanceof RequestError && error.status === 412)
                    await query.refetch();
                  throw error;
                }
              }}
            >
              <IssueFields
                issue={issue}
                projectId={project.id}
                session={session}
              />
            </AsyncForm>
          ) : (
            <>
              <div className="detail-heading">
                <span className="type-name">{typeLabels[issue.type]}</span>
                <h3>{issue.title}</h3>
                {issue.restricted && (
                  <span className="account-state">Restricted</span>
                )}
                {canEdit && (
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => setEditingVersion(issue.version)}
                  >
                    Edit issue
                  </button>
                )}
                {canEdit && project.role === "admin" && !issue.parentId && (
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => setEditingAccess(true)}
                  >
                    Issue access
                  </button>
                )}
              </div>
              {issue.archivedAt && <p>Archived issue</p>}
              <dl className="detail-properties">
                <div>
                  <dt>Status</dt>
                  <dd>
                    {canEdit ? (
                      <details
                        className="status-menu"
                        onKeyDown={dismissDisclosure}
                      >
                        <summary aria-label="Issue status">
                          <StatusPill value={issue.status} columns={columns} />
                          <ChevronDown size={15} aria-hidden="true" />
                        </summary>
                        <div className="status-options">
                          {columns
                            .filter((column) => column.id !== issue.status)
                            .map((column) => (
                              <button
                                key={column.id}
                                type="button"
                                className="utility-link"
                                disabled={busy}
                                onClick={(event) => {
                                  const menu =
                                    event.currentTarget.closest("details");
                                  if (menu) {
                                    menu.open = false;
                                    menu.querySelector("summary")?.focus();
                                  }
                                  onTransition(issue, column.id);
                                }}
                              >
                                <StatusPill
                                  value={column.id}
                                  columns={columns}
                                />
                              </button>
                            ))}
                        </div>
                      </details>
                    ) : (
                      <StatusPill value={issue.status} columns={columns} />
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Priority</dt>
                  <dd>
                    <PriorityLabel value={issue.priority} />
                  </dd>
                </div>
                <div>
                  <dt>Start date</dt>
                  <dd>
                    {issue.startDate ? printDate(issue.startDate) : "None"}
                  </dd>
                </div>
                <div>
                  <dt>Due date</dt>
                  <dd>{issue.dueDate ? printDate(issue.dueDate) : "None"}</dd>
                </div>
                <div>
                  <dt>Assignee</dt>
                  <dd>
                    {issue.assignee && (
                      <Avatar name={issue.assignee.displayName} />
                    )}
                    {issue.assignee?.displayName ?? "Unassigned"}
                  </dd>
                </div>
                <div>
                  <dt>Reporter</dt>
                  <dd>
                    <Avatar name={issue.reporter} />
                    {issue.reporter}
                  </dd>
                </div>
              </dl>
              <ErrorNote error={moveError} />
              <div className="detail-description">
                <h4>Description</h4>
                <p>{issue.description || "No description yet."}</p>
              </div>
              <IssueSprint issue={issue} project={project} session={session} />
              <IssueTools
                issue={issue}
                project={project}
                session={session}
                onOpen={onOpen}
              />
              <IssueComments
                issue={issue}
                session={session}
                editable={
                  !issue.archivedAt && hasProjectPermission(project, "comments")
                }
              />
              <IssueActivityLog issue={issue} session={session} />
              {editable && (
                <IssueLifecycleActions
                  issue={issue}
                  session={session}
                  onChange={onChange}
                  onOpen={onOpen}
                  reload={() => void query.refetch()}
                />
              )}
            </>
          )}
        </>
      )}
    </Dialog>
  );
}

export function Issues({
  project,
  session,
  search,
  update,
  creating,
  setCreating,
}: {
  project: Project;
  session: Session;
  search: Search;
  update: (change: Partial<Search>) => void;
  creating?: BoardStatus;
  setCreating: (value?: BoardStatus) => void;
}) {
  const [dragging, setDragging] = useState<Issue>();
  const [dropAt, setDropAt] = useState<BoardStatus>();
  const [columnEditor, setColumnEditor] = useState<BoardColumn | "new">();
  const [selection, setSelection] = useState<{
    scope: string;
    ids: string[];
  }>();
  const [bulk, setBulk] = useState<{ issues: Issue[]; archived: boolean }>();
  const [importing, setImporting] = useState(false);
  const client = useQueryClient();
  const columnsQuery = useQuery({
    queryKey: ["board-columns", session.user.id, project.id],
    queryFn: () => api<BoardColumn[]>(`/projects/${project.id}/board/columns`),
  });
  const columns = columnsQuery.data ?? [];
  const archiveView = search.view === "archive";
  const calendarView = search.view === "calendar";
  const ganttView = search.view === "gantt";
  const listView = search.view === "list" || archiveView;
  const calendarMonth = search.month ?? currentCalendarMonth();
  const filters = useMemo(() => {
    const { start, end } = calendarDates(calendarMonth);
    return {
      q: search.q,
      status: search.status,
      priority: search.priority,
      assignee: search.assignee,
      sprint: search.sprint,
      sort: search.sort,
      archived: archiveView ? "only" : undefined,
      dueFrom: calendarView ? start.toISOString().slice(0, 10) : undefined,
      dueTo: calendarView ? end.toISOString().slice(0, 10) : undefined,
    };
  }, [
    search.q,
    search.status,
    search.priority,
    search.assignee,
    search.sprint,
    search.sort,
    archiveView,
    calendarView,
    calendarMonth,
  ]);
  const issuePrefix = ["issues", session.user.id, project.id] as const;
  const queryKey = [...issuePrefix, filters];
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) {
    if (value) params.set(name, value);
  }
  const exportIssues = useMutation({
    mutationFn: () =>
      download(
        `/projects/${project.id}/issues.csv?${params}`,
        `${project.key}-issues.csv`,
      ),
  });
  const query = useInfiniteQuery({
    queryKey,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const pageParams = new URLSearchParams(params);
      if (pageParam) pageParams.set("cursor", pageParam);
      return api<Page<Issue>>(`/projects/${project.id}/issues?${pageParams}`);
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const activeFilters = Boolean(
    search.q ||
    search.status ||
    search.priority ||
    search.assignee ||
    search.sprint,
  );
  const accessDenied =
    query.error instanceof RequestError &&
    [401, 403, 404].includes(query.error.status);
  const editable = hasProjectPermission(project, "issues");
  const selectionScope = `${search.view ?? "board"}?${params}`;
  const canSelect = editable && !calendarView && !ganttView && !accessDenied;
  const selecting = canSelect && selection?.scope === selectionScope;
  const selectedIds = new Set(selecting ? selection.ids : []);
  const selectedIssues = items.filter((item) => selectedIds.has(item.id));
  const issueKey = (id: string) => ["issue", session.user.id, project.id, id];
  const save = (item: Issue) => {
    client.setQueryData(issueKey(item.id), item);
    client.setQueryData<InfiniteData<Page<Issue>>>(
      queryKey,
      (current) =>
        current && {
          ...current,
          pages: current.pages.map((page) => ({
            ...page,
            items: page.items.map((row) => (row.id === item.id ? item : row)),
          })),
        },
    );
    void client.invalidateQueries({ queryKey: issuePrefix });
  };
  const move = useMutation({
    mutationFn: ({ issue, to }: { issue: Issue; to: BoardStatus }) =>
      api<Issue>(`/issues/${issue.id}/transition`, {
        method: "POST",
        csrf: session.csrfToken,
        headers: { "If-Match": `"${issue.version}"` },
        body: { status: to },
      }),
    onMutate: async ({ issue, to }) => {
      await client.cancelQueries({ queryKey });
      await client.cancelQueries({ queryKey: issueKey(issue.id) });
      const previous = client.getQueryData<InfiniteData<Page<Issue>>>(queryKey);
      const detail = client.getQueryData<Issue>(issueKey(issue.id));
      if (previous)
        client.setQueryData<InfiniteData<Page<Issue>>>(queryKey, {
          ...previous,
          pages: previous.pages.map((page) => ({
            ...page,
            items: page.items.map((item) =>
              item.id === issue.id ? { ...item, status: to } : item,
            ),
          })),
        });
      if (detail)
        client.setQueryData(issueKey(issue.id), { ...detail, status: to });
      return { previous, detail };
    },
    onError: (_error, { issue }, previous) => {
      if (previous?.previous) client.setQueryData(queryKey, previous.previous);
      if (previous?.detail)
        client.setQueryData(issueKey(issue.id), previous.detail);
      void client.invalidateQueries({ queryKey: issueKey(issue.id) });
      void client.invalidateQueries({ queryKey: issuePrefix });
    },
    onSuccess: save,
  });
  const priorityChange = useMutation({
    mutationFn: ({ issue, priority }: { issue: Issue; priority: Priority }) =>
      api<Issue>(`/issues/${issue.id}`, {
        method: "PATCH",
        csrf: session.csrfToken,
        headers: { "If-Match": `"${issue.version}"` },
        body: { priority },
      }),
    onSuccess: save,
    onError: (_error, { issue }) => {
      void client.invalidateQueries({ queryKey: issueKey(issue.id) });
      void client.invalidateQueries({ queryKey: issuePrefix });
    },
  });
  const changingIssue = move.isPending || priorityChange.isPending;

  function finishDrag() {
    setDragging(undefined);
    setDropAt(undefined);
  }
  function transition(issue: Issue, to: BoardStatus) {
    if (editable && !changingIssue && issue.status !== to)
      move.mutate({ issue, to });
  }

  function selectionControl(item: Issue) {
    if (!selecting) return null;
    const checked = selectedIds.has(item.id);
    return (
      <input
        type="checkbox"
        className="issue-select"
        aria-label={`Select ${item.key}`}
        checked={checked}
        disabled={!checked && selectedIssues.length >= maxBulkIssues}
        onChange={(event) => {
          const ids = selectedIssues.map(({ id }) => id);
          setSelection({
            scope: selectionScope,
            ids: event.target.checked
              ? [...ids, item.id]
              : ids.filter((id) => id !== item.id),
          });
        }}
      />
    );
  }

  return (
    <>
      <div className="view-tools">
        <div className="filters">
          <label className="filter-control">
            <ListFilter size={16} aria-hidden="true" />
            <select
              aria-label="Filter by status"
              value={search.status ?? ""}
              onChange={(event) =>
                update({
                  status: (event.target.value || undefined) as
                    BoardStatus | undefined,
                })
              }
            >
              <option value="">All statuses</option>
              {columns.map((column) => (
                <option key={column.id} value={column.id}>
                  {column.name}
                </option>
              ))}
            </select>
          </label>
          <label className="filter-control">
            <Flag size={15} aria-hidden="true" />
            <select
              aria-label="Filter by priority"
              value={search.priority ?? ""}
              onChange={(event) =>
                update({
                  priority: (event.target.value || undefined) as
                    Priority | undefined,
                })
              }
            >
              <option value="">All priorities</option>
              {priorities.map((value) => (
                <option key={value} value={value}>
                  {priorityLabels[value]}
                </option>
              ))}
            </select>
          </label>
          <label className="filter-control">
            <select
              aria-label="Filter by assignee"
              value={search.assignee ?? ""}
              onChange={(event) =>
                update({ assignee: event.target.value || undefined })
              }
            >
              <option value="">All assignees</option>
              <option value={session.user.id}>Assigned to me</option>
              <option value="unassigned">Unassigned</option>
              {search.assignee &&
                search.assignee !== session.user.id &&
                search.assignee !== "unassigned" && (
                  <option value={search.assignee}>Selected assignee</option>
                )}
            </select>
          </label>
          {search.sprint && (
            <button
              className="button secondary"
              onClick={() => update({ sprint: undefined })}
            >
              {search.sprint === "backlog"
                ? "Backlog · show all issues"
                : "Sprint · show all issues"}
            </button>
          )}
          {activeFilters && (
            <button
              className="button text-button filter-clear"
              onClick={() =>
                update({
                  q: undefined,
                  status: undefined,
                  priority: undefined,
                  assignee: undefined,
                  sprint: undefined,
                })
              }
            >
              Clear filters
            </button>
          )}
        </div>
        {listView && (
          <label className="filter-control">
            <select
              aria-label="Group by"
              value={search.groupBy ?? ""}
              onChange={(event) =>
                update({
                  groupBy: issueGrouping.safeParse(event.target.value).data,
                })
              }
            >
              <option value="">No grouping</option>
              <option value="status">Group by status</option>
              <option value="priority">Group by priority</option>
              <option value="assignee">Group by assignee</option>
            </select>
          </label>
        )}
        <label className="filter-control sort-control">
          <select
            aria-label="Sort by"
            value={search.sort ?? "newest"}
            onChange={(event) =>
              update({
                sort: event.target.value === "oldest" ? "oldest" : undefined,
              })
            }
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </label>
        {hasProjectPermission(project, "exportIssues") && (
          <button
            className="button secondary"
            onClick={() => exportIssues.mutate()}
            disabled={exportIssues.isPending}
          >
            <DownloadIcon size={16} aria-hidden="true" />
            {exportIssues.isPending ? "Exporting…" : "Export CSV"}
          </button>
        )}
        {editable &&
          !archiveView &&
          !calendarView &&
          hasProjectPermission(project, "importIssues") && (
            <button
              type="button"
              className="button secondary"
              onClick={() => setImporting(true)}
            >
              Import CSV
            </button>
          )}
        {canSelect && (selecting || items.length > 0) && (
          <button
            type="button"
            className="button secondary"
            onClick={() =>
              setSelection(
                selecting ? undefined : { scope: selectionScope, ids: [] },
              )
            }
          >
            {selecting ? "Cancel selection" : "Select issues"}
          </button>
        )}
        {selecting && (
          <button
            type="button"
            className="button primary"
            disabled={!selectedIssues.length || changingIssue}
            onClick={() =>
              setBulk({ issues: selectedIssues, archived: archiveView })
            }
          >
            Review selection ({selectedIssues.length}/{maxBulkIssues})
          </button>
        )}
        {project.role === "admin" && !search.view && (
          <button
            className="button secondary"
            onClick={() => setColumnEditor("new")}
          >
            <Plus size={16} aria-hidden="true" /> Add column
          </button>
        )}
      </div>
      <div className="content-area">
        <ErrorNote error={exportIssues.error} />
        {!search.issue && <ErrorNote error={move.error} />}
        {columnsQuery.isPending ? (
          <p role="status" className="loading">
            Loading board columns…
          </p>
        ) : columnsQuery.isError ? (
          <ErrorNote error={columnsQuery.error} />
        ) : query.isPending ? (
          <p role="status" className="loading">
            Loading issues…
          </p>
        ) : accessDenied || (query.isError && !query.data) ? (
          <ErrorNote error={query.error} />
        ) : calendarView ? (
          <IssueCalendar
            month={calendarMonth}
            issues={items}
            onMonth={(month) => update({ month })}
            onOpen={(issue) => {
              move.reset();
              update({ issue });
            }}
          />
        ) : ganttView ? (
          <IssueGantt
            month={calendarMonth}
            issues={items}
            onMonth={(month) => update({ month })}
            onOpen={(issue) => {
              move.reset();
              update({ issue });
            }}
          />
        ) : items.length === 0 &&
          (activeFilters || search.view === "list" || archiveView) ? (
          <Empty
            icon={
              activeFilters ? <SearchX size={24} /> : <ListTodo size={24} />
            }
            title={
              activeFilters
                ? "No matching issues"
                : archiveView
                  ? "No archived issues"
                  : "No issues yet"
            }
          >
            <p>
              {activeFilters
                ? "Try changing your search or filters."
                : archiveView
                  ? "Archived issues appear here."
                  : "Issues in this project appear here."}
            </p>
            {!activeFilters && editable && !archiveView && (
              <button
                className="button secondary"
                onClick={() => setCreating("todo")}
              >
                <Plus size={16} />
                New issue
              </button>
            )}
          </Empty>
        ) : listView ? (
          groupIssues(items, search.groupBy, columns).map((group) => (
            <div className="issue-group" key={group.key}>
              {group.label && <h2>{group.label}</h2>}
              <DataTable
                label={group.label ? `Issues in ${group.label}` : "Issues"}
                columns={[
                  "Issue",
                  "Status",
                  "Priority",
                  "Assignee",
                  "Due date",
                ]}
              >
                {group.items.map((item) => {
                  const Icon = typeIcons[item.type];
                  return (
                    <tr role="row" key={item.id}>
                      <DataCell>
                        {selectionControl(item)}
                        <button
                          type="button"
                          className="table-issue"
                          onClick={() => {
                            move.reset();
                            update({ issue: item.id });
                          }}
                        >
                          <span className="issue-key">
                            <Icon
                              aria-label={typeLabels[item.type]}
                              size={16}
                            />
                            <bdi>{item.key}</bdi>
                          </span>
                          <span>{item.title}</span>
                        </button>
                      </DataCell>
                      <DataCell label="Status">
                        <StatusPill value={item.status} columns={columns} />
                      </DataCell>
                      <DataCell label="Priority">
                        <PriorityLabel value={item.priority} />
                      </DataCell>
                      <DataCell label="Assignee">
                        {item.assignee?.displayName ?? "Unassigned"}
                      </DataCell>
                      <DataCell label="Due date">
                        {item.dueDate ? (
                          <DueDate
                            date={item.dueDate}
                            done={
                              statusCategory(item.status, columns) === "done"
                            }
                          />
                        ) : (
                          "—"
                        )}
                      </DataCell>
                    </tr>
                  );
                })}
              </DataTable>
            </div>
          ))
        ) : (
          <div className="board-view">
            <nav className="board-jump" aria-label="Jump to column">
              {columns
                .filter(
                  (column) => !search.status || column.id === search.status,
                )
                .map((column) => (
                  <button
                    type="button"
                    className="button secondary"
                    key={column.id}
                    onClick={() => {
                      document
                        .getElementById(`board-column-${column.id}`)
                        ?.scrollIntoView({ block: "nearest", inline: "start" });
                    }}
                  >
                    {column.name}
                  </button>
                ))}
            </nav>
            <div
              className="board"
              role="region"
              tabIndex={0}
              aria-label="Issue board"
            >
              {columns
                .filter(
                  (status) => !search.status || status.id === search.status,
                )
                .map((status) => {
                  const column = items.filter(
                    (item) => item.status === status.id,
                  );
                  const Icon = statusIcons[status.category];
                  return (
                    <section
                      key={status.id}
                      id={`board-column-${status.id}`}
                      aria-label={status.name}
                      className={`board-column ${status.category} ${dropAt === status.id ? "drop-target" : ""}`}
                      onDragOver={(event) => {
                        if (
                          dragging &&
                          dragging.status !== status.id &&
                          !search.status &&
                          !changingIssue
                        ) {
                          event.preventDefault();
                          event.dataTransfer.dropEffect = "move";
                          setDropAt(status.id);
                        }
                      }}
                      onDragLeave={(event) => {
                        if (
                          !event.currentTarget.contains(
                            event.relatedTarget as Node | null,
                          )
                        )
                          setDropAt(undefined);
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        if (dragging) transition(dragging, status.id);
                        finishDrag();
                      }}
                    >
                      <header className="column-header">
                        <Icon size={18} aria-hidden="true" />
                        <h2>{status.name}</h2>
                        {project.role === "admin" && (
                          <button
                            className="icon-button"
                            aria-label={`Rename ${status.name} column`}
                            onClick={() => setColumnEditor(status)}
                          >
                            <Pencil size={15} aria-hidden="true" />
                          </button>
                        )}
                        <span
                          className="column-count"
                          aria-label={`${column.length} loaded issues`}
                        >
                          {column.length}
                        </span>
                        {editable && (
                          <button
                            className="icon-button"
                            aria-label={`Add issue to ${status.name}`}
                            onClick={() => setCreating(status.id)}
                          >
                            <Plus size={17} />
                          </button>
                        )}
                      </header>
                      <div className="column-body">
                        {column.map((item) => (
                          <IssueCard
                            key={item.id}
                            item={item}
                            columns={columns}
                            selection={selectionControl(item)}
                            onPriorityChange={
                              editable && !selecting
                                ? (priority) =>
                                    priorityChange.mutate({
                                      issue: item,
                                      priority,
                                    })
                                : undefined
                            }
                            priorityBusy={changingIssue}
                            priorityError={
                              priorityChange.variables?.issue.id === item.id
                                ? priorityChange.error
                                : undefined
                            }
                            onMove={
                              editable && !changingIssue && !selecting
                                ? (to) => transition(item, to)
                                : undefined
                            }
                            onOpen={() => {
                              move.reset();
                              update({ issue: item.id });
                            }}
                            onDragEnd={finishDrag}
                            onDragStart={
                              editable &&
                              !changingIssue &&
                              !search.status &&
                              !selecting
                                ? (event) => {
                                    setDragging(item);
                                    event.dataTransfer.effectAllowed = "move";
                                    event.dataTransfer.setData(
                                      "text/plain",
                                      item.key,
                                    );
                                  }
                                : undefined
                            }
                          />
                        ))}
                        {!column.length && (
                          <p className="column-empty">
                            <CircleEllipsis size={19} aria-hidden="true" />
                            No issues
                          </p>
                        )}
                      </div>
                    </section>
                  );
                })}
            </div>
          </div>
        )}
        {!accessDenied && query.isError && query.data && (
          <ErrorNote error={query.error} />
        )}
        {!accessDenied && query.hasNextPage && (
          <div className="pagination">
            <button
              className="button secondary"
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              {query.isFetchingNextPage ? "Loading…" : "Load more issues"}
            </button>
          </div>
        )}
        {move.isSuccess && (
          <p className="sr-only" role="status">
            {move.data.key} moved to {statusName(move.data.status, columns)}.
          </p>
        )}
        {priorityChange.isSuccess && (
          <p className="sr-only" role="status">
            {priorityChange.data.key} priority set to{" "}
            {priorityLabels[priorityChange.data.priority]}.
          </p>
        )}
      </div>
      {creating && editable && !accessDenied && !archiveView && (
        <NewIssue
          project={project}
          columns={columns}
          session={session}
          status={creating}
          onClose={() => setCreating()}
          onCreated={(item) => {
            save(item);
            setCreating();
            update({ issue: item.id });
          }}
        />
      )}
      {search.issue && !accessDenied && (
        <IssueDetail
          key={search.issue}
          issueId={search.issue}
          session={session}
          project={project}
          columns={columns}
          editable={editable}
          onClose={() => {
            move.reset();
            update({ issue: undefined });
          }}
          onChange={save}
          onOpen={(id) => {
            move.reset();
            update({ issue: id });
          }}
          onTransition={transition}
          busy={changingIssue}
          moveError={move.error}
        />
      )}
      {columnEditor && project.role === "admin" && (
        <BoardColumnEditor
          project={project}
          session={session}
          column={columnEditor === "new" ? undefined : columnEditor}
          onClose={() => setColumnEditor(undefined)}
          onSaved={() => {
            void client.invalidateQueries({
              queryKey: ["board-columns", session.user.id, project.id],
            });
            setColumnEditor(undefined);
          }}
        />
      )}
      {bulk && (
        <BulkIssueDialog
          {...{ project, session, columns }}
          issues={bulk.issues}
          archived={bulk.archived}
          close={() => setBulk(undefined)}
          onComplete={async (ids) => {
            setSelection(undefined);
            await Promise.all([
              client.invalidateQueries({ queryKey: issuePrefix }),
              ...ids.map((id) =>
                client.invalidateQueries({ queryKey: issueKey(id) }),
              ),
            ]);
          }}
        />
      )}
      {importing && (
        <CsvImport
          projectId={project.id}
          session={session}
          close={() => setImporting(false)}
          refresh={() => client.invalidateQueries({ queryKey: issuePrefix })}
        />
      )}
    </>
  );
}
