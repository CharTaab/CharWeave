import { Injectable } from "@nestjs/common";
import { one, rows, sql } from "@charweave/db";
import type { Executor } from "@charweave/db";
import { attachmentMaxBytes, hasProjectPermission } from "@charweave/contracts";
import type {
  Attachment,
  AutomationInput,
  AutomationRule,
  AutomationRun,
  Checklist,
  ChecklistItem,
  CustomRole,
  CustomRoleInput,
  Project,
  ProjectPermission,
  SavedView,
  SavedViewInput,
  Sprint,
  SprintHistory,
  SprintInput,
  User,
} from "@charweave/contracts";
import { audit } from "./accounts.js";
import { ApiError, conflict, forbidden, notFound } from "./http.js";
import { requireBoardColumn, Work } from "./work.js";
import { issueVisible } from "./issue-access.js";
import { notifySprint } from "./notifications.js";
import { agileReport } from "./agile-reports.js";

const sprintFields = sql`id, name, goal, start_date::text AS "startDate", end_date::text AS "endDate",
  state, started_at AS "startedAt", closed_at AS "closedAt", close_reason AS "closeReason"`;
const fileFields = sql`id, name, size, uploader_id AS "uploaderId", created_at AS "createdAt"`;
const ruleFields = sql`id, enabled, owner_id AS "ownerId", definition`;

function visibleViews(project: Project, user: User) {
  const canShare = hasProjectPermission(project, "sharedViews");
  return sql`SELECT v.id, v.name, v.visibility, v.settings, pin.view_id IS NOT NULL AS pinned,
    CASE WHEN v.visibility = 'personal' THEN v.owner_id = ${user.id} ELSE ${canShare} END AS editable
    FROM saved_views v LEFT JOIN saved_view_pins pin ON pin.view_id = v.id AND pin.user_id = ${user.id}
    WHERE v.project_id = ${project.id} AND (v.visibility = 'project' OR v.owner_id = ${user.id})`;
}

async function findView(
  db: Executor,
  project: Project,
  user: User,
  viewId: string,
) {
  const view = await one<SavedView>(
    db,
    sql`${visibleViews(project, user)} AND v.id = ${viewId}`,
  );
  if (!view) throw notFound();
  return view;
}

function requirePermission(project: Project, permission: ProjectPermission) {
  if (!hasProjectPermission(project, permission)) throw forbidden();
}

async function findSprint(db: Executor, projectId: string, sprintId: string) {
  const sprint = await one<Sprint>(
    db,
    sql`SELECT ${sprintFields} FROM sprints
    WHERE id = ${sprintId} AND project_id = ${projectId}`,
  );
  if (!sprint) throw notFound();
  return sprint;
}

function openSprint(sprint: Sprint) {
  return sprint.state === "draft" || sprint.state === "active";
}

function decodeAttachment(name: string, content: string) {
  const bytes = Buffer.from(content, "base64");
  if (
    !bytes.length ||
    bytes.length > attachmentMaxBytes ||
    bytes.toString("base64") !== content
  )
    throw new ApiError("INVALID_ATTACHMENT", "Choose a file up to 1 MiB.", 400);
  const extension = name.split(".").at(-1)?.toLowerCase();
  const isPng =
    extension === "png" &&
    bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
  const isJpeg =
    (extension === "jpg" || extension === "jpeg") &&
    bytes.subarray(0, 3).toString("hex") === "ffd8ff";
  const isText =
    extension === "txt" &&
    !bytes.includes(0) &&
    Buffer.from(bytes.toString("utf8")).equals(bytes);
  if ((!isPng && !isJpeg && !isText) || /[\p{C}\\/]/u.test(name))
    throw new ApiError(
      "INVALID_ATTACHMENT",
      "Choose a PNG, JPEG, or UTF-8 text file with a valid name.",
      400,
    );
  return bytes;
}

@Injectable()
export class ProjectFeatures {
  constructor(private readonly work: Work) {}

  views(projectId: string, user: User) {
    return this.work.withProject(projectId, user, false, (db, project) =>
      rows<SavedView>(
        db,
        sql`${visibleViews(project, user)} ORDER BY pinned DESC, lower(v.name), v.id`,
      ),
    );
  }

