import { Injectable } from "@nestjs/common";
import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import { argon2id, hash, verify } from "argon2";
import { one, rows, sql } from "@charweave/db";
import type { Executor } from "@charweave/db";
import type {
  Account,
  AccountAccess,
  AuditEvent,
  EditAccount,
  Session,
  User,
} from "@charweave/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";
import {
  ApiError,
  conflict,
  forbidden,
  notFound,
  unauthorized,
} from "./http.js";
import { publicOrigin } from "./config.js";
import { Mfa } from "./mfa.js";
import { Store } from "./store.js";

const cookie = () =>
  publicOrigin().startsWith("https:") ? "__Host-cw_session" : "cw_session";
const randomToken = () => randomBytes(32).toString("base64url");
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const cookieOptions = () => ({
  httpOnly: true,
  path: "/",
  sameSite: "strict" as const,
  secure: publicOrigin().startsWith("https:"),
});
const day = 24 * 60 * 60;
const passwordOptions = {
  type: argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;
const hashPassword = (value: string) => hash(value, passwordOptions);
const userColumns = sql`u.id, u.username, u.display_name AS "displayName", u.is_admin AS "isAdmin",
  (c.temporary_until IS NOT NULL) AS "mustChangePassword"`;
const accountColumns = sql`${userColumns}, u.email, u.state, u.revision,
  EXISTS (SELECT 1 FROM mfa_factors f WHERE f.user_id = u.id AND f.enrolled_at IS NOT NULL) AS "mfaEnabled"`;
const accountSource = sql`FROM users u JOIN credentials c ON c.user_id = u.id`;

export async function audit(
  db: Executor,
  action: string,
  targetId: string,
  actorId: string | null,
  requestId?: string,
  reason?: string,
) {
  await db.execute(sql`INSERT INTO audit_events (action, target_id, actor_id, source, request_id, reason)
    VALUES (${action}, ${targetId}, ${actorId}, ${actorId ? "api" : "cli"}, ${requestId ?? null}, ${reason ?? null})`);
}

export function requireOrigin(request: FastifyRequest) {
  if (request.headers.origin !== publicOrigin()) throw forbidden();
}

function requireCsrf(request: FastifyRequest, csrfToken: string) {
  requireOrigin(request);
  const supplied = request.headers["x-csrf-token"];
  if (
    typeof supplied !== "string" ||
    !/^[\w-]{43}$/.test(supplied) ||
    !timingSafeEqual(Buffer.from(supplied), Buffer.from(csrfToken))
  )
    throw forbidden();
}

export function requireAdmin(user: User) {
  if (!user.isAdmin) throw forbidden();
}

export async function createAccount(
  store: Store,
  input: {
    username: string;
    email: string;
    displayName: string;
    password: string;
    activate: boolean;
  },
  actor?: { id: string; requestId: string },
) {
  const passwordHash = await hashPassword(input.password);
  const create = () =>
    store.db.transaction(async (tx) => {
      if (!actor) {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(70829, 2)`);
        const admin = await one(
          tx,
          sql`SELECT id FROM users WHERE is_admin LIMIT 1`,
        );
        if (admin)
          throw conflict("An installation administrator already exists.");
      }
      const account = await one<Account>(
        tx,
        sql`INSERT INTO users (username, email, display_name, is_admin, state)
      VALUES (${input.username}, ${input.email}, ${input.displayName}, ${!actor}, ${!actor || input.activate ? "active" : "provisioned"})
      ON CONFLICT (username) DO NOTHING
      RETURNING id, username, email, display_name AS "displayName", is_admin AS "isAdmin", state, revision,
        ${Boolean(actor)}::boolean AS "mustChangePassword", false AS "mfaEnabled"`,
      );
      if (!account) throw conflict("That username is already in use.");
      const temporaryUntil = actor ? new Date(Date.now() + day * 1000) : null;
      await tx.execute(sql`INSERT INTO credentials (user_id, password_hash, temporary_until)
      VALUES (${account.id}, ${passwordHash}, ${temporaryUntil?.toISOString() ?? null})`);
      await audit(
        tx,
        actor ? "account.create" : "admin.enroll",
        account.id,
        actor?.id ?? null,
        actor?.requestId,
      );
      return account;
    });
  return actor ? create() : store.withAccess(true, create);
}

export async function recoverAdmin(
  store: Store,
  username: string,
  reason: string,
  replacement: string,
) {
  const encoded = await hashPassword(replacement);
  return store.withAccess(true, async () => {
    const db = store.db;
    const admin = await one<{ id: string }>(
      db,
      sql`SELECT id FROM users WHERE username = ${username} AND is_admin AND state = 'active'`,
    );
    if (!admin) throw notFound();
    await db.execute(
      sql`UPDATE credentials SET password_hash = ${encoded}, temporary_until = NULL WHERE user_id = ${admin.id}`,
    );
    await db.execute(sql`DELETE FROM mfa_factors WHERE user_id = ${admin.id}`);
    await db.execute(sql`DELETE FROM sessions WHERE user_id = ${admin.id}`);
    await db.execute(
      sql`UPDATE users SET revision = revision + 1 WHERE id = ${admin.id}`,
    );
    await audit(db, "admin.recover", admin.id, null, undefined, reason);
    return admin.id;
  });
}

@Injectable()
export class Accounts {
  private readonly attempts = new Map<
    string,
    { count: number; until: number }
  >();
  private hashing = 0;
  private dummyHash?: Promise<string>;

  constructor(
    private readonly store: Store,
    private readonly mfa: Mfa,
  ) {}

  async setupStatus() {
    const admin = await one(
      this.store.db,
      sql`SELECT id FROM users WHERE is_admin LIMIT 1`,
    );
    return { required: !admin };
  }

  private recordAttempt(key: string) {
    const now = Date.now();
    const limit = this.attempts.get(key);
    if (this.attempts.size >= 1000) {
      for (const [name, attempt] of this.attempts) {
        if (attempt.until <= now) this.attempts.delete(name);
      }
    }
    if (
      (limit && limit.until > now && limit.count >= 8) ||
      (!limit && this.attempts.size >= 1000)
    ) {
      throw new ApiError(
        "RATE_LIMITED",
        "Too many password attempts. Try again shortly.",
        429,
      );
    }
    this.attempts.set(
      key,
      limit && limit.until > now
        ? { count: limit.count + 1, until: limit.until }
        : { count: 1, until: now + 5 * 60 * 1000 },
    );
  }

  private async verifyPassword(key: string, plain: string, encoded?: string) {
    if (this.hashing >= 4)
      throw new ApiError(
        "RATE_LIMITED",
        "Too many password attempts. Try again shortly.",
        429,
      );
    this.recordAttempt(key);
    this.hashing++;
    try {
      const candidate =
        encoded ?? (await (this.dummyHash ??= hashPassword(randomToken())));
      return (await verify(candidate, plain)) && Boolean(encoded);
    } finally {
      this.hashing--;
    }
  }

  async confirmPassword(userId: string, password: string) {
    const key = `confirm:${userId}`;
    const credential = await one<{ hash: string }>(
      this.store.db,
      sql`SELECT password_hash AS hash FROM credentials WHERE user_id = ${userId}`,
    );
    if (!(await this.verifyPassword(key, password, credential?.hash)))
      throw new ApiError(
        "INVALID_CREDENTIALS",
        "The current password is incorrect.",
        401,
      );
    this.attempts.delete(key);
  }

  private async newSession(db: Executor, user: User, mfaEnabled: boolean) {
    const token = randomToken();
    const csrfToken = randomToken();
    const maxAge = user.isAdmin || user.mustChangePassword ? day : day * 7;
    await db.execute(sql`INSERT INTO sessions (token_digest, user_id, csrf_token, expires_at, mfa_verified)
      VALUES (${digest(token)}, ${user.id}, ${csrfToken}, now() + ${maxAge} * interval '1 second', ${mfaEnabled})`);
    return {
      token,
      session: { user, csrfToken, mfaEnabled },
      maxAge,
    };
  }

  private sendSession(
    reply: FastifyReply,
    result: { token: string; session: Session; maxAge: number },
  ) {
    reply.setCookie(cookie(), result.token, {
      ...cookieOptions(),
      maxAge: result.maxAge,
    });
    return result.session;
  }

  async login(
    username: string,
    plain: string,
    reply: FastifyReply,
    code?: string,
  ) {
    const account = await one<User & { hash: string; expired: boolean }>(
      this.store.db,
      sql`
      SELECT ${userColumns}, c.password_hash AS hash, COALESCE(c.temporary_until <= now(), false) AS expired
      FROM users u JOIN credentials c ON c.user_id = u.id WHERE u.username = ${username} AND u.state = 'active'`,
    );
    const valid = await this.verifyPassword(
      `login:${username}`,
      plain,
      account?.hash,
    );
    if (!valid || !account || account.expired) {
      throw new ApiError(
        "INVALID_CREDENTIALS",
        "The username or password is invalid or expired.",
        401,
      );
    }
    const result = await this.store.withAccess(false, async () => {
      const current = await one<User & { hash: string }>(
        this.store.db,
        sql`
        SELECT ${userColumns}, c.password_hash AS hash ${accountSource}
        WHERE u.id = ${account.id} AND u.username = ${username} AND u.state = 'active'
          AND (c.temporary_until IS NULL OR c.temporary_until > now())`,
      );
      if (current?.hash !== account.hash) throw unauthorized();
      const { hash: _hash, ...user } = current;
      const factor = await this.mfa.factor(this.store.db, user.id);
      if (factor?.enabled) {
        if (!code)
          throw new ApiError(
            "MFA_REQUIRED",
            "Enter an authenticator or recovery code.",
            401,
          );
        await this.mfa.authenticate(this.store.db, user.id, factor, code);
      }
      return this.newSession(this.store.db, user, Boolean(factor?.enabled));
    });
    this.attempts.delete(`login:${username}`);
    return this.sendSession(reply, result);
  }

  async session(
    request: FastifyRequest,
    options: { write?: boolean; limited?: boolean; touch?: boolean } = {},
  ): Promise<Session> {
    const token = request.cookies[cookie()];
    if (request.headers.authorization || !token || !/^[\w-]{43}$/.test(token))
      throw unauthorized();
    const row = await one<
      User & {
        csrfToken: string;
        touch: boolean;
        verified: boolean;
        enabled: boolean;
      }
    >(
      this.store.db,
      sql`
      SELECT ${userColumns}, s.csrf_token AS "csrfToken", (s.last_seen_at < now() - interval '1 minute') AS touch,
        s.mfa_verified AS verified, EXISTS (SELECT 1 FROM mfa_factors f WHERE f.user_id = u.id AND f.enrolled_at IS NOT NULL) AS enabled
      FROM sessions s JOIN users u ON s.user_id = u.id JOIN credentials c ON c.user_id = u.id
      WHERE s.token_digest = ${digest(token)}
        AND u.state = 'active' AND s.expires_at > now() AND (c.temporary_until IS NULL OR c.temporary_until > now())
        AND s.last_seen_at > now() - CASE WHEN u.is_admin OR c.temporary_until IS NOT NULL
          THEN interval '30 minutes' ELSE interval '8 hours' END`,
    );
    if (!row || (row.enabled && !row.verified)) throw unauthorized();
    if (options.write) requireCsrf(request, row.csrfToken);
    if (!options.limited && row.mustChangePassword) {
      throw new ApiError(
        "PASSWORD_CHANGE_REQUIRED",
        "Change your temporary password to continue.",
        403,
      );
    }
    if (row.touch && options.touch !== false) {
      await this.store.db.execute(
        sql`UPDATE sessions SET last_seen_at = now() WHERE token_digest = ${digest(token)}`,
      );
    }
    const {
      csrfToken,
      touch: _touch,
      verified: _verified,
      enabled,
      ...user
    } = row;
    return { user, csrfToken, mfaEnabled: enabled };
  }

  runAs<T>(
    request: FastifyRequest,
    options: {
      write?: boolean;
      limited?: boolean;
      exclusive?: boolean;
      touch?: boolean;
    },
    action: (session: Session) => Promise<T>,
  ) {
    if (
      request.headers.authorization ||
      !/^[\w-]{43}$/.test(request.cookies[cookie()] ?? "")
    ) {
      throw unauthorized();
    }
    if (options.write) requireOrigin(request);
    return this.store.withAccess(Boolean(options.exclusive), async () => {
      return action(await this.session(request, options));
    });
  }

  async logout(request: FastifyRequest, reply: FastifyReply) {
    await this.runAs(
      request,
      { write: true, limited: true, exclusive: true },
      async () => {
        const token = request.cookies[cookie()]!;
        await this.store.db.execute(
          sql`DELETE FROM sessions WHERE token_digest = ${digest(token)}`,
        );
      },
    );
    reply.clearCookie(cookie(), cookieOptions());
  }

  async changePassword(
    request: FastifyRequest,
    reply: FastifyReply,
    current: string,
    replacement: string,
  ) {
    const { user } = await this.session(request, {
      write: true,
      limited: true,
    });
    const credential = await one<{ hash: string }>(
      this.store.db,
      sql`
      SELECT password_hash AS hash FROM credentials WHERE user_id = ${user.id}`,
    );
    if (
      !(await this.verifyPassword(
        `change:${user.id}`,
        current,
        credential?.hash,
      ))
    ) {
      throw new ApiError(
        "INVALID_CREDENTIALS",
        "The current password is incorrect.",
        401,
      );
    }
    if (current === replacement)
      throw new ApiError("INVALID_INPUT", "Choose a different password.", 400);
    const replacementHash = await hashPassword(replacement);
    const result = await this.runAs(
      request,
      { write: true, limited: true, exclusive: true },
      async ({ user: confirmed, mfaEnabled }) => {
        const tx = this.store.db;
        const updated = await one(
          tx,
          sql`UPDATE credentials SET password_hash = ${replacementHash}, temporary_until = NULL
        WHERE user_id = ${confirmed.id} AND password_hash = ${credential!.hash} RETURNING user_id`,
        );
        if (!updated) throw conflict("The credentials changed. Sign in again.");
        await tx.execute(sql`DELETE FROM sessions WHERE user_id = ${user.id}`);
        await tx.execute(
          sql`UPDATE users SET revision = revision + 1 WHERE id = ${user.id}`,
        );
        await audit(
          tx,
          "account.password_change",
          user.id,
          user.id,
          request.id,
        );
        return this.newSession(
          tx,
          { ...confirmed, mustChangePassword: false },
          mfaEnabled,
        );
      },
    );
    this.attempts.delete(`change:${user.id}`);
    return this.sendSession(reply, result);
  }

  async startMfa(request: FastifyRequest, password: string) {
    const options = { write: true, limited: true } as const;
    const { user } = await this.session(request, options);
    this.checkMfaEligibility(user);
    const credential = await one<{ hash: string }>(
      this.store.db,
      sql`
      SELECT password_hash AS hash FROM credentials WHERE user_id = ${user.id}`,
    );
    if (
      !(await this.verifyPassword(
        `mfa-enroll:${user.id}`,
        password,
        credential?.hash,
      ))
    ) {
      throw new ApiError(
        "INVALID_CREDENTIALS",
        "The current password is incorrect.",
        401,
      );
    }
    return this.runAs(
      request,
      { ...options, exclusive: true },
      async ({ user: confirmed }) => {
        this.checkMfaEligibility(confirmed);
        this.attempts.delete(`mfa-enroll:${confirmed.id}`);
        return this.mfa.begin(this.store.db, confirmed.id);
      },
    );
  }

  async confirmMfa(request: FastifyRequest, reply: FastifyReply, code: string) {
    const result = await this.runAs(
      request,
      { write: true, limited: true, exclusive: true },
      async ({ user }) => {
        this.checkMfaEligibility(user);
        this.recordAttempt(`mfa-confirm:${user.id}`);
        const db = this.store.db;
        const recoveryCodes = await this.mfa.confirm(db, user.id, code);
        await db.execute(sql`DELETE FROM sessions WHERE user_id = ${user.id}`);
        await db.execute(
          sql`UPDATE users SET revision = revision + 1 WHERE id = ${user.id}`,
        );
        await audit(db, "account.mfa_enroll", user.id, user.id, request.id);
        return {
          recoveryCodes,
          session: await this.newSession(db, user, true),
        };
      },
    );
    this.attempts.delete(`mfa-confirm:${result.session.session.user.id}`);
    return {
      session: this.sendSession(reply, result.session),
      recoveryCodes: result.recoveryCodes,
    };
  }

  async disableMfa(
    request: FastifyRequest,
    reply: FastifyReply,
    password: string,
    code: string,
  ) {
    const result = await this.runAs(
      request,
      { write: true, exclusive: true },
      async ({ user, mfaEnabled }) => {
        if (!mfaEnabled)
          throw conflict("Two-factor authentication is already off.");
        const db = this.store.db;
        const credential = await one<{ hash: string }>(
          db,
          sql`SELECT password_hash AS hash FROM credentials WHERE user_id = ${user.id}`,
        );
        const attempt = `mfa-disable:${user.id}`;
        if (!(await this.verifyPassword(attempt, password, credential?.hash))) {
          throw new ApiError(
            "INVALID_CREDENTIALS",
            "The current password is incorrect.",
            401,
          );
        }
        const factor = await this.mfa.factor(db, user.id);
        if (!factor?.enabled)
          throw conflict("Two-factor authentication is already off.");
        await this.mfa.authenticate(db, user.id, factor, code);
        await db.execute(
          sql`DELETE FROM mfa_factors WHERE user_id = ${user.id}`,
        );
        await db.execute(sql`DELETE FROM sessions WHERE user_id = ${user.id}`);
        await db.execute(
          sql`UPDATE users SET revision = revision + 1 WHERE id = ${user.id}`,
        );
        await audit(db, "account.mfa_disable", user.id, user.id, request.id);
        this.attempts.delete(attempt);
        return this.newSession(db, user, false);
      },
    );
    return this.sendSession(reply, result);
  }

  private checkMfaEligibility(user: User) {
    if (user.mustChangePassword)
      throw new ApiError(
        "PASSWORD_CHANGE_REQUIRED",
        "Change your temporary password to continue.",
        403,
      );
  }

  listUsers(query: string) {
    return rows<Account>(
      this.store.db,
      sql`SELECT ${accountColumns} ${accountSource}
      WHERE ${query} = '' OR strpos(u.username, lower(${query})) > 0
        OR strpos(lower(u.display_name), lower(${query})) > 0 OR strpos(lower(u.email), lower(${query})) > 0
      ORDER BY (u.username = lower(${query})) DESC, u.username LIMIT 100`,
    );
  }

  async account(id: string) {
    const account = await one<Account>(
      this.store.db,
      sql`SELECT ${accountColumns} ${accountSource} WHERE u.id = ${id}`,
    );
    if (!account) throw notFound();
    return account;
  }

  private async checkRevision(id: string, revision: number) {
    const account = await this.account(id);
    if (account.revision !== revision) {
      throw new ApiError(
        "STALE_VERSION",
        "This account has changed. Reopen it and try again.",
        412,
      );
    }
    return account;
  }

  async edit(
    id: string,
    revision: number,
    input: EditAccount,
    actor: User,
    requestId: string,
  ) {
    const account = await this.checkRevision(id, revision);
    if (account.state === "archived")
      throw conflict("Archived accounts are read-only.");
    const updated = { ...account, ...input };
    if (updated.username !== account.username) {
      const duplicate = await one(
        this.store.db,
        sql`SELECT id FROM users WHERE username = ${updated.username}`,
      );
      if (duplicate) throw conflict("That username is already in use.");
    }
    await this.store.db
      .execute(sql`UPDATE users SET username = ${updated.username}, display_name = ${updated.displayName},
      email = ${updated.email}, revision = revision + 1 WHERE id = ${id}`);
    if (updated.username !== account.username) {
      await this.store.db.execute(
        sql`DELETE FROM sessions WHERE user_id = ${id}`,
      );
    }
    await audit(this.store.db, "account.edit", id, actor.id, requestId);
    return this.account(id);
  }

  async changeState(
    id: string,
    revision: number,
    action: "activate" | "suspend" | "reactivate" | "archive",
    actor: User,
    requestId: string,
    reason: string,
  ) {
    const db = this.store.db;
    const account = await this.checkRevision(id, revision);
    const transitions = {
      activate: { from: ["provisioned"], to: "active" },
      reactivate: { from: ["suspended"], to: "active" },
      suspend: { from: ["active"], to: "suspended" },
      archive: { from: ["provisioned", "suspended"], to: "archived" },
    } as const;
    const { from, to } = transitions[action];
    if (account.isAdmin || id === actor.id) throw forbidden();
    if (!(from as readonly string[]).includes(account.state))
      throw conflict(
        "This action is unavailable for the current account status.",
      );

    if (action === "suspend") {
      const hasResponsibility = await one(
        db,
        sql`
        SELECT 1 FROM project_members m
        WHERE m.user_id = ${id} AND m.role = 'admin' AND NOT EXISTS (
          SELECT 1 FROM project_members other JOIN users u ON u.id = other.user_id
          WHERE other.project_id = m.project_id AND other.user_id <> ${id}
            AND other.role = 'admin' AND u.state = 'active')
        UNION ALL
        SELECT 1 FROM workspace_members m
        WHERE m.user_id = ${id} AND m.role = 'admin' AND NOT EXISTS (
          SELECT 1 FROM workspace_members other JOIN users u ON u.id = other.user_id
          WHERE other.workspace_id = m.workspace_id AND other.user_id <> ${id}
            AND other.role = 'admin' AND u.state = 'active')
        LIMIT 1`,
      );
      if (hasResponsibility)
        throw conflict(
          "Assign another active administrator to this account’s projects or workspaces before suspending it.",
        );
    }
    if (action === "activate") {
      await db.execute(sql`UPDATE credentials SET temporary_until = now() + interval '1 day'
        WHERE user_id = ${id} AND temporary_until IS NOT NULL`);
    }
    await db.execute(
      sql`UPDATE users SET state = ${to}, revision = revision + 1 WHERE id = ${id}`,
    );
    await db.execute(sql`DELETE FROM sessions WHERE user_id = ${id}`);
    await audit(db, `account.${action}`, id, actor.id, requestId, reason);
    return this.account(id);
  }

  async manageCredentials(
    id: string,
    revision: number,
    actor: User,
    requestId: string,
    reason: string,
    change:
      | { kind: "reset_password"; password: string }
      | { kind: "revoke_sessions" | "reset_mfa" },
  ) {
    const db = this.store.db;
    const account = await this.checkRevision(id, revision);
    if (account.isAdmin || id === actor.id) throw forbidden();
    if (account.state === "archived")
      throw conflict("Archived accounts are read-only.");
    if (change.kind === "reset_password") {
      const encoded = await hashPassword(change.password);
      await db.execute(sql`UPDATE credentials SET password_hash = ${encoded}, temporary_until = now() + interval '1 day'
        WHERE user_id = ${id}`);
    }
    if (change.kind === "reset_mfa") {
      if (!account.mfaEnabled)
        throw conflict("This account has no enrolled factor.");
      await db.execute(sql`DELETE FROM mfa_factors WHERE user_id = ${id}`);
    }
    await db.execute(sql`DELETE FROM sessions WHERE user_id = ${id}`);
    await db.execute(
      sql`UPDATE users SET revision = revision + 1 WHERE id = ${id}`,
    );
    await audit(db, `account.${change.kind}`, id, actor.id, requestId, reason);
    return this.account(id);
  }

  async access(id: string, actor: User): Promise<AccountAccess> {
    const account = await this.account(id);
    const db = this.store.db;
    const workspaceGrants = await rows<
      AccountAccess["workspaceGrants"][number]
    >(
      db,
      sql`
      SELECT w.id, w.name, m.role FROM workspace_members m JOIN workspaces w ON w.id = m.workspace_id
      JOIN workspace_members own ON own.workspace_id = w.id AND own.user_id = ${actor.id}
      WHERE m.user_id = ${id} AND (m.user_id = ${actor.id} OR own.role = 'admin') ORDER BY w.name, w.id LIMIT 100`,
    );
    const projectGrants = await rows<AccountAccess["projectGrants"][number]>(
      db,
      sql`
      SELECT p.id, p.name, p.key, m.role, r.name AS "customRoleName" FROM project_members m JOIN projects p ON p.id = m.project_id
      LEFT JOIN project_roles r ON r.id = m.custom_role_id
      JOIN project_members own ON own.project_id = p.id AND own.user_id = ${actor.id}
      WHERE m.user_id = ${id} AND (m.user_id = ${actor.id} OR own.role = 'admin') ORDER BY p.name, p.id LIMIT 100`,
    );
    return {
      state: account.state,
      passwordChangeRequired: account.mustChangePassword,
      workspaceGrants,
      projectGrants,
    };
  }

  listAudit() {
    return rows<AuditEvent>(
      this.store.db,
      sql`SELECT a.id, a.action, u.username AS actor, a.source, a.reason,
      a.created_at AS "createdAt" FROM audit_events a LEFT JOIN users u ON u.id = a.actor_id
      ORDER BY a.created_at DESC, a.id DESC LIMIT 100`,
    );
  }

  create(
    input: Parameters<typeof createAccount>[1],
    actorId: string,
    requestId: string,
  ) {
    return createAccount(this.store, input, { id: actorId, requestId });
  }
}
