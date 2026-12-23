import { Injectable } from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";
import { one, rows, sql } from "@charweave/db";
import { hasProjectPermission, projectRole } from "@charweave/contracts";
import type { Executor } from "@charweave/db";
import type {
  CreateIssue,
  CreateIssueComment,
  CsvImportResult,
  BoardColumn,
  BoardStatus,
  EditIssue,
  Issue,
  IssueAccess,
  IssueAccessInput,
  IssueActivity,
  IssueAssignee,
  IssueBulkInput,
  IssueBulkResult,
  IssueComment,
  IssueQuery,
  Member,
  Page,
  Project,
  StatusCategory,
  Team,
  TeamDetails,
  TeamRole,
  User,
  Workspace,
} from "@charweave/contracts";
import { audit } from "./accounts.js";
import { ApiError, conflict, forbidden, notFound } from "./http.js";
import { Store } from "./store.js";
import { runIssueAutomation } from "./automation.js";
import {
  assertIssueVisible,
  issueRestricted,
  issueVisible,
} from "./issue-access.js";
import { notifyAssignee, notifyMentions } from "./notifications.js";
import { parseIssueCsv } from "./csv-import.js";

const pageSize = 60;
const defaultColumns = [
  { id: "todo", name: "To do", category: "todo", position: 0 },
  {
    id: "in_progress",
    name: "In progress",
    category: "in_progress",
    position: 1,
  },
  { id: "done", name: "Done", category: "done", position: 2 },
] as const;
const projectColumns = sql`p.id, p.workspace_id AS "workspaceId", p.name, p.key, p.description, m.role,
  ARRAY(SELECT unnest(cr.permissions) FROM project_roles cr WHERE cr.id = m.custom_role_id) AS permissions`;
const issueColumns = sql`i.id, i.project_id AS "projectId", p.key || '-' || i.number AS key,
  ${issueRestricted} AS restricted,
  i.number, i.title, i.description, i.status, i.priority, i.type,
  i.start_date::text AS "startDate", i.due_date::text AS "dueDate",
  u.display_name AS reporter,
  i.parent_id AS "parentId", i.sprint_id AS "sprintId",
  i.archived_at AS "archivedAt",
  CASE WHEN a.id IS NOT NULL THEN json_build_object('id', a.id, 'displayName', a.display_name) END AS assignee,
  i.version, i.created_at AS "createdAt", i.updated_at AS "updatedAt"`;
const issueSource = sql`FROM issues i JOIN projects p ON p.id = i.project_id
  JOIN users u ON u.id = i.reporter_id LEFT JOIN users a ON a.id = i.assignee_id`;
function issueConditions(
  id: string,
  userId: string,
  query: Omit<IssueQuery, "cursor">,
) {
  return [
    sql`i.project_id = ${id}`,
    issueVisible(userId),
    query.archived === "only"
      ? sql`i.archived_at IS NOT NULL`
      : sql`i.archived_at IS NULL`,
    query.dueFrom ? sql`i.due_date >= ${query.dueFrom}::date` : sql`true`,
    query.dueTo ? sql`i.due_date <= ${query.dueTo}::date` : sql`true`,
    query.status ? sql`i.status = ${query.status}` : sql`true`,
    query.priority ? sql`i.priority = ${query.priority}` : sql`true`,
    query.sprint === "backlog"
      ? sql`i.sprint_id IS NULL`
      : query.sprint
        ? sql`i.sprint_id = ${query.sprint}`
        : sql`true`,
    query.assignee === "unassigned"
      ? sql`i.assignee_id IS NULL`
      : query.assignee
        ? sql`i.assignee_id = ${query.assignee}`
        : sql`true`,
    query.q
      ? sql`(strpos(lower(i.title), lower(${query.q})) > 0 OR
          strpos(lower(p.key || '-' || i.number), lower(${query.q})) > 0)`
      : sql`true`,
  ];
}
const commentColumns = sql`c.id::text, u.display_name AS author, c.body, c.created_at AS "createdAt"`;
const assignableMembers = sql`FROM project_members m JOIN users u ON u.id = m.user_id
  WHERE u.state = 'active' AND (m.role IN ('admin', 'contributor') OR EXISTS (
    SELECT 1 FROM project_roles r WHERE r.id = m.custom_role_id AND 'issues' = ANY(r.permissions)))`;

type Scope = { user: User; requestId: string };
type IssueEdit = EditIssue | { status: BoardStatus };
const digest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("base64url");

async function workspaceAccess(db: Executor, workspaceId: string, user: User) {
  const workspace = await one<Workspace>(
    db,
    sql`SELECT w.id, w.name, w.slug, m.role
    FROM workspaces w JOIN workspace_members m ON m.workspace_id = w.id
    WHERE w.id = ${workspaceId} AND m.user_id = ${user.id}`,
  );
  if (!workspace) throw notFound();
  return workspace;
}

async function projectAccess(db: Executor, projectId: string, user: User) {
  const project = await one<Project>(
    db,
    sql`SELECT ${projectColumns}
    FROM projects p JOIN project_members m ON m.project_id = p.id
    WHERE p.id = ${projectId} AND m.user_id = ${user.id}`,
  );
  if (!project) throw notFound();
  return project;
}

async function getIssue(db: Executor, issueId: string, userId: string) {
  const issue = await one<Issue>(
    db,
    sql`SELECT ${issueColumns} ${issueSource} WHERE i.id = ${issueId} AND ${issueVisible(userId)}`,
  );
  if (!issue) throw notFound();
  return issue;
}

function requireCurrentVersion(issue: Issue, version: number) {
  if (version !== issue.version)
    throw new ApiError(
      "STALE_VERSION",
      "This issue has changed. Reload it before retrying.",
      412,
    );
}

function requireActiveIssue(issue: Pick<Issue, "archivedAt">) {
  if (issue.archivedAt)
    throw conflict("Restore the issue before making changes.");
}

async function requireAssignee(
  db: Executor,
  projectId: string,
  assigneeId: string,
) {
  const member = await one(
    db,
    sql`SELECT u.id ${assignableMembers} AND m.project_id = ${projectId} AND u.id = ${assigneeId}`,
  );
  if (!member)
    throw new ApiError(
      "INVALID_ASSIGNEE",
      "Choose an active project administrator or contributor.",
      400,
    );
}

export async function requireBoardColumn(
  db: Executor,
  projectId: string,
  status: BoardStatus,
) {
  const column = await one(
    db,
    sql`SELECT id FROM board_columns WHERE project_id = ${projectId} AND id = ${status}`,
  );
  if (!column)
    throw new ApiError(
      "INVALID_STATUS",
      "Choose a status from this project’s board.",
      400,
    );
}