  saveView(
    projectId: string,
    user: User,
    input: Pick<SavedViewInput, "name" | "settings">,
    target: { visibility: SavedViewInput["visibility"] } | { id: string },
  ) {
    return this.work.withProject(projectId, user, true, async (db, project) => {
      const current =
        "id" in target
          ? await findView(db, project, user, target.id)
          : undefined;
      const visibility =
        "visibility" in target ? target.visibility : current!.visibility;
      if (current && !current.editable) throw forbidden();
      if (visibility === "project") requirePermission(project, "sharedViews");
      const { name, settings } = input;
      if (settings.status)
        await requireBoardColumn(db, projectId, settings.status);
      if (settings.sprint && settings.sprint !== "backlog")
        await findSprint(db, projectId, settings.sprint);
      const namespace = sql`project_id = ${projectId} AND visibility = ${visibility}
        AND (${visibility} = 'project' OR owner_id = ${user.id})`;
      if (
        await one(
          db,
          sql`SELECT id FROM saved_views WHERE ${namespace}
        AND lower(name) = lower(${name}) AND id IS DISTINCT FROM ${current?.id ?? null}::uuid`,
        )
      )
        throw conflict("That view name is already in use for this visibility.");
      if (
        !current &&
        (await one(
          db,
          sql`SELECT id FROM saved_views WHERE ${namespace} OFFSET 49 LIMIT 1`,
        ))
      )
        throw conflict("You can save up to 50 views for this visibility.");
      const settingsJson = JSON.stringify(settings);
      const saved = await one<{ id: string }>(
        db,
        current
          ? sql`UPDATE saved_views SET name = ${name}, settings = ${settingsJson}::jsonb
                WHERE id = ${current.id} RETURNING id`
          : sql`INSERT INTO saved_views (project_id, owner_id, name, visibility, settings)
                VALUES (${projectId}, ${user.id}, ${name}, ${visibility}, ${settingsJson}::jsonb) RETURNING id`,
      );
      if (!saved) throw notFound();
      return findView(db, project, user, saved.id);
    });
  }

  pinView(projectId: string, viewId: string, user: User, pinned: boolean) {
    return this.work.withProject(projectId, user, true, async (db, project) => {
      await findView(db, project, user, viewId);
      await db.execute(
        pinned
          ? sql`INSERT INTO saved_view_pins (view_id, user_id)
              VALUES (${viewId}, ${user.id}) ON CONFLICT DO NOTHING`
          : sql`DELETE FROM saved_view_pins WHERE view_id = ${viewId} AND user_id = ${user.id}`,
      );
      return null;
    });
  }

  removeView(projectId: string, viewId: string, user: User) {
    return this.work.withProject(projectId, user, true, async (db, project) => {
      if (!(await findView(db, project, user, viewId)).editable)
        throw forbidden();
      await db.execute(sql`DELETE FROM saved_views WHERE id = ${viewId}`);
      return null;
    });
  }

  roles(projectId: string, user: User) {
    return this.work.withProject(projectId, user, false, (db, project) => {
      if (project.role !== "admin") throw forbidden();
      return rows<CustomRole>(
        db,
        sql`SELECT id, name, permissions FROM project_roles
        WHERE project_id = ${projectId} ORDER BY name, id`,
      );
    });
  }

  saveRole(
    projectId: string,
    user: User,
    requestId: string,
    input: CustomRoleInput,
    roleId?: string,
  ) {
    return this.work.withProject(projectId, user, true, async (db, project) => {
      if (project.role !== "admin") throw forbidden();
      const { name, permissions } = input;
      if (
        await one(
          db,
          sql`SELECT id FROM project_roles WHERE project_id = ${projectId} AND lower(name) = lower(${name})
        AND id IS DISTINCT FROM ${roleId ?? null}::uuid`,
        )
      )
        throw conflict("That role name is already in use.");
      const permissionSql = sql`ARRAY[${sql.join(
        permissions.map((permission) => sql`${permission}::text`),
        sql`, `,
      )}]::text[]`;
      const role = await one<CustomRole>(
        db,
        roleId
          ? sql`UPDATE project_roles SET name = ${name}, permissions = ${permissionSql}
          WHERE id = ${roleId} AND project_id = ${projectId} RETURNING id, name, permissions`
          : sql`INSERT INTO project_roles (project_id, name, permissions)
          VALUES (${projectId}, ${name}, ${permissionSql}) RETURNING id, name, permissions`,
      );
      if (!role) throw notFound();
      await audit(db, "project.role_save", role.id, user.id, requestId);
      return role;
    });
  }

