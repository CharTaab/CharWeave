import {
  Body,
  Controller,
  Get,
  HttpCode,
  Injectable,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import { one, rows, sql } from "@charweave/db";
import type { Executor } from "@charweave/db";
import type {
  IssueNotification,
  NotificationKind,
  Page,
  User,
} from "@charweave/contracts";
import {
  notificationId,
  notificationPreferencesInput,
  notificationQuery,
} from "@charweave/contracts";
import { Accounts } from "./accounts.js";
import { issueVisible } from "./issue-access.js";
import { notFound, parse, respond } from "./http.js";
import { Store } from "./store.js";

type Sql = ReturnType<typeof sql>;

async function queue(
  db: Executor,
  kind: NotificationKind,
  scope: Sql,
  eventKey: Sql,
  recipient: Sql,
  actor?: string,
) {
  await db.execute(sql`INSERT INTO issue_notifications (user_id, issue_id, kind, event_key)
    SELECT m.user_id, i.id, ${kind}, ${eventKey}
    FROM issues i JOIN project_members m ON m.project_id = i.project_id AND ${recipient}
    JOIN users u ON u.id = m.user_id AND u.state = 'active'
    JOIN credentials c ON c.user_id = m.user_id AND c.temporary_until IS NULL
    LEFT JOIN notification_preferences p ON p.user_id = m.user_id
    WHERE ${scope} AND i.archived_at IS NULL AND ${issueVisible(sql`m.user_id`)}
      AND (${actor ?? null}::uuid IS DISTINCT FROM m.user_id)
      AND NOT (${kind} = ANY(coalesce(p.disabled, ARRAY[]::text[])))
      AND NOT EXISTS (SELECT 1 FROM issue_notifications n WHERE n.user_id = m.user_id AND n.issue_id = i.id
        AND n.kind = ${kind} AND n.event_key = ${eventKey})
    ${kind === "due" ? sql`LIMIT 500` : sql``}
    ON CONFLICT (user_id, issue_id, kind, event_key) DO NOTHING`);
}

export function notifyAssignee(
  db: Executor,
  issueId: string,
  version: number,
  actor: string,
) {
  return queue(
    db,
    "assignment",
    sql`i.id = ${issueId}`,
    sql`${String(version)}`,
    sql`m.user_id = i.assignee_id`,
    actor,
  );
}

export async function notifyMentions(
  db: Executor,
  issueId: string,
  commentId: string,
  body: string,
  actor: string,
) {
  const mentions = new Set(
    Array.from(
      body.matchAll(
        /(?:^|[^\p{L}\p{N}_.@-])@([a-z0-9][a-z0-9._-]{2,31})(?![a-z0-9._-])/giu,
      ),
      (match) => match[1]!.toLowerCase().replace(/\.+$/, ""),
    ),
  );
  if (!mentions.size) return;
  await queue(
    db,
    "mention",
    sql`i.id = ${issueId}`,
    sql`${commentId}`,
    sql`m.user_id IN (SELECT id FROM users WHERE username IN (${sql.join(
      [...mentions].map((name) => sql`${name}`),
      sql`, `,
    )}))`,
    actor,
  );
}

export function notifySprint(
  db: Executor,
  sprintId: string,
  state: string,
  actor: string,
) {
  return queue(
    db,
    "sprint",
    sql`i.sprint_id = ${sprintId}`,
    sql`${`${sprintId}:${state}`}`,
    sql`m.user_id = i.assignee_id`,
    actor,
  );
}

export function notifyDueIssues(db: Executor) {
  return queue(
    db,
    "due",
    sql`i.due_date BETWEEN (now() AT TIME ZONE 'UTC')::date AND (now() AT TIME ZONE 'UTC')::date + 1
    AND EXISTS (SELECT 1 FROM board_columns b WHERE b.project_id = i.project_id AND b.id = i.status AND b.category <> 'done')`,
    sql`i.due_date::text`,
    sql`m.user_id = i.assignee_id`,
  );
}

function inboxScope(userId: string) {
  return sql`n.user_id = ${userId} AND EXISTS (
    SELECT 1 FROM project_members m WHERE m.project_id = i.project_id AND m.user_id = ${userId}
  ) AND ${issueVisible(userId)}`;
}

@Injectable()
export class Notifications {
  constructor(private readonly store: Store) {}

  async list(user: User, cursor?: string): Promise<Page<IssueNotification>> {
    const items = await rows<IssueNotification>(
      this.store.db,
      sql`SELECT n.id::text, n.kind, n.created_at AS "createdAt",
      n.read_at AS "readAt", i.project_id AS "projectId", i.id AS "issueId", p.key || '-' || i.number AS key, i.title
      FROM issue_notifications n JOIN issues i ON i.id = n.issue_id JOIN projects p ON p.id = i.project_id
      WHERE ${inboxScope(user.id)} AND ${cursor ? sql`n.id < ${cursor}::bigint` : sql`true`}
      ORDER BY n.id DESC LIMIT 41`,
    );
    return {
      items: items.slice(0, 40),
      nextCursor: items.length > 40 ? items[39]!.id : null,
    };
  }

  async unread(user: User) {
    const result = await one<{ unread: boolean }>(
      this.store.db,
      sql`SELECT EXISTS (
      SELECT 1 FROM issue_notifications n JOIN issues i ON i.id = n.issue_id
      WHERE ${inboxScope(user.id)} AND n.read_at IS NULL
    ) AS unread`,
    );
    return result?.unread ?? false;
  }

  async read(user: User, id?: string) {
    const result = await this.store.db.execute(sql`UPDATE issue_notifications n
      SET read_at = coalesce(n.read_at, now()) FROM issues i
      WHERE i.id = n.issue_id AND ${inboxScope(user.id)}
      AND ${id ? sql`n.id = ${id}::bigint` : sql`n.read_at IS NULL`}`);
    if (id && !result.rowCount) throw notFound();
    return null;
  }

  async preferences(user: User) {
    return (
      (await one<{ disabled: NotificationKind[] }>(
        this.store.db,
        sql`SELECT disabled FROM notification_preferences WHERE user_id = ${user.id}`,
      )) ?? { disabled: [] }
    );
  }

  async savePreferences(user: User, disabled: NotificationKind[]) {
    await this.store.db
      .execute(sql`INSERT INTO notification_preferences (user_id, disabled)
      VALUES (${user.id}, ARRAY[${sql.join(
        disabled.map((item) => sql`${item}`),
        sql`, `,
      )}]::text[])
      ON CONFLICT (user_id) DO UPDATE SET disabled = EXCLUDED.disabled`);
    return { disabled };
  }
}

@Controller("notifications")
export class NotificationsController {
  constructor(
    private readonly accounts: Accounts,
    private readonly notifications: Notifications,
  ) {}

  @Get()
  list(@Req() r: FastifyRequest, @Query() query: unknown) {
    return this.accounts.runAs(r, {}, async ({ user }) =>
      respond(
        r,
        await this.notifications.list(
          user,
          parse(notificationQuery, query).cursor,
        ),
      ),
    );
  }

  @Get("unread")
  unread(@Req() r: FastifyRequest) {
    return this.accounts.runAs(r, {}, async ({ user }) =>
      respond(r, await this.notifications.unread(user)),
    );
  }

  @Get("preferences")
  preferences(@Req() r: FastifyRequest) {
    return this.accounts.runAs(r, {}, async ({ user }) =>
      respond(r, await this.notifications.preferences(user)),
    );
  }

  @Patch("preferences")
  updatePreferences(@Req() r: FastifyRequest, @Body() body: unknown) {
    return this.accounts.runAs(r, { write: true }, async ({ user }) =>
      respond(
        r,
        await this.notifications.savePreferences(
          user,
          parse(notificationPreferencesInput, body).disabled,
        ),
      ),
    );
  }

  @Post("read-all")
  @HttpCode(200)
  readAll(@Req() r: FastifyRequest) {
    return this.accounts.runAs(r, { write: true }, async ({ user }) =>
      respond(r, await this.notifications.read(user)),
    );
  }

  @Post(":id/read")
  @HttpCode(200)
  markRead(@Req() r: FastifyRequest, @Param("id") id: string) {
    return this.accounts.runAs(r, { write: true }, async ({ user }) =>
      respond(
        r,
        await this.notifications.read(user, parse(notificationId, id)),
      ),
    );
  }
}