async function validateArchive(
  db: Executor,
  issue: Issue,
  archived: boolean,
  planned = new Set<string>(),
) {
  if (!archived) {
    if (
      issue.parentId &&
      !planned.has(issue.parentId) &&
      (
        await one<{ archived: boolean }>(
          db,
          sql`SELECT archived_at IS NOT NULL AS archived FROM issues WHERE id = ${issue.parentId}`,
        )
      )?.archived
    )
      throw conflict("Restore the parent issue first.");
    return;
  }
  if (
    issue.sprintId &&
    (await one(
      db,
      sql`SELECT id FROM sprints WHERE id = ${issue.sprintId}
        AND project_id = ${issue.projectId} AND state IN ('draft', 'active')`,
    ))
  )
    throw conflict(
      "Remove the issue from its open sprint before archiving it.",
    );
  if (
    await one(
      db,
      sql`SELECT id FROM issues WHERE project_id = ${issue.projectId} AND parent_id = ${issue.id}
        AND archived_at IS NULL
        AND NOT (id = ANY(ARRAY[${sql.join(
          [...planned].map((id) => sql`${id}::uuid`),
          sql`, `,
        )}]::uuid[]))
        LIMIT 1`,
    )
  )
    throw conflict("Archive the issue's subtasks first.");
}

async function applyArchive(
  db: Executor,
  issue: Issue,
  user: User,
  archived: boolean,
) {
  await db.execute(sql`UPDATE issues SET archived_at = ${archived ? sql`now()` : sql`NULL`},
    updated_at = now(), version = version + 1 WHERE id = ${issue.id}`);
  await db.execute(sql`INSERT INTO domain_events (issue_id, user_id, type, version)
    VALUES (${issue.id}, ${user.id}, ${archived ? "issue.archive" : "issue.restore"}, ${issue.version + 1})`);
}

async function validateEdit(db: Executor, current: Issue, change: IssueEdit) {
  requireActiveIssue(current);
  const updated = { ...current, ...change };
  if (
    updated.startDate &&
    updated.dueDate &&
    updated.startDate > updated.dueDate
  )
    throw new ApiError(
      "INVALID_DATE_RANGE",
      "The start date must be on or before the due date.",
      400,
    );
  if (
    "assigneeId" in change &&
    change.assigneeId &&
    change.assigneeId !== current.assignee?.id
  ) {
    await requireAssignee(db, current.projectId, change.assigneeId);
    if (
      current.restricted &&
      !(await one(
        db,
        sql`SELECT i.id FROM issues i WHERE i.id = ${current.id} AND ${issueVisible(change.assigneeId)}`,
      ))
    )
      throw new ApiError(
        "INVALID_ASSIGNEE",
        "Choose an assignee who can read this issue.",
        400,
      );
  }
  if ("status" in change)
    await requireBoardColumn(db, current.projectId, change.status);
}

async function applyEdit(
  db: Executor,
  current: Issue,
  user: User,
  change: IssueEdit,
) {
  const fields = { ...current, ...change };
  const transition = "status" in change;
  const assigneeId = "assigneeId" in change ? change.assigneeId : undefined;
  await db.execute(sql`UPDATE issues SET title = ${fields.title}, description = ${fields.description},
    priority = ${fields.priority}, type = ${fields.type}, start_date = ${fields.startDate}, due_date = ${fields.dueDate}, status = ${fields.status},
    assignee_id = ${assigneeId === undefined ? (current.assignee?.id ?? null) : assigneeId},
    version = version + 1, updated_at = now() WHERE id = ${current.id}`);
  const payload = transition
    ? { from: current.status, to: fields.status }
    : { fields: Object.keys(change) };
  await db.execute(sql`INSERT INTO domain_events (issue_id, user_id, type, version, payload)
    VALUES (${current.id}, ${user.id}, ${transition ? "issue.transition" : "issue.edit"},
      ${current.version + 1}, ${JSON.stringify(payload)}::jsonb)`);
  if (assigneeId && assigneeId !== current.assignee?.id)
    await notifyAssignee(db, current.id, current.version + 1, user.id);
  if (transition)
    await runIssueAutomation(
      db,
      await getIssue(db, current.id, user.id),
      "issue.moved",
    );
}

async function getTeam(db: Executor, workspaceId: string, teamId: string) {
  const team = await one<Team>(
    db,
    sql`SELECT id, name FROM teams
    WHERE workspace_id = ${workspaceId} AND id = ${teamId}`,
  );
  if (!team) throw notFound();
  return team;
}

async function lockWorkspace(
  db: Executor,
  workspaceId: string,
  write: boolean,
) {
  await db.execute(
    write
      ? sql`SELECT pg_advisory_xact_lock(hashtextextended(${workspaceId}, 70829))`
      : sql`SELECT pg_advisory_xact_lock_shared(hashtextextended(${workspaceId}, 70829))`,
  );
}

async function issueProject(db: Executor, id: string) {
  const issue = await one<{ projectId: string }>(
    db,
    sql`SELECT project_id AS "projectId" FROM issues WHERE id = ${id}`,
  );
  if (!issue) throw notFound();
  return issue.projectId;
}

@Injectable()
export class Work {
  constructor(private readonly store: Store) {}

  private withWorkspace<T>(
    id: string,
    user: User,
    write: boolean,
    action: (db: Executor, workspace: Workspace) => Promise<T>,
  ) {
    return this.store.db.transaction(async (tx) => {
      await lockWorkspace(tx, id, write);
      return action(tx, await workspaceAccess(tx, id, user));
    });
  }

  withProject<T>(
    id: string,
    user: User,
    write: boolean,
    action: (db: Executor, project: Project) => Promise<T>,
  ) {
    return this.store.db.transaction(async (tx) => {
      const scope = await one<{ id: string }>(
        tx,
        sql`SELECT workspace_id AS id FROM projects WHERE id = ${id}`,
      );
      if (!scope) throw notFound();
      await lockWorkspace(tx, scope.id, write);
      return action(tx, await projectAccess(tx, id, user));
    });
  }

  async withIssue<T>(
    id: string,
    user: User,
    write: boolean,
    action: (db: Executor, project: Project) => Promise<T>,
  ) {
    const projectId = await issueProject(this.store.db, id);
    return this.withProject(projectId, user, write, async (db, project) => {
      await assertIssueVisible(db, id, user.id);
      if (write) {
        const issue = await one<Pick<Issue, "archivedAt">>(
          db,
          sql`SELECT archived_at AS "archivedAt" FROM issues WHERE id = ${id}`,
        );
        if (!issue) throw notFound();
        requireActiveIssue(issue);
      }
      return action(db, project);
    });
  }