  removeRole(projectId: string, roleId: string, user: User, requestId: string) {
    return this.work.withProject(projectId, user, true, async (db, project) => {
      if (project.role !== "admin") throw forbidden();
      if (
        await one(
          db,
          sql`SELECT user_id FROM project_members WHERE project_id = ${projectId}
        AND custom_role_id = ${roleId} LIMIT 1`,
        )
      )
        throw conflict("Reassign the members using this role first.");
      if (
        !(await one(
          db,
          sql`DELETE FROM project_roles WHERE project_id = ${projectId} AND id = ${roleId} RETURNING id`,
        ))
      )
        throw notFound();
      await audit(db, "project.role_remove", roleId, user.id, requestId);
      return null;
    });
  }

  checklists(issueId: string, user: User) {
    return this.work.withIssue(issueId, user, false, (db) =>
      rows<Checklist>(
        db,
        sql`SELECT c.id, c.name, coalesce(
        (SELECT jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'done', i.done) ORDER BY i.created_at, i.id)
          FROM checklist_items i WHERE i.checklist_id = c.id), '[]'::jsonb) AS items
        FROM issue_checklists c WHERE c.issue_id = ${issueId} ORDER BY c.created_at, c.id`,
      ),
    );
  }

  addChecklist(issueId: string, user: User, name: string) {
    return this.work.withIssue(issueId, user, true, async (db, project) => {
      requirePermission(project, "checklists");
      if (
        await one(
          db,
          sql`SELECT id FROM issue_checklists WHERE issue_id = ${issueId} OFFSET 19 LIMIT 1`,
        )
      )
        throw conflict("An issue can have at most 20 checklists.");
      return one<Checklist>(
        db,
        sql`INSERT INTO issue_checklists (issue_id, name)
        VALUES (${issueId}, ${name}) RETURNING id, name, '[]'::jsonb AS items`,
      );
    });
  }

  deleteChecklist(issueId: string, checklistId: string, user: User) {
    return this.work.withIssue(issueId, user, true, async (db, project) => {
      requirePermission(project, "checklists");
      if (
        !(await one(
          db,
          sql`DELETE FROM issue_checklists WHERE issue_id = ${issueId} AND id = ${checklistId} RETURNING id`,
        ))
      )
        throw notFound();
      return null;
    });
  }

  addChecklistItem(
    issueId: string,
    checklistId: string,
    user: User,
    title: string,
  ) {
    return this.work.withIssue(issueId, user, true, async (db, project) => {
      requirePermission(project, "checklists");
      if (
        await one(
          db,
          sql`SELECT i.id FROM checklist_items i JOIN issue_checklists c ON c.id = i.checklist_id
        WHERE c.issue_id = ${issueId} AND c.id = ${checklistId} OFFSET 99 LIMIT 1`,
        )
      )
        throw conflict("A checklist can have at most 100 items.");
      const item = await one<ChecklistItem>(
        db,
        sql`INSERT INTO checklist_items (checklist_id, title)
        SELECT id, ${title} FROM issue_checklists WHERE id = ${checklistId} AND issue_id = ${issueId}
        RETURNING id, title, done`,
      );
      if (!item) throw notFound();
      return item;
    });
  }

