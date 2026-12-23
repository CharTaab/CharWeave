import { z } from "zod";

export const uuid = z.uuid();
export const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9._-]{2,31}$/);
export const password = z
  .string()
  .min(12)
  .max(256)
  .refine(
    (value) => !value.includes("\0"),
    "Use a password without null characters.",
  );
const title = z
  .string()
  .trim()
  .min(1)
  .max(180)
  .refine((value) => !value.includes("\0"));
const slug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(48);
export const status = z.enum(["todo", "in_progress", "done"]);
export const statusId = z.union([status, z.uuid()]);
export const statusCategory = z.enum(["todo", "in_progress", "done"]);
export const priority = z.enum(["urgent", "high", "normal", "low"]);
export const issueType = z.enum(["task", "bug", "story"]);
export const projectRole = z.enum(["admin", "contributor", "viewer"]);
export const projectPermissions = {
  issues: "Create, edit, and move issues",
  comments: "Post comments",
  checklists: "Change checklists",
  attachments: "Upload attachments",
  sprintScope: "Plan sprint issues",
  sprints: "Manage sprints",
  automation: "Manage automation",
  sharedViews: "Manage shared project views",
  exportIssues: "Export project issues to CSV",
  importIssues: "Import project issues from CSV",
  reports: "Read agile reports",
} as const;
export type ProjectPermission = keyof typeof projectPermissions;
const permissionNames = Object.keys(projectPermissions) as ProjectPermission[];
export function hasProjectPermission(
  project: { role: ProjectRole; permissions?: ProjectPermission[] },
  permission: ProjectPermission,
) {
  return (
    project.role === "admin" ||
    (project.role === "contributor"
      ? permission !== "sprints" &&
        permission !== "automation" &&
        permission !== "sharedViews" &&
        permission !== "exportIssues" &&
        permission !== "importIssues"
      : Boolean(project.permissions?.includes(permission)))
  );
}
export const issueOrder = z.enum(["newest", "oldest"]);
export const mfaCode = z
  .string()
  .trim()
  .regex(/^(?:[0-9]{6}|[0-9a-fA-F]{24})$/);
export const mfaEnrollInput = z.strictObject({
  password: z.string().min(1).max(256),
});
export const mfaDisableInput = mfaEnrollInput.extend({ code: mfaCode });
export const mfaVerifyInput = z.strictObject({
  code: z
    .string()
    .trim()
    .regex(/^[0-9]{6}$/),
});
export const loginInput = z.strictObject({
  username,
  password: z.string().min(1).max(256),
  code: mfaCode.optional(),
});
export const passwordInput = z.strictObject({
  currentPassword: z.string().min(1).max(256),
  newPassword: password,
});
const identityFields = {
  username,
  email: z.email().trim().max(254).toLowerCase(),
  displayName: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .refine((value) => !value.includes("\0")),
};
export const userInput = z.strictObject({
  ...identityFields,
  password,
  activate: z.boolean().default(true),
});
export const accountQuery = z.strictObject({
  q: z
    .string()
    .trim()
    .max(254)
    .refine((value) => !value.includes("\0"))
    .default(""),
});
export const editAccountInput = z
  .strictObject(identityFields)
  .partial()
  .refine((value) => Object.keys(value).length > 0);
export const auditReason = z
  .string()
  .trim()
  .min(3)
  .max(500)
  .refine((value) => !value.includes("\0"));
export const accountActionInput = z.strictObject({ reason: auditReason });
export const resetAccountInput = accountActionInput.extend({ password });
export const accountStates = z.enum([
  "provisioned",
  "active",
  "suspended",
  "archived",
]);
export type AccountState = z.infer<typeof accountStates>;
export type EditAccount = z.infer<typeof editAccountInput>;
export const teamInput = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .refine((value) => !value.includes("\0")),
});
export const teamMemberInput = z.strictObject({
  username,
  role: z.enum(["lead", "member"]),
});
export type TeamRole = z.infer<typeof teamMemberInput>["role"];
export type Team = { id: string; name: string };
export type TeamDetails = Team & { members: Member[] };