  listWorkspaces(user: User) {
    return rows<Workspace>(
      this.store.db,
      sql`SELECT w.id, w.name, w.slug, m.role
      FROM workspaces w JOIN workspace_members m ON m.workspace_id = w.id
      WHERE m.user_id = ${user.id} ORDER BY w.name, w.id LIMIT 100`,
    );
  }

  async createWorkspace(scope: Scope, name: string, slug: string) {
    if (!scope.user.isAdmin) throw forbidden();
    return this.store.db.transaction(async (tx) => {
      const workspace = await one<Workspace>(
        tx,
        sql`INSERT INTO workspaces (name, slug) VALUES (${name}, ${slug})
        ON CONFLICT (slug) DO NOTHING RETURNING id, name, slug, 'admin' AS role`,
      );
      if (!workspace) throw conflict("That workspace URL is already in use.");
      await tx.execute(sql`INSERT INTO workspace_members (workspace_id, user_id, role)
        VALUES (${workspace.id}, ${scope.user.id}, 'admin')`);
      await audit(
        tx,
        "workspace.create",
        workspace.id,
        scope.user.id,
        scope.requestId,
      );
      return workspace;
    });
  }

  listProjects(id: string, user: User) {
    return this.withWorkspace(id, user, false, (db) =>
      rows<Project>(
        db,
        sql`SELECT ${projectColumns}
      FROM projects p JOIN project_members m ON m.project_id = p.id
      WHERE p.workspace_id = ${id} AND m.user_id = ${user.id} ORDER BY p.name, p.id LIMIT 100`,
      ),
    );
  }

  project(id: string, user: User) {
    return projectAccess(this.store.db, id, user);
  }

  boardColumns(id: string, user: User) {
    return this.withProject(id, user, false, (db) =>
      rows<BoardColumn>(
        db,
        sql`SELECT id, name, category, position FROM board_columns
        WHERE project_id = ${id} ORDER BY position, id`,
      ),
    );
  }

  addBoardColumn(
    id: string,
    scope: Scope,
    name: string,
    category: StatusCategory,
  ) {
    return this.withProject(id, scope.user, true, async (db, project) => {
      if (project.role !== "admin") throw forbidden();
      const current = await rows<{ position: number }>(
        db,
        sql`SELECT position FROM board_columns
        WHERE project_id = ${id} ORDER BY position`,
      );
      if (current.length >= 30)
        throw conflict("A project can have at most 30 board columns.");
      const column = await one<BoardColumn>(
        db,
        sql`INSERT INTO board_columns
        (project_id, id, name, category, position)
        VALUES (${id}, ${randomUUID()}, ${name}, ${category}, ${current.length})
        ON CONFLICT DO NOTHING RETURNING id, name, category, position`,
      );
      if (!column)
        throw conflict("A board column with that name already exists.");
      await audit(
        db,
        "board.column_create",
        id,
        scope.user.id,
        scope.requestId,
      );
      return column;
    });
  }

  renameBoardColumn(id: string, columnId: string, scope: Scope, name: string) {
    return this.withProject(id, scope.user, true, async (db, project) => {
      if (project.role !== "admin") throw forbidden();
      let column: BoardColumn | undefined;
      try {
        column = await one<BoardColumn>(
          db,
          sql`UPDATE board_columns SET name = ${name}
          WHERE project_id = ${id} AND id = ${columnId}
          RETURNING id, name, category, position`,
        );
      } catch (error) {
        const databaseError = error as {
          code?: string;
          cause?: { code?: string };
        };
        if (
          databaseError.code === "23505" ||
          databaseError.cause?.code === "23505"
        )
          throw conflict("A board column with that name already exists.");
        throw error;
      }
      if (!column) throw notFound();
      await audit(
        db,
        "board.column_rename",
        id,
        scope.user.id,
        scope.requestId,
      );
      return column;
    });
  }

  createProject(
    id: string,
    scope: Scope,
    name: string,
    key: string,
    description: string,
  ) {
    return this.withWorkspace(id, scope.user, true, async (db, workspace) => {
      if (workspace.role !== "admin") throw forbidden();
      const project = await one<Project>(
        db,
        sql`INSERT INTO projects (workspace_id, name, key, description)
        VALUES (${id}, ${name}, ${key}, ${description}) ON CONFLICT (key) DO NOTHING
        RETURNING id, workspace_id AS "workspaceId", name, key, description, 'admin' AS role`,
      );
      if (!project) throw conflict("That project key is already in use.");
      await db.execute(sql`INSERT INTO project_members (workspace_id, project_id, user_id, role)
        VALUES (${id}, ${project.id}, ${scope.user.id}, 'admin')`);
      await db.execute(
        sql`INSERT INTO collections (project_id, name) VALUES (${project.id}, 'General')`,
      );
      await db.execute(
        sql`INSERT INTO project_counters (project_id) VALUES (${project.id})`,
      );
      for (const column of defaultColumns) {
        await db.execute(sql`INSERT INTO board_columns (project_id, id, name, category, position)
          VALUES (${project.id}, ${column.id}, ${column.name}, ${column.category}, ${column.position})`);
      }
      await audit(
        db,
        "project.create",
        project.id,
        scope.user.id,
        scope.requestId,
      );
      return project;
    });
  }

  listTeams(id: string, user: User) {
    return this.withWorkspace(id, user, false, (db, workspace) => {
      if (workspace.role !== "admin") throw forbidden();
      return rows<Team>(
        db,
        sql`SELECT id, name FROM teams
        WHERE workspace_id = ${id} ORDER BY lower(name), id`,
      );
    });
  }

  teamDetails(id: string, teamId: string, user: User) {
    return this.withWorkspace<TeamDetails>(
      id,
      user,
      false,
      async (db, workspace) => {
        if (workspace.role !== "admin") throw forbidden();
        const team = await getTeam(db, id, teamId);
        const members = await rows<Member>(
          db,
          sql`SELECT u.id, u.username,
        u.display_name AS "displayName", m.role FROM team_members m
        JOIN users u ON u.id = m.user_id
        WHERE m.workspace_id = ${id} AND m.team_id = ${teamId}
        ORDER BY m.role, u.username`,
        );
        return { ...team, members };
      },
    );
  }

