import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import type { FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { User } from "@charweave/contracts";
import {
  accountActionInput,
  accountQuery,
  createBoardColumnInput,
  editAccountInput,
  resetAccountInput,
  createIssueInput,
  csvImportInput,
  editIssueInput,
  issueCommentInput,
  issueActivityQuery,
  issueArchiveInput,
  issueAccessInput,
  issueBulkInput,
  issueCommentQuery,
  issueExportQuery,
  issueQuery,
  loginInput,
  mfaDisableInput,
  mfaEnrollInput,
  mfaVerifyInput,
  passwordInput,
  projectInput,
  projectMemberInput,
  renameBoardColumnInput,
  statusId,
  transitionInput,
  teamInput,
  teamMemberInput,
  userInput,
  uuid,
  workspaceInput,
  workspaceMemberInput,
} from "@charweave/contracts";
import { checkSchema } from "@charweave/db";
import { Accounts, requireAdmin, requireOrigin } from "./accounts.js";
import { ApiError, parse, respond } from "./http.js";
import { Store } from "./store.js";
import { Work } from "./work.js";
import { issuesCsv } from "./issue-csv.js";

export function version(request: FastifyRequest, resource = "issue") {
  const header = request.headers["if-match"];
  const match =
    typeof header === "string" ? /^"([1-9][0-9]{0,9})"$/.exec(header) : null;
  if (!match || Number(match[1]) > 2147483647) {
    throw new ApiError(
      "VERSION_REQUIRED",
      `Send the current ${resource} version in If-Match.`,
      428,
    );
  }
  return Number(match[1]);
}

function issueRequestKey(request: FastifyRequest) {
  const key = request.headers["idempotency-key"];
  if (typeof key !== "string" || !/^[\w.-]{1,100}$/.test(key))
    throw new ApiError(
      "INVALID_REQUEST_KEY",
      "Send an Idempotency-Key for this request.",
      400,
    );
  return key;
}

@Controller("health")
export class HealthController {
  constructor(private readonly store: Store) {}

  @Get("live")
  live(@Req() request: FastifyRequest) {
    return respond(request, { status: "ok" });
  }

  @Get("ready")
  async ready(@Req() request: FastifyRequest) {
    try {
      await checkSchema(this.store.db);
    } catch {
      throw new ApiError(
        "UNAVAILABLE",
        "The database is unavailable or its schema is incompatible.",
        503,
      );
    }
    return respond(request, { status: "ready" });
  }
}

@Controller("auth")
export class AuthController {
  constructor(private readonly accounts: Accounts) {}

  @Get("setup")
  async setup(@Req() request: FastifyRequest) {
    return respond(request, await this.accounts.setupStatus());
  }

  @Post("login")
  @HttpCode(200)
  async login(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    requireOrigin(request);
    const input = parse(loginInput, body);
    return respond(
      request,
      await this.accounts.login(
        input.username,
        input.password,
        reply,
        input.code,
      ),
    );
  }

  @Get("me")
  async me(@Req() request: FastifyRequest) {
    return respond(
      request,
      await this.accounts.session(request, { limited: true, touch: false }),
    );
  }

  @Post("logout")
  @HttpCode(200)
  async logout(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    await this.accounts.logout(request, reply);
    return respond(request, null);
  }

  @Post("password/change")
  @HttpCode(200)
  async changePassword(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const input = parse(passwordInput, body);
    return respond(
      request,
      await this.accounts.changePassword(
        request,
        reply,
        input.currentPassword,
        input.newPassword,
      ),
    );
  }
  @Post("mfa/enroll")
  @HttpCode(200)
  async enrollMfa(@Req() request: FastifyRequest, @Body() body: unknown) {
    return respond(
      request,
      await this.accounts.startMfa(
        request,
        parse(mfaEnrollInput, body).password,
      ),
    );
  }

  @Post("mfa/disable")
  @HttpCode(200)
  async disableMfa(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Body() body: unknown,
  ) {
    const { password, code } = parse(mfaDisableInput, body);
    return respond(
      request,
      await this.accounts.disableMfa(request, reply, password, code),
    );
  }

  @Post("mfa/verify")
  @HttpCode(200)
  async confirmMfa(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Body() body: unknown,
  ) {
    return respond(
      request,
      await this.accounts.confirmMfa(
        request,
        reply,
        parse(mfaVerifyInput, body).code,
      ),
    );
  }
}

@Controller("admin")
export class AdminController {
  constructor(private readonly accounts: Accounts) {}

  private admin<T>(
    request: FastifyRequest,
    write: boolean,
    action: (user: User) => Promise<T>,
  ) {
    return this.accounts.runAs(
      request,
      { write, exclusive: write },
      async ({ user }) => {
        requireAdmin(user);
        return respond(request, await action(user));
      },
    );
  }

  @Get("users")
  users(@Req() request: FastifyRequest, @Query() query: unknown) {
    return this.admin(request, false, () =>
      this.accounts.listUsers(parse(accountQuery, query).q),
    );
  }

  @Post("users")
  createUser(@Req() request: FastifyRequest, @Body() body: unknown) {
    return this.admin(request, true, (user) =>
      this.accounts.create(parse(userInput, body), user.id, request.id),
    );
  }

  @Get("users/:id")
  user(@Req() request: FastifyRequest, @Param("id") id: string) {
    return this.admin(request, false, () =>
      this.accounts.account(parse(uuid, id)),
    );
  }

  @Get("users/:id/access")
  access(@Req() request: FastifyRequest, @Param("id") id: string) {
    return this.admin(request, false, (user) =>
      this.accounts.access(parse(uuid, id), user),
    );
  }

  @Patch("users/:id")
  editUser(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.admin(request, true, (user) =>
      this.accounts.edit(
        parse(uuid, id),
        version(request, "account"),
        parse(editAccountInput, body),
        user,
        request.id,
      ),
    );
  }

  private transition(
    request: FastifyRequest,
    id: string,
    body: unknown,
    action: "activate" | "suspend" | "reactivate" | "archive",
  ) {
    return this.admin(request, true, (user) =>
      this.accounts.changeState(
        parse(uuid, id),
        version(request, "account"),
        action,
        user,
        request.id,
        parse(accountActionInput, body).reason,
      ),
    );
  }

  @Post("users/:id/activate")
  @HttpCode(200)
  activate(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.transition(request, id, body, "activate");
  }

  @Post("users/:id/suspend")
  @HttpCode(200)
  suspend(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.transition(request, id, body, "suspend");
  }

  @Post("users/:id/reactivate")
  @HttpCode(200)
  reactivate(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.transition(request, id, body, "reactivate");
  }

  @Post("users/:id/archive")
  @HttpCode(200)
  archive(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.transition(request, id, body, "archive");
  }

  @Post("users/:id/reset-password")
  @HttpCode(200)
  resetPassword(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.admin(request, true, (user) => {
      const input = parse(resetAccountInput, body);
      return this.accounts.manageCredentials(
        parse(uuid, id),
        version(request, "account"),
        user,
        request.id,
        input.reason,
        { kind: "reset_password", password: input.password },
      );
    });
  }

  @Post("users/:id/revoke-sessions")
  @HttpCode(200)
  revokeSessions(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.admin(request, true, (user) =>
      this.accounts.manageCredentials(
        parse(uuid, id),
        version(request, "account"),
        user,
        request.id,
        parse(accountActionInput, body).reason,
        { kind: "revoke_sessions" },
      ),
    );
  }

  @Post("users/:id/reset-mfa")
  @HttpCode(200)
  resetMfa(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.admin(request, true, (user) =>
      this.accounts.manageCredentials(
        parse(uuid, id),
        version(request, "account"),
        user,
        request.id,
        parse(accountActionInput, body).reason,
        { kind: "reset_mfa" },
      ),
    );
  }

  @Get("audit")
  audit(@Req() request: FastifyRequest) {
    return this.admin(request, false, () => this.accounts.listAudit());
  }
}

@Controller()
export class WorkController {
  constructor(
    private readonly accounts: Accounts,
    private readonly work: Work,
  ) {}

  @Get("workspaces")
  async workspaces(@Req() request: FastifyRequest) {
    return this.accounts.runAs(request, { write: false }, async ({ user }) => {
      return respond(request, await this.work.listWorkspaces(user));
    });
  }

  @Post("workspaces")
  async createWorkspace(@Req() request: FastifyRequest, @Body() body: unknown) {
    return this.accounts.runAs(request, { write: true }, async ({ user }) => {
      const actor = { user, requestId: request.id };
      const { name, slug } = parse(workspaceInput, body);
      return respond(
        request,
        await this.work.createWorkspace(actor, name, slug),
      );
    });
  }

  @Get("workspaces/:id/members")
  async workspaceMembers(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
  ) {
    return this.accounts.runAs(request, { write: false }, async ({ user }) => {
      return respond(
        request,
        await this.work.workspaceMembers(parse(uuid, id), user),
      );
    });
  }

  @Post("workspaces/:id/members")
  async addWorkspaceMember(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.accounts.runAs(request, { write: true }, async ({ user }) => {
      const actor = { user, requestId: request.id };
      return respond(
        request,
        await this.work.addWorkspaceMember(
          parse(uuid, id),
          actor,
          parse(workspaceMemberInput, body).username,
        ),
      );
    });
  }

  @Delete("workspaces/:id/members/:memberId")
  async removeWorkspaceMember(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Param("memberId") memberId: string,
  ) {
    return this.accounts.runAs(request, { write: true }, async ({ user }) => {
      const actor = { user, requestId: request.id };
      return respond(
        request,
        await this.work.removeWorkspaceMember(
          parse(uuid, id),
          parse(uuid, memberId),
          actor,
        ),
      );
    });
  }

  @Get("workspaces/:id/teams")
  listTeams(@Req() request: FastifyRequest, @Param("id") id: string) {
    return this.accounts.runAs(request, { write: false }, async ({ user }) =>
      respond(request, await this.work.listTeams(parse(uuid, id), user)),
    );
  }

  @Post("workspaces/:id/teams")
  createTeam(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.accounts.runAs(request, { write: true }, async ({ user }) =>
      respond(
        request,
        await this.work.saveTeam(
          parse(uuid, id),
          { user, requestId: request.id },
          parse(teamInput, body).name,
        ),
      ),
    );
  }

  @Get("workspaces/:id/teams/:teamId")
  teamDetails(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Param("teamId") teamId: string,
  ) {
    return this.accounts.runAs(request, { write: false }, async ({ user }) =>
      respond(
        request,
        await this.work.teamDetails(parse(uuid, id), parse(uuid, teamId), user),
      ),
    );
  }

  @Patch("workspaces/:id/teams/:teamId")
  renameTeam(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Param("teamId") teamId: string,
    @Body() body: unknown,
  ) {
    return this.accounts.runAs(request, { write: true }, async ({ user }) =>
      respond(
        request,
        await this.work.saveTeam(
          parse(uuid, id),
          { user, requestId: request.id },
          parse(teamInput, body).name,
          parse(uuid, teamId),
        ),
      ),
    );
  }

  @Post("workspaces/:id/teams/:teamId/members")
  saveTeamMember(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Param("teamId") teamId: string,
    @Body() body: unknown,
  ) {
    return this.accounts.runAs(request, { write: true }, async ({ user }) => {
      const { username, role } = parse(teamMemberInput, body);
      return respond(
        request,
        await this.work.saveTeamMember(
          parse(uuid, id),
          parse(uuid, teamId),
          { user, requestId: request.id },
          username,
          role,
        ),
      );
    });
  }

  @Delete("workspaces/:id/teams/:teamId/members/:memberId")
  removeTeamMember(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Param("teamId") teamId: string,
    @Param("memberId") memberId: string,
  ) {
    return this.accounts.runAs(request, { write: true }, async ({ user }) =>
      respond(
        request,
        await this.work.removeTeamMember(
          parse(uuid, id),
          parse(uuid, teamId),
          parse(uuid, memberId),
          { user, requestId: request.id },
        ),
      ),
    );
  }

  @Get("workspaces/:id/projects")
  async projects(@Req() request: FastifyRequest, @Param("id") id: string) {
    return this.accounts.runAs(request, { write: false }, async ({ user }) => {
      return respond(
        request,
        await this.work.listProjects(parse(uuid, id), user),
      );
    });
  }

  @Post("workspaces/:id/projects")
  async createProject(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.accounts.runAs(request, { write: true }, async ({ user }) => {
      const actor = { user, requestId: request.id };
      const { name, key, description } = parse(projectInput, body);
      return respond(
        request,
        await this.work.createProject(
          parse(uuid, id),
          actor,
          name,
          key,
          description,
        ),
      );
    });
  }

  @Get("projects/:id")
  async project(@Req() request: FastifyRequest, @Param("id") id: string) {
    return this.accounts.runAs(request, { write: false }, async ({ user }) => {
      return respond(request, await this.work.project(parse(uuid, id), user));
    });
  }

  @Get("projects/:id/board/columns")
  async boardColumns(@Req() request: FastifyRequest, @Param("id") id: string) {
    return this.accounts.runAs(request, { write: false }, async ({ user }) =>
      respond(request, await this.work.boardColumns(parse(uuid, id), user)),
    );
  }

  @Post("projects/:id/board/columns")
  async addBoardColumn(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.accounts.runAs(request, { write: true }, async ({ user }) => {
      const { name, category } = parse(createBoardColumnInput, body);
      return respond(
        request,
        await this.work.addBoardColumn(
          parse(uuid, id),
          { user, requestId: request.id },
          name,
          category,
        ),
      );
    });
  }

  @Patch("projects/:id/board/columns/:columnId")
  async renameBoardColumn(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Param("columnId") columnId: string,
    @Body() body: unknown,
  ) {
    return this.accounts.runAs(request, { write: true }, async ({ user }) => {
      const { name } = parse(renameBoardColumnInput, body);
      return respond(
        request,
        await this.work.renameBoardColumn(
          parse(uuid, id),
          parse(statusId, columnId),
          { user, requestId: request.id },
          name,
        ),
      );
    });
  }

  @Get("projects/:id/members")
  async projectMembers(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
  ) {
    return this.accounts.runAs(request, { write: false }, async ({ user }) => {
      return respond(
        request,
        await this.work.projectMembers(parse(uuid, id), user),
      );
    });
  }

  @Post("projects/:id/members")
  async setProjectMember(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.accounts.runAs(request, { write: true }, async ({ user }) => {
      const actor = { user, requestId: request.id };
      const { username, role } = parse(projectMemberInput, body);
      return respond(
        request,
        await this.work.setProjectMember(
          parse(uuid, id),
          actor,
          username,
          role,
        ),
      );
    });
  }

  @Delete("projects/:id/members/:memberId")
  async removeProjectMember(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Param("memberId") memberId: string,
  ) {
    return this.accounts.runAs(request, { write: true }, async ({ user }) => {
      const actor = { user, requestId: request.id };
      return respond(
        request,
        await this.work.removeProjectMember(
          parse(uuid, id),
          parse(uuid, memberId),
          actor,
        ),
      );
    });
  }

  @Get("projects/:id/issues")
  async issues(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Query() query: unknown,
  ) {
    return this.accounts.runAs(request, { write: false }, async ({ user }) => {
      return respond(
        request,
        await this.work.listIssues(
          parse(uuid, id),
          user,
          parse(issueQuery, query),
        ),
      );
    });
  }

  @Post("projects/:id/issues/import")
  @HttpCode(200)
  importIssues(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.accounts.runAs(request, { write: true }, async ({ user }) => {
      const { csv, approved } = parse(csvImportInput, body);
      return respond(
        request,
        await this.work.importIssues(
          parse(uuid, id),
          { user, requestId: request.id },
          csv,
          approved,
        ),
      );
    });
  }

  @Get("projects/:id/issues.csv")
  async exportIssues(
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
    @Param("id") id: string,
    @Query() query: unknown,
  ) {
    return this.accounts.runAs(request, { write: false }, async ({ user }) => {
      const { key, items } = await this.work.exportIssues(
        parse(uuid, id),
        { user, requestId: request.id },
        parse(issueExportQuery, query),
      );
      return reply
        .type("text/csv; charset=utf-8")
        .header(
          "Content-Disposition",
          `attachment; filename="${key}-issues.csv"`,
        )
        .header("X-Content-Type-Options", "nosniff")
        .send(issuesCsv(items));
    });
  }

  @Post("projects/:id/issues")
  async createIssue(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.accounts.runAs(request, { write: true }, async ({ user }) => {
      const actor = { user, requestId: request.id };
      const key = issueRequestKey(request);
      const { restrictToMe, ...input } = parse(
        createIssueInput.extend({
          restrictToMe: z.boolean().optional(),
        }),
        body,
      );
      return respond(
        request,
        await this.work.createIssue(
          parse(uuid, id),
          actor,
          input,
          key,
          restrictToMe,
        ),
      );
    });
  }

  @Post("projects/:id/issues/bulk/preview")
  @HttpCode(200)
  bulkIssuePreview(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.accounts.runAs(request, { write: true }, async ({ user }) =>
      respond(
        request,
        await this.work.bulkIssues(
          parse(uuid, id),
          { user, requestId: request.id },
          parse(issueBulkInput, body),
        ),
      ),
    );
  }

  @Post("projects/:id/issues/bulk")
  @HttpCode(200)
  bulkIssues(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.accounts.runAs(request, { write: true }, async ({ user }) =>
      respond(
        request,
        await this.work.bulkIssues(
          parse(uuid, id),
          { user, requestId: request.id },
          parse(issueBulkInput, body),
          issueRequestKey(request),
        ),
      ),
    );
  }

  @Get("projects/:id/issue-assignees")
  issueAssignees(@Req() request: FastifyRequest, @Param("id") id: string) {
    return this.accounts.runAs(request, {}, async ({ user }) =>
      respond(request, await this.work.issueAssignees(parse(uuid, id), user)),
    );
  }

  @Get("issues/:id/comments")
  issueComments(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Query() query: unknown,
  ) {
    return this.accounts.runAs(request, {}, async ({ user }) =>
      respond(
        request,
        await this.work.issueComments(
          parse(uuid, id),
          user,
          parse(issueCommentQuery, query).cursor,
        ),
      ),
    );
  }

  @Post("issues/:id/comments")
  addIssueComment(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.accounts.runAs(request, { write: true }, async ({ user }) =>
      respond(
        request,
        await this.work.addIssueComment(
          parse(uuid, id),
          user,
          parse(issueCommentInput, body),
        ),
      ),
    );
  }

  @Get("issues/:id")
  async issue(@Req() request: FastifyRequest, @Param("id") id: string) {
    return this.accounts.runAs(request, { write: false }, async ({ user }) => {
      return respond(request, await this.work.issue(parse(uuid, id), user));
    });
  }

  @Get("issues/:id/access")
  issueAccess(@Req() request: FastifyRequest, @Param("id") id: string) {
    return this.accounts.runAs(request, {}, async ({ user }) =>
      respond(request, await this.work.issueAccess(parse(uuid, id), user)),
    );
  }

  @Patch("issues/:id/access")
  updateIssueAccess(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.accounts.runAs(
      request,
      { write: true, exclusive: true },
      async ({ user }) => {
        const { access, password } = parse(
          z.strictObject({
            access: issueAccessInput,
            password: z.string().min(1).max(256),
          }),
          body,
        );
        return respond(
          request,
          await this.work.setIssueAccess(
            parse(uuid, id),
            { user, requestId: request.id },
            version(request),
            access,
            () => this.accounts.confirmPassword(user.id, password),
          ),
        );
      },
    );
  }

  @Get("issues/:id/activity")
  issueActivity(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Query() query: unknown,
  ) {
    return this.accounts.runAs(request, {}, async ({ user }) =>
      respond(
        request,
        await this.work.issueActivity(
          parse(uuid, id),
          user,
          parse(issueActivityQuery, query).cursor,
        ),
      ),
    );
  }

  @Post("issues/:id/clone")
  cloneIssue(@Req() request: FastifyRequest, @Param("id") id: string) {
    return this.accounts.runAs(request, { write: true }, async ({ user }) =>
      respond(
        request,
        await this.work.cloneIssue(
          parse(uuid, id),
          { user, requestId: request.id },
          issueRequestKey(request),
        ),
      ),
    );
  }

  @Patch("issues/:id/archive")
  archiveIssue(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.accounts.runAs(request, { write: true }, async ({ user }) =>
      respond(
        request,
        await this.work.setIssueArchived(
          parse(uuid, id),
          { user, requestId: request.id },
          version(request),
          parse(issueArchiveInput, body).archived,
        ),
      ),
    );
  }

  @Patch("issues/:id")
  async updateIssue(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.accounts.runAs(request, { write: true }, async ({ user }) => {
      const actor = { user, requestId: request.id };
      return respond(
        request,
        await this.work.updateIssue(
          parse(uuid, id),
          actor,
          version(request),
          parse(editIssueInput, body),
        ),
      );
    });
  }

  @Post("issues/:id/transition")
  @HttpCode(200)
  async transition(
    @Req() request: FastifyRequest,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.accounts.runAs(request, { write: true }, async ({ user }) => {
      const actor = { user, requestId: request.id };
      return respond(
        request,
        await this.work.updateIssue(
          parse(uuid, id),
          actor,
          version(request),
          parse(transitionInput, body),
        ),
      );
    });
  }
}