export const workspaceInput = z.strictObject({ name: title, slug });
export const workspaceMemberInput = z.strictObject({ username });
export const projectInput = z.strictObject({
  name: title,
  key: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9]{1,9}$/),
  description: z
    .string()
    .trim()
    .max(500)
    .refine((value) => !value.includes("\0"))
    .default(""),
});
export const projectMemberInput = z.strictObject({
  username,
  role: z.union([projectRole, uuid]),
});
export const createBoardColumnInput = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(48)
    .refine((value) => !value.includes("\0")),
  category: statusCategory.default("todo"),
});
export const renameBoardColumnInput = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(48)
    .refine((value) => !value.includes("\0")),
});
const issueFields = {
  title,
  assigneeId: uuid.nullable(),
  description: z
    .string()
    .trim()
    .max(12000)
    .refine((value) => !value.includes("\0")),
  priority,
  type: issueType,
  startDate: z.iso
    .date()
    .refine((value) => !value.startsWith("0000-"))
    .nullable(),
  dueDate: z.iso
    .date()
    .refine((value) => !value.startsWith("0000-"))
    .nullable(),
};
export const createIssueInput = z.strictObject({
  title,
  parentId: uuid.optional(),
  assigneeId: issueFields.assigneeId.optional(),
  description: issueFields.description.default(""),
  priority: priority.default("normal"),
  type: issueType.default("task"),
  startDate: issueFields.startDate.optional(),
  dueDate: issueFields.dueDate.default(null),
  status: statusId.default("todo"),
});
export const editIssueInput = z
  .strictObject(issueFields)
  .partial()
  .refine((value) => Object.keys(value).length > 0);
export const transitionInput = z.strictObject({ status: statusId });
export const issueArchiveInput = z.strictObject({ archived: z.boolean() });
export const issueAccessInput = z
  .strictObject({
    restricted: z.boolean(),
    readers: z
      .array(uuid)
      .max(100)
      .transform((ids) => [...new Set(ids.map((id) => id.toLowerCase()))]),
  })
  .refine(({ restricted, readers }) =>
    restricted ? readers.length > 0 : readers.length === 0,
  );
export type IssueAccessInput = z.infer<typeof issueAccessInput>;
export type IssueAccess = IssueAccessInput & {
  members: (IssueAssignee & { username: string })[];
};
export const csvImportLimit = 24000;
export const csvImportInput = z
  .strictObject({
    csv: z.string().min(1).max(csvImportLimit),
    commit: z.boolean(),
    approved: z.array(z.number().int().min(2).max(101)).max(100).optional(),
  })
  .refine(({ commit, approved }) =>
    commit ? Boolean(approved?.length) : approved === undefined,
  );
export type CsvImportRow = {
  row: number;
  title: string;
  status: "ready" | "invalid" | "existing" | "imported";
  message?: string;
};
export type CsvImportResult = { rows: CsvImportRow[]; ignored: string[] };
export const agileReportQuery = z.strictObject({ sprint: uuid.optional() });
export type FlowDay = {
  day: string;
  todo: number;
  inProgress: number;
  done: number;
};
export type SprintVelocity = {
  id: string;
  name: string;
  committed: number;
  finished: number;
};
export type AgileReport = {
  trackingSince: string;
  flow: FlowDay[];
  velocity: SprintVelocity[];
  cycleTime: { samples: number; medianHours: number | null };
  sprint: {
    id: string;
    name: string;
    committed: number;
    finished: number;
    flow: FlowDay[];
  } | null;
};
export const notificationKind = z.enum([
  "assignment",
  "mention",
  "due",
  "sprint",
]);
export type NotificationKind = z.infer<typeof notificationKind>;
export const notificationPreferencesInput = z.strictObject({
  disabled: z
    .array(notificationKind)
    .max(notificationKind.options.length)
    .transform((items) => [...new Set(items)]),
});
export const notificationId = z
  .string()
  .regex(/^[1-9][0-9]{0,18}$/)
  .refine(
    (value) =>
      /^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n,
  );