  saveTeam(id: string, scope: Scope, name: string, teamId?: string) {
    return this.withWorkspace(id, scope.user, true, async (db, workspace) => {
      if (workspace.role !== "admin") throw forbidden();
      if (teamId) await getTeam(db, id, teamId);
      const duplicate = await one(
        db,
        sql`SELECT id FROM teams
        WHERE workspace_id = ${id} AND lower(name) = lower(${name})
          AND ${teamId ? sql`id <> ${teamId}` : sql`true`}`,
      );
      if (duplicate) throw conflict("A team with that name already exists.");
      const team = await one<Team>(
        db,
        teamId
          ? sql`UPDATE teams SET name = ${name} WHERE workspace_id = ${id} AND id = ${teamId} RETURNING id, name`
          : sql`INSERT INTO teams (workspace_id, name) VALUES (${id}, ${name}) RETURNING id, name`,
      );
      if (!team) throw notFound();
      await audit(
        db,
        teamId ? "team.rename" : "team.create",
        team.id,
        scope.user.id,
        scope.requestId,
      );
      return team;
    });
  }

  saveTeamMember(
    id: string,
    teamId: string,
    scope: Scope,
    username: string,
    role: TeamRole,
  ) {
    return this.withWorkspace(id, scope.user, true, async (db, workspace) => {
      if (workspace.role !== "admin") throw forbidden();
      await getTeam(db, id, teamId);
      const member = await one<Member>(
        db,
        sql`SELECT u.id, u.username,
        u.display_name AS "displayName", ${role}::text AS role FROM workspace_members m
        JOIN users u ON u.id = m.user_id WHERE m.workspace_id = ${id} AND u.username = ${username}
          AND u.state IN ('active', 'provisioned')`,
      );
      if (!member) throw notFound();
      if (role === "lead")
        await db.execute(sql`UPDATE team_members SET role = 'member'
        WHERE workspace_id = ${id} AND team_id = ${teamId} AND role = 'lead' AND user_id <> ${member.id}`);
      await db.execute(sql`INSERT INTO team_members (workspace_id, team_id, user_id, role)
        VALUES (${id}, ${teamId}, ${member.id}, ${role})
        ON CONFLICT (team_id, user_id) DO UPDATE SET role = EXCLUDED.role`);
      await audit(
        db,
        "team.member_set",
        teamId,
        scope.user.id,
        scope.requestId,
      );
      return member;
    });
  }

  removeTeamMember(id: string, teamId: string, memberId: string, scope: Scope) {
    return this.withWorkspace(id, scope.user, true, async (db, workspace) => {
      if (workspace.role !== "admin") throw forbidden();
      const removed = await one(
        db,
        sql`DELETE FROM team_members
        WHERE workspace_id = ${id} AND team_id = ${teamId} AND user_id = ${memberId}
        RETURNING user_id`,
      );
      if (!removed) throw notFound();
      await audit(
        db,
        "team.member_remove",
        teamId,
        scope.user.id,
        scope.requestId,
      );
      return null;
    });
  }

  workspaceMembers(id: string, user: User) {
    return this.withWorkspace(id, user, false, (db, workspace) => {
      if (workspace.role !== "admin") throw forbidden();
      return rows<Member>(
        db,
        sql`SELECT u.id, u.username, u.display_name AS "displayName", m.role
        FROM workspace_members m JOIN users u ON u.id = m.user_id
        WHERE m.workspace_id = ${id} ORDER BY u.username LIMIT 100`,
      );
    });
  }

  addWorkspaceMember(id: string, scope: Scope, username: string) {
    return this.withWorkspace(id, scope.user, true, async (db, workspace) => {
      if (workspace.role !== "admin") throw forbidden();
      const member = await one<Member>(
        db,
        sql`SELECT id, username, display_name AS "displayName", 'member' AS role
        FROM users WHERE username = ${username} AND state IN ('active', 'provisioned')`,
      );
      if (!member) throw notFound();
      const added = await one(
        db,
        sql`INSERT INTO workspace_members (workspace_id, user_id, role)
        VALUES (${id}, ${member.id}, 'member') ON CONFLICT DO NOTHING RETURNING user_id`,
      );
      if (!added)
        throw conflict("That user already belongs to this workspace.");
      await audit(
        db,
        "workspace.member_add",
        member.id,
        scope.user.id,
        scope.requestId,
      );
      return member;
    });
  }

  removeWorkspaceMember(id: string, memberId: string, scope: Scope) {
    return this.withWorkspace(id, scope.user, true, async (db, workspace) => {
      if (workspace.role !== "admin" || memberId === scope.user.id)
        throw forbidden();
      const ownsProject = await one(
        db,
        sql`SELECT 1 FROM project_members m
        WHERE m.workspace_id = ${id} AND m.user_id = ${memberId} AND m.role = 'admin'
          AND NOT EXISTS (SELECT 1 FROM project_members a JOIN users u ON u.id = a.user_id
            WHERE a.project_id = m.project_id AND a.user_id <> m.user_id AND a.role = 'admin' AND u.state = 'active') LIMIT 1`,
      );
      if (ownsProject)
        throw conflict(
          "Assign another administrator to this member’s projects first.",
        );
      const result = await one(
        db,
        sql`DELETE FROM workspace_members
        WHERE workspace_id = ${id} AND user_id = ${memberId} AND role = 'member' RETURNING user_id`,
      );
      if (!result) throw notFound();
      await audit(
        db,
        "workspace.member_remove",
        memberId,
        scope.user.id,
        scope.requestId,
      );
      return null;
    });
  }

  projectMembers(id: string, user: User) {
    return this.withProject(id, user, false, (db, project) => {
      if (project.role !== "admin") throw forbidden();
      return rows<Member>(
        db,
        sql`SELECT u.id, u.username, u.display_name AS "displayName", coalesce(m.custom_role_id::text, m.role) AS role
        FROM project_members m JOIN users u ON u.id = m.user_id
        WHERE m.project_id = ${id} ORDER BY u.username LIMIT 100`,
      );
    });
  }

  setProjectMember(id: string, scope: Scope, username: string, role: string) {
    return this.withProject(id, scope.user, true, async (db, project) => {
      if (project.role !== "admin" || username === scope.user.username)
        throw forbidden();
      const base = projectRole.safeParse(role);
      const roleId = base.success ? null : role;
      if (
        roleId &&
        !(await one(
          db,
          sql`SELECT id FROM project_roles WHERE id = ${roleId} AND project_id = ${id}`,
        ))
      )
        throw notFound();
      const member = await one<Member>(
        db,
        sql`SELECT u.id, u.username, u.display_name AS "displayName", ${role}::text AS role
        FROM users u JOIN workspace_members w ON w.user_id = u.id
        WHERE w.workspace_id = ${project.workspaceId} AND u.username = ${username} AND u.state IN ('active', 'provisioned')`,
      );
      if (!member) throw notFound();
      await db.execute(sql`INSERT INTO project_members (workspace_id, project_id, user_id, role, custom_role_id)
        VALUES (${project.workspaceId}, ${id}, ${member.id}, ${base.data ?? "viewer"}, ${roleId})
        ON CONFLICT (project_id, user_id) DO UPDATE SET role = EXCLUDED.role, custom_role_id = EXCLUDED.custom_role_id`);
      await audit(
        db,
        "project.member_set",
        member.id,
        scope.user.id,
        scope.requestId,
      );
      return member;
    });
  }