  changeChecklistItem(
    issueId: string,
    itemId: string,
    user: User,
    done?: boolean,
  ) {
    return this.work.withIssue(issueId, user, true, async (db, project) => {
      requirePermission(project, "checklists");
      const scope = sql`id = ${itemId} AND checklist_id IN (SELECT id FROM issue_checklists WHERE issue_id = ${issueId})`;
      const item = await one<ChecklistItem>(
        db,
        done === undefined
          ? sql`DELETE FROM checklist_items WHERE ${scope} RETURNING id, title, done`
          : sql`UPDATE checklist_items SET done = ${done} WHERE ${scope} RETURNING id, title, done`,
      );
      if (!item) throw notFound();
      return done === undefined ? null : item;
    });
  }

  attachments(issueId: string, user: User) {
    return this.work.withIssue(issueId, user, false, (db) =>
      rows<Attachment>(
        db,
        sql`SELECT ${fileFields} FROM issue_attachments WHERE issue_id = ${issueId} ORDER BY created_at, id`,
      ),
    );
  }

  upload(issueId: string, user: User, name: string, payload: string) {
    return this.work.withIssue(issueId, user, true, async (db, project) => {
      requirePermission(project, "attachments");
      const content = decodeAttachment(name, payload);
      const totals = await one<{ count: number; bytes: number }>(
        db,
        sql`SELECT
        count(*) FILTER (WHERE f.issue_id = ${issueId})::int AS count,
        coalesce(sum(f.size), 0)::int AS bytes
        FROM issue_attachments f JOIN issues i ON i.id = f.issue_id WHERE i.workspace_id = ${project.workspaceId}`,
      );
      if (
        totals &&
        (totals.count >= 20 ||
          totals.bytes + content.length > 64 * attachmentMaxBytes)
      )
        throw conflict(
          "The issue or workspace attachment limit has been reached.",
        );
      return one<Attachment>(
        db,
        sql`INSERT INTO issue_attachments (issue_id, uploader_id, name, size, content)
        VALUES (${issueId}, ${user.id}, ${name}, ${content.length}, ${content}) RETURNING ${fileFields}`,
      );
    });
  }

  download(issueId: string, fileId: string, user: User) {
    return this.work.withIssue(issueId, user, false, async (db) => {
      const file = await one<{ name: string; content: Buffer }>(
        db,
        sql`SELECT name, content FROM issue_attachments WHERE issue_id = ${issueId} AND id = ${fileId}`,
      );
      if (!file) throw notFound();
      return file;
    });
  }

  removeAttachment(issueId: string, fileId: string, user: User) {
    return this.work.withIssue(issueId, user, true, async (db, project) => {
      requirePermission(project, "attachments");
      const file = await one<{ uploader: string }>(
        db,
        sql`SELECT uploader_id AS uploader
        FROM issue_attachments WHERE issue_id = ${issueId} AND id = ${fileId}`,
      );
      if (!file) throw notFound();
      if (project.role !== "admin" && file.uploader !== user.id)
        throw forbidden();
      await db.execute(
        sql`DELETE FROM issue_attachments WHERE issue_id = ${issueId} AND id = ${fileId}`,
      );
      return null;
    });
  }

  sprints(projectId: string, user: User) {
    return this.work.withProject(projectId, user, false, (db) =>
      rows<Sprint>(
        db,
        sql`SELECT ${sprintFields} FROM sprints WHERE project_id = ${projectId}
        ORDER BY CASE state WHEN 'active' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END, start_date DESC, id`,
      ),
    );
  }

  saveSprint(
    projectId: string,
    user: User,
    input: SprintInput,
    sprintId?: string,
  ) {
    return this.work.withProject(projectId, user, true, async (db, project) => {
      requirePermission(project, "sprints");
      if (
        sprintId &&
        (await findSprint(db, projectId, sprintId)).state !== "draft"
      )
        throw conflict("Only draft sprints can be edited.");
      const { name, goal, startDate, endDate } = input;
      return one<Sprint>(
        db,
        sprintId
          ? sql`UPDATE sprints SET name = ${name}, goal = ${goal}, start_date = ${startDate}, end_date = ${endDate}
          WHERE id = ${sprintId} AND project_id = ${projectId} RETURNING ${sprintFields}`
          : sql`INSERT INTO sprints (project_id, name, goal, start_date, end_date)
          VALUES (${projectId}, ${name}, ${goal}, ${startDate}, ${endDate}) RETURNING ${sprintFields}`,
      );
    });
  }