export const notificationQuery = z.strictObject({
  cursor: notificationId.optional(),
});
export type IssueNotification = {
  id: string;
  kind: NotificationKind;
  projectId: string;
  issueId: string;
  key: string;
  title: string;
  readAt: string | null;
  createdAt: string;
};
export const maxBulkIssues = 50;
export const issueBulkInput = z.strictObject({
  items: z
    .array(
      z.strictObject({
        id: uuid.transform((id) => id.toLowerCase()),
        version: z.number().int().min(1).max(2147483647),
      }),
    )
    .min(1)
    .max(maxBulkIssues)
    .refine(
      (items) => new Set(items.map(({ id }) => id)).size === items.length,
    ),
  action: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("status"), value: statusId }),
    z.strictObject({ type: z.literal("priority"), value: priority }),
    z.strictObject({
      type: z.literal("assignee"),
      value: issueFields.assigneeId,
    }),
    z.strictObject({ type: z.literal("archive"), value: z.boolean() }),
  ]),
});
export type IssueBulkInput = z.infer<typeof issueBulkInput>;
export type IssueBulkResult = { id: string } & (
  | { outcome: "ready" | "updated" | "unchanged" }
  | { outcome: "blocked"; code: string; message: string }
);
const dueDateFilter = issueFields.dueDate.unwrap().optional();
const issueFilter = z.strictObject({
  q: z
    .string()
    .trim()
    .max(120)
    .refine((value) => !value.includes("\0"))
    .default(""),
  status: statusId.optional(),
  priority: priority.optional(),
  sprint: z.union([uuid, z.literal("backlog")]).optional(),
  archived: z.literal("only").optional(),
  dueFrom: dueDateFilter,
  dueTo: dueDateFilter,
  assignee: z.union([uuid, z.literal("unassigned")]).optional(),
  sort: issueOrder.default("newest"),
});
const inDateOrder = ({ dueFrom, dueTo }: z.infer<typeof issueFilter>) =>
  !dueFrom || !dueTo || dueFrom <= dueTo;
export const issueExportQuery = issueFilter.refine(inDateOrder, {
  path: ["dueTo"],
});
export const issueQuery = issueFilter
  .extend({
    cursor: z
      .string()
      .regex(/^[\w-]{1,150}$/)
      .optional(),
  })
  .refine(inDateOrder, { path: ["dueTo"] });
export const issueActivityQuery = z.strictObject({
  cursor: z
    .string()
    .regex(/^[1-9][0-9]{0,9}$/)
    .transform(Number)
    .pipe(z.number().max(2147483647))
    .optional(),
});
export const issueCommentInput = z.strictObject({
  requestKey: uuid,
  body: z
    .string()
    .trim()
    .min(1)
    .max(4000)
    .refine((value) => !value.includes("\0")),
});
export type CreateIssueComment = z.infer<typeof issueCommentInput>;
export const issueCommentQuery = z.strictObject({
  cursor: z
    .string()
    .regex(/^[1-9][0-9]{0,17}$/)
    .optional(),
});
export type IssueQuery = z.infer<typeof issueQuery>;
export const issueGrouping = z.enum(["status", "priority", "assignee"]);
export const savedViewSettings = z.strictObject({
  view: z.enum(["list", "calendar", "gantt", "archive"]).optional(),
  month: z
    .string()
    .regex(/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
  q: issueFilter.shape.q.unwrap().optional(),
  status: statusId.optional(),
  priority: priority.optional(),
  assignee: z
    .union([uuid, z.literal("unassigned"), z.literal("me")])
    .optional(),
  sprint: z.union([uuid, z.literal("backlog")]).optional(),
  sort: z.literal("oldest").optional(),
  groupBy: issueGrouping.optional(),
});
export type SavedViewSettings = z.infer<typeof savedViewSettings>;
export const savedViewInput = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .refine((value) => !value.includes("\0")),
  visibility: z.enum(["personal", "project"]),
  settings: savedViewSettings,
});
export type SavedViewInput = z.infer<typeof savedViewInput>;
export const savedViewUpdate = savedViewInput.omit({ visibility: true });
export type SavedView = SavedViewInput & {
  id: string;
  pinned: boolean;
  editable: boolean;
};
export const savedViewPinInput = z.strictObject({ pinned: z.boolean() });
export type CreateIssue = z.infer<typeof createIssueInput>;
export type EditIssue = z.infer<typeof editIssueInput>;