  removeProjectMember(id: string, memberId: string, scope: Scope) {
    return this.withProject(id, scope.user, true, async (db, project) => {
      if (project.role !== "admin" || memberId === scope.user.id)
        throw forbidden();
      const result = await one(
        db,
        sql`DELETE FROM project_members
        WHERE project_id = ${id} AND user_id = ${memberId} RETURNING user_id`,
      );
      if (!result) throw notFound();
      await audit(
        db,
        "project.member_remove",
        memberId,
        scope.user.id,
        scope.requestId,
      );
      return null;
    });
  }

  listIssues(id: string, user: User, query: IssueQuery) {
    return this.withProject<Page<Issue>>(id, user, false, async (db) => {
      if (query.status) await requireBoardColumn(db, id, query.status);
      const { cursor, ...filters } = query;
      const signature = digest([id, user.id, filters]);
      const [num, token] = cursor
        ? Buffer.from(cursor, "base64url").toString("utf8").split(":")
        : [];
      const boundary = Number(num);
      if (
        cursor &&
        (!Number.isSafeInteger(boundary) ||
          boundary < 1 ||
          boundary > 2147483647 ||
          token !== signature)
      ) {
        throw new ApiError("INVALID_CURSOR", "Refresh the issue list.", 400);
      }
      const ascending = query.sort === "oldest";
      const conditions = [
        ...issueConditions(id, user.id, filters),
        cursor
          ? ascending
            ? sql`i.number > ${boundary}`
            : sql`i.number < ${boundary}`
          : sql`true`,
      ];
      const items = await rows<Issue>(
        db,
        sql`SELECT ${issueColumns} ${issueSource}
        WHERE ${sql.join(conditions, sql` AND `)}
        ORDER BY i.number ${ascending ? sql`ASC` : sql`DESC`} LIMIT ${pageSize + 1}`,
      );
      const nextCursor =
        items.length > pageSize
          ? Buffer.from(`${items[pageSize - 1]!.number}:${signature}`).toString(
              "base64url",
            )
          : null;
      return { items: items.slice(0, pageSize), nextCursor };
    });
  }

  exportIssues(
    id: string,
    { user, requestId }: Scope,
    filters: Omit<IssueQuery, "cursor">,
  ) {
    return this.withProject(id, user, false, async (db, project) => {
      if (!hasProjectPermission(project, "exportIssues")) throw forbidden();
      if (filters.status) await requireBoardColumn(db, id, filters.status);
      const limit = 1000;
      const items = await rows<Issue & { statusName: string }>(
        db,
        sql`SELECT ${issueColumns}, c.name AS "statusName" ${issueSource}
        JOIN board_columns c ON c.project_id = i.project_id AND c.id = i.status
        WHERE ${sql.join(issueConditions(id, user.id, filters), sql` AND `)}
        ORDER BY i.number ${filters.sort === "oldest" ? sql`ASC` : sql`DESC`} LIMIT ${limit + 1}`,
      );
      if (items.length > limit)
        throw new ApiError(
          "EXPORT_LIMIT",
          "Narrow your filters to export up to 1,000 issues.",
          400,
        );
      await audit(db, "project.issues_export", id, user.id, requestId);
      return { key: project.key, items };
    });
  }

  importIssues(
    projectId: string,
    scope: Scope,
    csv: string,
    approved?: number[],
  ) {
    return this.withProject<CsvImportResult>(
      projectId,
      scope.user,
      Boolean(approved),
      async (db, project) => {
        if (
          !hasProjectPermission(project, "importIssues") ||
          !hasProjectPermission(project, "issues")
        )
          throw forbidden();
        const columns = await rows<Pick<BoardColumn, "id" | "name">>(
          db,
          sql`SELECT id, name FROM board_columns WHERE project_id = ${projectId}`,
        );
        const { rows: parsed, ignored } = parseIssueCsv(csv, columns);
        const result: CsvImportResult = { rows: [], ignored };
        const selected = new Set(approved);
        for (const { externalId, issue, ...row } of parsed) {
          if (externalId && issue) {
            const signature = digest(issue);
            const previous = await one<{ signature: string; visible: boolean }>(
              db,
              sql`SELECT r.request_digest AS signature,
            ${issueVisible(scope.user.id)} AS visible FROM csv_issue_imports r JOIN issues i ON i.id = r.issue_id
            WHERE r.project_id = ${projectId} AND r.user_id = ${scope.user.id} AND r.external_id = ${externalId}`,
            );
            if (previous) {
              if (!previous.visible) {
                row.status = "invalid";
                row.message = "This row is unavailable.";
              } else if (previous.signature === signature) {
                row.status = "existing";
              } else {
                row.status = "invalid";
                row.message =
                  "This external ID was imported with different values.";
              }
            } else if (selected.has(row.row)) {
              const created = await this.insertIssue(
                db,
                project,
                scope,
                issue,
                randomUUID(),
              );
              await db.execute(sql`INSERT INTO csv_issue_imports (project_id, user_id, external_id, request_digest, issue_id)
              VALUES (${projectId}, ${scope.user.id}, ${externalId}, ${signature}, ${created.id})`);
              row.status = "imported";
            } else if (approved) {
              row.status = "invalid";
              row.message = "This row was not included in the confirmation.";
            }
          }
          result.rows.push(row);
        }
        if (result.rows.some(({ status }) => status === "imported"))
          await audit(
            db,
            "project.issues_import",
            projectId,
            scope.user.id,
            scope.requestId,
          );
        return result;
      },
    );
  }

  issueSubtasks(id: string, user: User) {
    return this.withIssue(id, user, false, (db, project) =>
      rows<Issue>(
        db,
        sql`SELECT ${issueColumns} ${issueSource}
        WHERE i.project_id = ${project.id} AND i.parent_id = ${id}
        AND ${issueVisible(user.id)} ORDER BY i.number`,
      ),
    );
  }