  sprintHistory(projectId: string, sprintId: string, user: User) {
    return this.work.withProject(projectId, user, false, async (db) => {
      await findSprint(db, projectId, sprintId);
      return rows<SprintHistory>(
        db,
        sql`SELECT h.id::text, h.event, h.created_at AS "createdAt", coalesce((
          SELECT jsonb_agg(snapshot.value ORDER BY snapshot.ordinality)
          FROM jsonb_array_elements(h.issues) WITH ORDINALITY AS snapshot
          JOIN issues i ON i.id = (snapshot.value->>'id')::uuid AND i.project_id = ${projectId}
          WHERE ${issueVisible(user.id)}
        ), '[]'::jsonb) AS issues FROM sprint_history h
        WHERE h.sprint_id = ${sprintId} ORDER BY h.id DESC LIMIT 100`,
      );
    });
  }

  report(projectId: string, user: User, sprintId?: string) {
    return this.work.withProject(projectId, user, false, (db, project) => {
      requirePermission(project, "reports");
      return agileReport(db, project.id, user.id, sprintId);
    });
  }

  transitionSprint(
    projectId: string,
    sprintId: string,
    user: User,
    state: "active" | "completed" | "cancelled",
    reason?: string,
  ) {
    return this.work.withProject(projectId, user, true, async (db, project) => {
      requirePermission(project, "sprints");
      const sprint = await findSprint(db, projectId, sprintId);
      if (
        !openSprint(sprint) ||
        (state === "active" && sprint.state !== "draft") ||
        (state === "completed" && sprint.state !== "active")
      )
        throw conflict("The sprint cannot change to that state.");
      if (
        state === "active" &&
        (await one(
          db,
          sql`SELECT id FROM sprints WHERE project_id = ${projectId} AND state = 'active'`,
        ))
      )
        throw conflict("Complete or cancel the active sprint first.");
      const scope = sql`i.project_id = ${projectId} AND i.sprint_id = ${sprintId}`;
      await db.execute(sql`INSERT INTO sprint_history (sprint_id, actor_id, event, issues)
        SELECT ${sprintId}, ${user.id}, ${state}, coalesce(jsonb_agg(jsonb_build_object(
          'id', i.id, 'key', p.key || '-' || i.number, 'title', i.title, 'done', b.category = 'done') ORDER BY i.number), '[]'::jsonb)
        FROM issues i JOIN projects p ON p.id = i.project_id JOIN board_columns b ON b.project_id = i.project_id AND b.id = i.status
        WHERE ${scope}`);
      await notifySprint(db, sprintId, state, user.id);
      if (state !== "active") {
        await db.execute(sql`WITH moved AS (
          UPDATE issues i SET sprint_id = NULL, version = version + 1, updated_at = now()
          FROM board_columns b WHERE ${scope} AND b.project_id = i.project_id AND b.id = i.status
          AND (${state}::text = 'cancelled' OR b.category <> 'done') RETURNING i.id, i.version)
          INSERT INTO domain_events (issue_id, user_id, type, version) SELECT id, ${user.id}, 'issue.sprint', version FROM moved`);
      }
      return one<Sprint>(
        db,
        sql`UPDATE sprints SET state = ${state},
        started_at = CASE WHEN ${state}::text = 'active' THEN now() ELSE started_at END,
        closed_at = CASE WHEN ${state}::text <> 'active' THEN now() ELSE NULL END, close_reason = ${reason ?? null}
        WHERE id = ${sprintId} AND project_id = ${projectId} RETURNING ${sprintFields}`,
      );
    });
  }