export const statuses = status.options;
export const statusLabels = {
  todo: "To do",
  in_progress: "In progress",
  done: "Done",
} satisfies Record<Status, string>;
export const priorities = priority.options;
export const priorityLabels = {
  urgent: "Urgent",
  high: "High",
  normal: "Normal",
  low: "Low",
} satisfies Record<Priority, string>;
export const issueTypes = issueType.options;
export const typeLabels = {
  task: "Task",
  bug: "Bug",
  story: "Story",
} satisfies Record<IssueType, string>;

export type Status = z.infer<typeof status>;
export type BoardStatus = z.infer<typeof statusId>;
export type StatusCategory = z.infer<typeof statusCategory>;
export type BoardColumn = {
  id: BoardStatus;
  name: string;
  category: StatusCategory;
  position: number;
};
export type Priority = z.infer<typeof priority>;
export type IssueType = z.infer<typeof issueType>;
export type ProjectRole = z.infer<typeof projectRole>;
export type User = {
  id: string;
  username: string;
  displayName: string;
  isAdmin: boolean;
  mustChangePassword: boolean;
};
export type Session = {
  user: User;
  csrfToken: string;
  mfaEnabled: boolean;
};
export type MfaEnrollment = { secret: string };
export type MfaConfirmation = { session: Session; recoveryCodes: string[] };
export type Workspace = {
  id: string;
  name: string;
  slug: string;
  role: "admin" | "member";
};
export type Project = {
  id: string;
  workspaceId: string;
  name: string;
  key: string;
  description: string;
  role: ProjectRole;
  permissions?: ProjectPermission[];
};
export type Issue = {
  id: string;
  projectId: string;
  restricted: boolean;
  key: string;
  number: number;
  title: string;
  description: string;
  status: BoardStatus;
  priority: Priority;
  type: IssueType;
  startDate: string | null;
  dueDate: string | null;
  reporter: string;
  assignee: IssueAssignee | null;
  parentId: string | null;
  sprintId: string | null;
  archivedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
};
export type IssueActivity = {
  version: number;
  type: string;
  actor: string;
  occurredAt: string;
};
const shortText = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine((value) => !value.includes("\0"));
export const customRoleInput = z.strictObject({
  name: shortText.refine(
    (value) =>
      !Object.keys(projectRole.enum).some(
        (role) => role === value.toLowerCase(),
      ) && value.toLowerCase() !== "administrator",
  ),
  permissions: z
    .array(z.enum(permissionNames))
    .max(permissionNames.length)
    .refine((values) => new Set(values).size === values.length),
});
export type CustomRoleInput = z.infer<typeof customRoleInput>;
export type CustomRole = CustomRoleInput & { id: string };
export const checklistInput = z.strictObject({ name: shortText });
export const checklistItemInput = z.strictObject({
  title: title.refine((value) => !value.includes("\0")),
});
export const checklistItemUpdate = z.strictObject({ done: z.boolean() });
export type ChecklistItem = { id: string; title: string; done: boolean };
export type Checklist = { id: string; name: string; items: ChecklistItem[] };
export const attachmentMaxBytes = 1024 * 1024;
export const attachmentInput = z.strictObject({
  name: shortText,
  content: z
    .string()
    .min(4)
    .max(4 * Math.ceil(attachmentMaxBytes / 3))
    .regex(/^[A-Za-z0-9+/]+={0,2}$/),
});
export type Attachment = {
  id: string;
  name: string;
  size: number;
  uploaderId: string;
  createdAt: string;
};
export const sprintInput = z
  .strictObject({
    name: shortText,
    goal: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .refine((value) => !value.includes("\0")),
    startDate: issueFields.dueDate.unwrap(),
    endDate: issueFields.dueDate.unwrap(),
  })
  .refine(({ startDate, endDate }) => startDate <= endDate);