  async issue(id: string, user: User) {
    const projectId = await issueProject(this.store.db, id);
    return this.withProject(projectId, user, false, (db) =>
      getIssue(db, id, user.id),
    );
  }

  issueAccess(id: string, user: User) {
    return this.withIssue<IssueAccess>(id, user, false, async (db, project) => {
      if (project.role !== "admin") throw forbidden();
      const issue = await getIssue(db, id, user.id);
      if (issue.parentId) throw conflict("Manage access on the parent issue.");
      const members = await rows<IssueAccess["members"][number]>(
        db,
        sql`SELECT u.id, u.username, u.display_name AS "displayName"
        FROM project_members m JOIN users u ON u.id = m.user_id WHERE m.project_id = ${project.id} AND u.state = 'active'
        ORDER BY u.display_name, u.id`,
      );
      const readers = await rows<{ id: string }>(
        db,
        sql`SELECT user_id AS id FROM issue_readers WHERE issue_id = ${id}`,
      );
      return {
        restricted: issue.restricted,
        readers: readers.map(({ id }) => id),
        members,
      };
    });
  }

  setIssueAccess(
    id: string,
    scope: Scope,
    version: number,
    input: IssueAccessInput,
    confirm: () => Promise<void>,
  ) {
    const { user, requestId } = scope;
    return this.withIssue(id, user, true, async (db, project) => {
      if (project.role !== "admin") throw forbidden();
      const issue = await getIssue(db, id, user.id);
      if (issue.parentId) throw conflict("Manage access on the parent issue.");
      requireCurrentVersion(issue, version);
      if (input.restricted) {
        if (!input.readers.includes(user.id))
          throw conflict("Keep your own access when restricting this issue.");
        const readers = await rows<{ id: string }>(
          db,
          sql`SELECT u.id FROM project_members m JOIN users u ON u.id = m.user_id
          WHERE m.project_id = ${project.id} AND u.state = 'active'
          AND u.id IN (${sql.join(
            input.readers.map((id) => sql`${id}`),
            sql`, `,
          )})`,
        );
        if (readers.length !== input.readers.length)
          throw conflict("Choose active members of this project.");
      }
      await confirm();
      await db.execute(sql`DELETE FROM issue_readers WHERE issue_id = ${id}`);
      if (input.restricted)
        await db.execute(sql`INSERT INTO issue_readers (issue_id, project_id, user_id)
          VALUES ${sql.join(
            input.readers.map(
              (reader) => sql`(${id}, ${project.id}, ${reader})`,
            ),
            sql`, `,
          )}`);
      await db.execute(
        sql`UPDATE issues SET restricted = ${input.restricted}, version = version + 1, updated_at = now() WHERE id = ${id}`,
      );
      await db.execute(sql`INSERT INTO domain_events (issue_id, user_id, type, version)
        VALUES (${id}, ${user.id}, 'issue.access', ${version + 1})`);
      await audit(db, "project.issue_access", project.id, user.id, requestId);
      return getIssue(db, id, user.id);
    });
  }

  issueActivity(id: string, user: User, cursor?: number) {
    return this.withIssue(
      id,
      user,
      false,
      async (db): Promise<Page<IssueActivity>> => {
        const items = await rows<IssueActivity>(
          db,
          sql`SELECT e.version, e.type, u.display_name AS actor, e.occurred_at AS "occurredAt"
          FROM domain_events e JOIN users u ON u.id = e.user_id
          WHERE e.issue_id = ${id} AND ${cursor ? sql`e.version < ${cursor}` : sql`true`}
          ORDER BY e.version DESC LIMIT ${pageSize + 1}`,
        );
        return {
          items: items.slice(0, pageSize),
          nextCursor:
            items.length > pageSize
              ? String(items[pageSize - 1]!.version)
              : null,
        };
      },
    );
  }

  issueAssignees(projectId: string, user: User) {
    return this.withProject(projectId, user, false, (db, project) => {
      if (!hasProjectPermission(project, "issues")) throw forbidden();
      return rows<IssueAssignee>(
        db,
        sql`SELECT u.id, u.display_name AS "displayName" ${assignableMembers}
        AND m.project_id = ${projectId} ORDER BY u.display_name, u.id`,
      );
    });
  }

  async issueComments(id: string, user: User, cursor?: string) {
    return this.withIssue<Page<IssueComment>>(id, user, false, async (db) => {
      const items = await rows<IssueComment>(
        db,
        sql`SELECT ${commentColumns} FROM issue_comments c JOIN users u ON u.id = c.author_id
        WHERE c.issue_id = ${id} AND ${cursor ? sql`c.id < ${cursor}::bigint` : sql`true`}
        ORDER BY c.id DESC LIMIT ${pageSize + 1}`,
      );
      return {
        items: items.slice(0, pageSize),
        nextCursor: items.length > pageSize ? items[pageSize - 1]!.id : null,
      };
    });
  }

  async addIssueComment(id: string, user: User, input: CreateIssueComment) {
    return this.withIssue(id, user, true, async (db, project) => {
      if (!hasProjectPermission(project, "comments")) throw forbidden();
      const inserted = await one(
        db,
        sql`INSERT INTO issue_comments (issue_id, author_id, request_key, body)
        VALUES (${id}, ${user.id}, ${input.requestKey}, ${input.body})
        ON CONFLICT (issue_id, author_id, request_key) DO NOTHING RETURNING id`,
      );
      const comment = await one<IssueComment>(
        db,
        sql`SELECT ${commentColumns} FROM issue_comments c JOIN users u ON u.id = c.author_id
        WHERE c.issue_id = ${id} AND c.author_id = ${user.id} AND c.request_key = ${input.requestKey}`,
      );
      if (!comment) throw new Error("Comment was not stored.");
      if (comment.body !== input.body)
        throw conflict(
          "That request key has already been used with a different comment.",
        );
      if (inserted)
        await notifyMentions(db, id, comment.id, comment.body, user.id);
      return comment;
    });
  }

  createIssue(
    id: string,
    scope: Scope,
    input: CreateIssue,
    key: string,
    restrictToCreator = false,
  ) {
    return this.withProject(id, scope.user, true, (db, project) =>
      this.insertIssue(db, project, scope, input, key, { restrictToCreator }),
    );
  }