  assignSprint(
    issueId: string,
    user: User,
    sprintId: string | null,
    version: number,
  ) {
    return this.work.withIssue(issueId, user, true, async (db, project) => {
      requirePermission(project, "sprintScope");
      const issue = await one<{ sprintId: string | null; version: number }>(
        db,
        sql`SELECT
        sprint_id AS "sprintId", version FROM issues WHERE id = ${issueId}`,
      );
      if (!issue) throw notFound();
      if (issue.version !== version)
        throw new ApiError(
          "STALE_VERSION",
          "Reload the issue before retrying.",
          412,
        );
      if (issue.sprintId === sprintId) return null;
      if (
        (sprintId && !openSprint(await findSprint(db, project.id, sprintId))) ||
        (issue.sprintId &&
          !openSprint(await findSprint(db, project.id, issue.sprintId)))
      )
        throw conflict(
          "Issue scope can only change in draft or active sprints.",
        );
      await db.execute(
        sql`UPDATE issues SET sprint_id = ${sprintId}, version = version + 1, updated_at = now() WHERE id = ${issueId}`,
      );
      await db.execute(sql`INSERT INTO domain_events (issue_id, user_id, type, version, payload)
        VALUES (${issueId}, ${user.id}, 'issue.sprint', ${version + 1}, jsonb_build_object(
          'from', ${issue.sprintId}::uuid, 'to', ${sprintId}::uuid))`);
      return null;
    });
  }

  rules(projectId: string, user: User) {
    return this.work.withProject(
      projectId,
      user,
      false,
      async (db, project) => {
        requirePermission(project, "automation");
        const rules = await rows<{
          id: string;
          enabled: boolean;
          ownerId: string;
          definition: AutomationInput;
        }>(
          db,
          sql`SELECT ${ruleFields} FROM automation_rules WHERE project_id = ${projectId} ORDER BY created_at, id`,
        );
        return rules.map(({ definition, ...row }): AutomationRule => ({
          ...definition,
          ...row,
        }));
      },
    );
  }

  addRule(projectId: string, user: User, definition: AutomationInput) {
    return this.work.withProject(projectId, user, true, async (db, project) => {
      requirePermission(project, "automation");
      requirePermission(project, "issues");
      const columns = [
        definition.status,
        definition.action.type === "status"
          ? definition.action.value
          : undefined,
      ];
      for (const column of columns) {
        if (
          column &&
          !(await one(
            db,
            sql`SELECT id FROM board_columns WHERE project_id = ${projectId} AND id = ${column}`,
          ))
        )
          throw notFound();
      }
      if (
        await one(
          db,
          sql`SELECT id FROM automation_rules WHERE project_id = ${projectId} OFFSET 29 LIMIT 1`,
        )
      )
        throw conflict("A project can have at most 30 automation rules.");
      const rule = await one<{ id: string; enabled: boolean; ownerId: string }>(
        db,
        sql`INSERT INTO automation_rules
        (project_id, owner_id, name, definition) VALUES (${projectId}, ${user.id}, ${definition.name}, ${JSON.stringify(definition)}::jsonb)
        RETURNING id, enabled, owner_id AS "ownerId"`,
      );
      return { ...definition, ...rule };
    });
  }

  changeRule(projectId: string, ruleId: string, user: User, enabled?: boolean) {
    return this.work.withProject(projectId, user, true, async (db, project) => {
      requirePermission(project, "automation");
      if (enabled === true) requirePermission(project, "issues");
      const scope = sql`project_id = ${projectId} AND id = ${ruleId} AND (owner_id = ${user.id} OR ${project.role}::text = 'admin')`;
      const rule = await one(
        db,
        enabled === undefined
          ? sql`DELETE FROM automation_rules WHERE ${scope} RETURNING id`
          : sql`UPDATE automation_rules SET enabled = ${enabled} WHERE ${scope} RETURNING id`,
      );
      if (!rule) throw notFound();
      return null;
    });
  }

  automationRuns(projectId: string, user: User) {
    return this.work.withProject(projectId, user, false, (db, project) => {
      requirePermission(project, "automation");
      return rows<AutomationRun>(
        db,
        sql`SELECT r.id::text, r.rule_name AS "ruleName", p.key || '-' || i.number AS "issueKey",
        r.outcome, r.created_at AS "createdAt" FROM automation_runs r JOIN projects p ON p.id = r.project_id
        JOIN issues i ON i.id = r.issue_id WHERE r.project_id = ${projectId}
        AND ${issueVisible(user.id)} ORDER BY r.id DESC LIMIT 100`,
      );
    });
  }
}