export const sprintState = z.enum([
  "draft",
  "active",
  "completed",
  "cancelled",
]);
export const sprintTransitionInput = z
  .strictObject({
    state: z.enum(["active", "completed", "cancelled"]),
    reason: shortText.optional(),
  })
  .refine((value) => value.state !== "cancelled" || Boolean(value.reason));
export const sprintAssignmentInput = z.strictObject({
  sprintId: uuid.nullable(),
});
export type SprintInput = z.infer<typeof sprintInput>;
export type Sprint = SprintInput & {
  id: string;
  state: z.infer<typeof sprintState>;
  startedAt: string | null;
  closedAt: string | null;
  closeReason: string | null;
};
export type SprintHistory = {
  id: string;
  event: string;
  createdAt: string;
  issues: { id: string; key: string; title: string; done: boolean }[];
};
export const automationInput = z.strictObject({
  name: shortText,
  trigger: z.enum(["issue.created", "issue.moved"]),
  issueType: issueType.optional(),
  status: statusId.optional(),
  action: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("priority"), value: priority }),
    z.strictObject({ type: z.literal("status"), value: statusId }),
  ]),
});
export type AutomationInput = z.infer<typeof automationInput>;
export type AutomationRule = AutomationInput & {
  id: string;
  enabled: boolean;
  ownerId: string;
};
export type AutomationRun = {
  id: string;
  ruleName: string;
  issueKey: string;
  outcome: "applied" | "skipped";
  createdAt: string;
};
export type IssueAssignee = { id: string; displayName: string };
export type IssueComment = {
  id: string;
  author: string;
  body: string;
  createdAt: string;
};
export type Page<T> = { items: T[]; nextCursor: string | null };
export type Member = {
  id: string;
  username: string;
  displayName: string;
  role: string;
};
export type Account = User & {
  email: string;
  state: AccountState;
  revision: number;
  mfaEnabled: boolean;
};
export type AccountAccess = {
  state: AccountState;
  passwordChangeRequired: boolean;
  workspaceGrants: { id: string; name: string; role: Workspace["role"] }[];
  projectGrants: {
    id: string;
    name: string;
    key: string;
    role: ProjectRole;
    customRoleName: string | null;
  }[];
};
export type AuditEvent = {
  id: string;
  action: string;
  actor: string | null;
  source: string;
  reason: string | null;
  createdAt: string;
};

export const mcpScopes = {
  project_read: "Read project details",
  board_read: "Read board columns",
  issues_read: "Search, list, and read issues",
  issue_create: "Create issues (single or batch)",
  issue_edit: "Edit issue fields",
  issue_move: "Move issues between columns",
  column_add: "Add board columns",
  column_rename: "Rename board columns",
  members_read: "Read project members",
} as const;

export type McpScope = keyof typeof mcpScopes;
const mcScope = z.enum(Object.keys(mcpScopes) as [McpScope, ...McpScope[]]);

export function mcpScopesForRole(
  role: ProjectRole,
  permissions?: ProjectPermission[],
): McpScope[] {
  const read = ["project_read", "board_read", "issues_read"] as const;
  if (!hasProjectPermission({ role, permissions }, "issues")) return [...read];
  const contribute = [
    ...read,
    "issue_create",
    "issue_edit",
    "issue_move",
  ] as const;
  if (role !== "admin") return [...contribute];
  return [...contribute, "column_add", "column_rename", "members_read"];
}

export const mcpConnectionInput = z.strictObject({
  projectId: uuid,
  label: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .refine((value) => !value.includes("\0")),
  scopes: z
    .array(mcScope)
    .min(1)
    .max(Object.keys(mcpScopes).length)
    .refine((scopes) => new Set(scopes).size === scopes.length),
  days: z.union([z.literal(1), z.literal(7), z.literal(30)]).default(7),
});
export type McpConnectionInput = z.infer<typeof mcpConnectionInput>;
export type McpConnection = {
  id: string;
  projectId: string;
  label: string;
  scopes: McpScope[];
  expiresAt: string;
};