  createIssues(
    projectId: string,
    scope: Scope,
    issues: CreateIssue[],
    key: string,
  ) {
    return this.withProject(
      projectId,
      scope.user,
      true,
      async (db, project) => {
        const batchDigest = digest(issues);
        const created: Issue[] = [];
        for (const [index, issue] of issues.entries()) {
          try {
            // A colon keeps batch keys distinct from public single-issue keys.
            const item = await this.insertIssue(
              db,
              project,
              scope,
              issue,
              `batch:${key}:${index}`,
              { batchDigest },
            );
            created.push(item);
          } catch (error) {
            if (!(error instanceof ApiError)) throw error;
            throw new ApiError(
              error.code,
              `Issue ${index + 1}: ${error.message}`,
              error.getStatus(),
            );
          }
        }
        return created;
      },
    );
  }

  async cloneIssue(id: string, scope: Scope, key: string) {
    const projectId = await issueProject(this.store.db, id);
    return this.withProject(
      projectId,
      scope.user,
      true,
      async (db, project) => {
        const source = await getIssue(db, id, scope.user.id);
        if (!hasProjectPermission(project, "issues")) throw forbidden();
        return this.insertIssue(
          db,
          project,
          scope,
          {
            title: source.title,
            description: source.description,
            priority: source.priority,
            type: source.type,
            startDate: source.startDate,
            dueDate: source.dueDate,
            status: "todo",
          },
          key,
          { sourceId: id },
        );
      },
    );
  }

  private async insertIssue(
    db: Executor,
    project: Project,
    scope: Scope,
    input: CreateIssue,
    key: string,
    {
      sourceId,
      restrictToCreator = false,
      batchDigest,
    }: {
      sourceId?: string;
      restrictToCreator?: boolean;
      batchDigest?: string;
    } = {},
  ) {
    if (!hasProjectPermission(project, "issues")) throw forbidden();
    if (restrictToCreator && project.role !== "admin") throw forbidden();
    const id = project.id;
    const { assigneeId, startDate, ...fields } = input;
    if (
      restrictToCreator &&
      (input.parentId || (assigneeId && assigneeId !== scope.user.id))
    )
      throw conflict(
        "Create the restricted issue without a parent or another assignee.",
      );
    const creationFields = {
      ...fields,
      ...(assigneeId ? { assigneeId } : {}),
      ...(startDate ? { startDate } : {}),
    };
    const requestDigest = digest(
      sourceId
        ? ["clone", sourceId]
        : batchDigest
          ? ["batch", batchDigest]
          : restrictToCreator
            ? ["restricted", creationFields]
            : creationFields,
    );
    const requestKey = sql`user_id = ${scope.user.id} AND project_id = ${id} AND idempotency_key = ${key}`;
    await db.execute(
      sql`DELETE FROM issue_creations WHERE ${requestKey} AND expires_at <= now()`,
    );
    const replay = await one<{ issueId: string; requestDigest: string }>(
      db,
      sql`
          SELECT issue_id AS "issueId", request_digest AS "requestDigest" FROM issue_creations
          WHERE ${requestKey}`,
    );
    if (replay) {
      if (replay.requestDigest !== requestDigest)
        throw conflict(
          "That request key has already been used with different values.",
        );
      return getIssue(db, replay.issueId, scope.user.id);
    }
    await requireBoardColumn(db, id, input.status);
    if (input.startDate && input.dueDate && input.startDate > input.dueDate)
      throw new ApiError(
        "INVALID_DATE_RANGE",
        "The start date must be on or before the due date.",
        400,
      );
    if (assigneeId) await requireAssignee(db, id, assigneeId);
    if (input.parentId) {
      const parent = await one<{ count: number }>(
        db,
        sql`SELECT
          (SELECT count(*)::int FROM issues child WHERE child.project_id = ${id} AND child.parent_id = i.id) AS count
          FROM issues i WHERE i.id = ${input.parentId} AND i.project_id = ${id}
            AND i.parent_id IS NULL AND i.archived_at IS NULL AND ${issueVisible(scope.user.id)}`,
      );
      if (!parent) throw notFound();
      if (parent.count >= 100)
        throw conflict("An issue can have at most 100 subtasks.");
      if (
        assigneeId &&
        !(await one(
          db,
          sql`SELECT i.id FROM issues i WHERE i.id = ${input.parentId} AND ${issueVisible(assigneeId)}`,
        ))
      )
        throw new ApiError(
          "INVALID_ASSIGNEE",
          "Choose an assignee who can read this issue.",
          400,
        );
    }
    const inserted = await one<{ id: string }>(
      db,
      sql`WITH allocated AS (
          UPDATE project_counters SET next_number = next_number + 1 WHERE project_id = ${id}
          RETURNING next_number - 1 AS number
        )
        INSERT INTO issues (workspace_id, project_id, collection_id, number, title, description, status, priority, type, start_date, due_date, reporter_id, assignee_id, parent_id)
        SELECT ${project.workspaceId}, ${id}, c.id, a.number, ${input.title}, ${input.description}, ${input.status},
          ${input.priority}, ${input.type}, ${input.startDate ?? null}, ${input.dueDate}, ${scope.user.id}, ${assigneeId ?? null}, ${input.parentId ?? null}
        FROM allocated a CROSS JOIN LATERAL (
          SELECT id FROM collections WHERE project_id = ${id} ORDER BY id LIMIT 1
        ) c RETURNING id`,
    );
    if (!inserted) throw new Error("Project scaffolding is incomplete.");
    if (restrictToCreator) {
      await db.execute(
        sql`UPDATE issues SET restricted = true WHERE id = ${inserted.id}`,
      );
      await db.execute(sql`INSERT INTO issue_readers (issue_id, project_id, user_id)
        VALUES (${inserted.id}, ${id}, ${scope.user.id})`);
    }
    if (sourceId) {
      await db.execute(sql`UPDATE issues SET restricted = true WHERE id = ${inserted.id}
        AND EXISTS (SELECT 1 FROM issues i WHERE i.id = ${sourceId} AND ${issueRestricted})`);
      await db.execute(sql`INSERT INTO issue_readers (issue_id, project_id, user_id)
        SELECT ${inserted.id}, ${id}, r.user_id FROM issues i JOIN issue_readers r ON r.issue_id = coalesce(i.parent_id, i.id)
        WHERE i.id = ${sourceId} AND ${issueRestricted}`);
    }
    await db.execute(sql`INSERT INTO issue_creations (user_id, project_id, idempotency_key, request_digest, issue_id)
        VALUES (${scope.user.id}, ${id}, ${key}, ${requestDigest}, ${inserted.id})`);
    await db.execute(sql`INSERT INTO domain_events (issue_id, user_id, type, version)
        VALUES (${inserted.id}, ${scope.user.id}, ${sourceId ? "issue.clone" : "issue.create"}, 1)`);
    if (assigneeId) await notifyAssignee(db, inserted.id, 1, scope.user.id);
    if (sourceId && hasProjectPermission(project, "checklists")) {
      await db.execute(sql`WITH copied AS (
          SELECT id AS source_id, gen_random_uuid() AS id, name, created_at
          FROM issue_checklists WHERE issue_id = ${sourceId}
        ), lists AS (
          INSERT INTO issue_checklists (id, issue_id, name, created_at)
          SELECT id, ${inserted.id}, name, created_at FROM copied RETURNING id
        )
        INSERT INTO checklist_items (checklist_id, title, created_at)
        SELECT l.id, i.title, i.created_at FROM copied c JOIN lists l ON l.id = c.id
        JOIN checklist_items i ON i.checklist_id = c.source_id`);
    }
    await runIssueAutomation(
      db,
      await getIssue(db, inserted.id, scope.user.id),
      "issue.created",
    );
    return getIssue(db, inserted.id, scope.user.id);
  }

