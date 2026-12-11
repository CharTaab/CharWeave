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
const title = z.string().trim().min(1).max(180);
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
  description: z.string().trim().max(500).default(""),
});
export const projectMemberInput = z.strictObject({
  username,
  role: projectRole,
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
  description: z.string().trim().max(12000),
  priority,
  type: issueType,
  dueDate: z.iso
    .date()
    .refine((value) => !value.startsWith("0000-"))
    .nullable(),
};
export const createIssueInput = z.strictObject({
  title,
  assigneeId: issueFields.assigneeId.optional(),
  description: issueFields.description.default(""),
  priority: priority.default("normal"),
  type: issueType.default("task"),
  dueDate: issueFields.dueDate.default(null),
  status: statusId.default("todo"),
});
export const editIssueInput = z
  .strictObject(issueFields)
  .partial()
  .refine((value) => Object.keys(value).length > 0);
export const transitionInput = z.strictObject({ status: statusId });
export const issueQuery = z.strictObject({
  q: z.string().trim().max(120).default(""),
  status: statusId.optional(),
  priority: priority.optional(),
  assignee: z.union([uuid, z.literal("unassigned")]).optional(),
  sort: issueOrder.default("newest"),
  cursor: z
    .string()
    .regex(/^[\w-]{1,150}$/)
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
};
export type Issue = {
  id: string;
  projectId: string;
  key: string;
  number: number;
  title: string;
  description: string;
  status: BoardStatus;
  priority: Priority;
  type: IssueType;
  dueDate: string | null;
  reporter: string;
  assignee: IssueAssignee | null;
  version: number;
  createdAt: string;
  updatedAt: string;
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
  projectGrants: { id: string; name: string; key: string; role: ProjectRole }[];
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
  issue_create: "Create issues",
  issue_edit: "Edit issue fields",
  issue_move: "Move issues between columns",
  column_add: "Add board columns",
  column_rename: "Rename board columns",
  members_read: "Read project members",
} as const;

export type McpScope = keyof typeof mcpScopes;
const mcScope = z.enum(Object.keys(mcpScopes) as [McpScope, ...McpScope[]]);

export function mcpScopesForRole(role: ProjectRole): McpScope[] {
  const read = ["project_read", "board_read", "issues_read"] as const;
  if (role === "viewer") return [...read];
  const contribute = [
    ...read,
    "issue_create",
    "issue_edit",
    "issue_move",
  ] as const;
  if (role === "contributor") return [...contribute];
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