  async setIssueArchived(
    id: string,
    scope: Scope,
    version: number,
    archived: boolean,
  ) {
    const projectId = await issueProject(this.store.db, id);
    return this.withProject(
      projectId,
      scope.user,
      true,
      async (db, project) => {
        const issue = await getIssue(db, id, scope.user.id);
        if (!hasProjectPermission(project, "issues")) throw forbidden();
        requireCurrentVersion(issue, version);
        if (archived === Boolean(issue.archivedAt)) return issue;
        await validateArchive(db, issue, archived);
        await applyArchive(db, issue, scope.user, archived);
        return getIssue(db, id, scope.user.id);
      },
    );
  }

  async updateIssue(
    id: string,
    scope: Scope,
    version: number,
    change: IssueEdit,
  ) {
    const projectId = await issueProject(this.store.db, id);
    return this.withProject(
      projectId,
      scope.user,
      true,
      async (db, project) => {
        const current = await getIssue(db, id, scope.user.id);
        if (!hasProjectPermission(project, "issues")) throw forbidden();
        requireCurrentVersion(current, version);
        await validateEdit(db, current, change);
        if ("status" in change && current.status === change.status)
          return current;
        await applyEdit(db, current, scope.user, change);
        return getIssue(db, id, scope.user.id);
      },
    );
  }

  bulkIssues(
    projectId: string,
    scope: Scope,
    input: IssueBulkInput,
    key?: string,
  ) {
    return this.withProject(
      projectId,
      scope.user,
      Boolean(key),
      async (db, project) => {
        if (!hasProjectPermission(project, "issues")) throw forbidden();
        const request = sql`project_id = ${projectId} AND user_id = ${scope.user.id} AND idempotency_key = ${key ?? ""}`;
        const signature = digest(input);
        if (key) {
          const previous = await one<{
            signature: string;
            results: IssueBulkResult[];
          }>(
            db,
            sql`SELECT request_digest AS signature, results FROM issue_bulk_requests WHERE ${request}`,
          );
          if (previous) {
            if (previous.signature !== signature)
              throw conflict(
                "That request key was already used for a different bulk action.",
              );
            const visible = await rows<{ id: string }>(
              db,
              sql`SELECT i.id FROM issues i
              WHERE i.project_id = ${projectId} AND ${issueVisible(scope.user.id)}
              AND i.id IN (${sql.join(
                input.items.map(({ id }) => sql`${id}`),
                sql`, `,
              )})`,
            );
            const ids = new Set(visible.map(({ id }) => id));
            const hidden = notFound();
            return previous.results.map((result): IssueBulkResult =>
              ids.has(result.id)
                ? result
                : {
                    id: result.id,
                    outcome: "blocked",
                    code: hidden.code,
                    message: hidden.message,
                  },
            );
          }
        }

        const { action, items } = input;
        const currentIssues = await rows<Issue>(
          db,
          sql`SELECT ${issueColumns} ${issueSource}
        WHERE i.project_id = ${projectId} AND ${issueVisible(scope.user.id)} AND i.id IN (${sql.join(
          items.map(({ id }) => sql`${id}`),
          sql`, `,
        )})`,
        );
        const currentById = new Map(
          currentIssues.map((issue) => [issue.id, issue]),
        );
        const archived = action.type === "archive" ? action.value : undefined;
        const change: IssueEdit | undefined =
          action.type === "status"
            ? { status: action.value }
            : action.type === "priority"
              ? { priority: action.value }
              : action.type === "assignee"
                ? { assigneeId: action.value }
                : undefined;
        const targets = items.map((item) => ({
          ...item,
          issue: currentById.get(item.id),
        }));
        if (archived !== undefined) {
          // The current issue hierarchy allows only parents and their direct subtasks.
          const order = archived ? -1 : 1;
          targets.sort(
            (a, b) =>
              order *
              (Number(Boolean(a.issue?.parentId)) -
                Number(Boolean(b.issue?.parentId))),
          );
        }
        const plan = new Map<string, Issue>();
        const results = new Map<string, IssueBulkResult>();
        for (const { id, version, issue } of targets) {
          try {
            if (!issue) throw notFound();
            requireCurrentVersion(issue, version);
            let unchanged;
            if (change) {
              await validateEdit(db, issue, change);
              unchanged =
                action.type === "status"
                  ? issue.status === action.value
                  : action.type === "priority"
                    ? issue.priority === action.value
                    : (issue.assignee?.id ?? null) === action.value;
            } else {
              unchanged = Boolean(issue.archivedAt) === archived;
              if (!unchanged)
                await validateArchive(
                  db,
                  issue,
                  archived!,
                  new Set(plan.keys()),
                );
            }
            if (!unchanged) plan.set(id, issue);
            results.set(id, {
              id,
              outcome: unchanged ? "unchanged" : key ? "updated" : "ready",
            });
          } catch (error) {
            if (!(error instanceof ApiError)) throw error;
            results.set(id, {
              id,
              outcome: "blocked",
              code: error.code,
              message: error.message,
            });
          }
        }
        const orderedResults = items.map(({ id }) => results.get(id)!);
        if (key) {
          for (const issue of plan.values()) {
            if (change) await applyEdit(db, issue, scope.user, change);
            else await applyArchive(db, issue, scope.user, archived!);
          }
          await db.execute(sql`INSERT INTO issue_bulk_requests (project_id, user_id, idempotency_key, request_digest, results)
          VALUES (${projectId}, ${scope.user.id}, ${key}, ${signature}, ${JSON.stringify(orderedResults)}::jsonb)`);
          if (plan.size)
            await audit(
              db,
              "project.issues_bulk",
              projectId,
              scope.user.id,
              scope.requestId,
            );
        }
        return orderedResults;
      },
    );
  }
}
