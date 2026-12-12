import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import type { FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  attachmentInput,
  agileReportQuery,
  automationInput,
  checklistInput,
  checklistItemInput,
  checklistItemUpdate,
  customRoleInput,
  savedViewInput,
  savedViewPinInput,
  savedViewUpdate,
  sprintAssignmentInput,
  sprintInput,
  sprintTransitionInput,
  uuid,
} from "@charweave/contracts";
import type { User } from "@charweave/contracts";
import { Accounts } from "./accounts.js";
import { version } from "./controllers.js";
import { parse, respond } from "./http.js";
import { ProjectFeatures } from "./project-features.js";
import { Work } from "./work.js";

@Controller()
export class ProjectFeaturesController {
  constructor(
    private readonly accounts: Accounts,
    private readonly features: ProjectFeatures,
    private readonly work: Work,
  ) {}

  private run<T>(
    request: FastifyRequest,
    write: boolean,
    action: (user: User) => Promise<T>,
  ) {
    return this.accounts.runAs(request, { write }, async ({ user }) =>
      respond(request, await action(user)),
    );
  }

  @Get("projects/:id/views")
  views(@Req() r: FastifyRequest, @Param("id") id: string) {
    return this.run(r, false, (user) =>
      this.features.views(parse(uuid, id), user),
    );
  }

  @Post("projects/:id/views")
  createView(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Body() input: unknown,
  ) {
    return this.run(r, true, (user) => {
      const { visibility, ...view } = parse(savedViewInput, input);
      return this.features.saveView(parse(uuid, id), user, view, {
        visibility,
      });
    });
  }

  @Patch("projects/:id/views/:view")
  updateView(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Param("view") view: string,
    @Body() input: unknown,
  ) {
    return this.run(r, true, (user) =>
      this.features.saveView(
        parse(uuid, id),
        user,
        parse(savedViewUpdate, input),
        { id: parse(uuid, view) },
      ),
    );
  }

  @Patch("projects/:id/views/:view/pin")
  pinView(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Param("view") view: string,
    @Body() input: unknown,
  ) {
    return this.run(r, true, (user) =>
      this.features.pinView(
        parse(uuid, id),
        parse(uuid, view),
        user,
        parse(savedViewPinInput, input).pinned,
      ),
    );
  }

  @Delete("projects/:id/views/:view")
  removeView(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Param("view") view: string,
  ) {
    return this.run(r, true, (user) =>
      this.features.removeView(parse(uuid, id), parse(uuid, view), user),
    );
  }

  @Get("projects/:id/roles")
  roles(@Req() r: FastifyRequest, @Param("id") id: string) {
    return this.run(r, false, (user) =>
      this.features.roles(parse(uuid, id), user),
    );
  }

  @Post("projects/:id/roles")
  createRole(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Body() input: unknown,
  ) {
    return this.run(r, true, (user) =>
      this.features.saveRole(
        parse(uuid, id),
        user,
        r.id,
        parse(customRoleInput, input),
      ),
    );
  }

  @Patch("projects/:id/roles/:role")
  updateRole(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Param("role") role: string,
    @Body() input: unknown,
  ) {
    return this.run(r, true, (user) =>
      this.features.saveRole(
        parse(uuid, id),
        user,
        r.id,
        parse(customRoleInput, input),
        parse(uuid, role),
      ),
    );
  }

  @Delete("projects/:id/roles/:role")
  deleteRole(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Param("role") role: string,
  ) {
    return this.run(r, true, (user) =>
      this.features.removeRole(parse(uuid, id), parse(uuid, role), user, r.id),
    );
  }

  @Get("issues/:id/subtasks")
  subtasks(@Req() r: FastifyRequest, @Param("id") id: string) {
    return this.run(r, false, (user) =>
      this.work.issueSubtasks(parse(uuid, id), user),
    );
  }

  @Get("issues/:id/checklists")
  checklists(@Req() r: FastifyRequest, @Param("id") id: string) {
    return this.run(r, false, (user) =>
      this.features.checklists(parse(uuid, id), user),
    );
  }

  @Post("issues/:id/checklists")
  createChecklist(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Body() input: unknown,
  ) {
    return this.run(r, true, (user) =>
      this.features.addChecklist(
        parse(uuid, id),
        user,
        parse(checklistInput, input).name,
      ),
    );
  }

  @Delete("issues/:id/checklists/:checklist")
  deleteChecklist(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Param("checklist") checklist: string,
  ) {
    return this.run(r, true, (user) =>
      this.features.deleteChecklist(
        parse(uuid, id),
        parse(uuid, checklist),
        user,
      ),
    );
  }

  @Post("issues/:id/checklists/:checklist/items")
  addItem(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Param("checklist") checklist: string,
    @Body() input: unknown,
  ) {
    return this.run(r, true, (user) =>
      this.features.addChecklistItem(
        parse(uuid, id),
        parse(uuid, checklist),
        user,
        parse(checklistItemInput, input).title,
      ),
    );
  }

  @Patch("issues/:id/checklist-items/:item")
  updateItem(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Param("item") item: string,
    @Body() input: unknown,
  ) {
    return this.run(r, true, (user) =>
      this.features.changeChecklistItem(
        parse(uuid, id),
        parse(uuid, item),
        user,
        parse(checklistItemUpdate, input).done,
      ),
    );
  }

  @Delete("issues/:id/checklist-items/:item")
  deleteItem(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Param("item") item: string,
  ) {
    return this.run(r, true, (user) =>
      this.features.changeChecklistItem(
        parse(uuid, id),
        parse(uuid, item),
        user,
      ),
    );
  }

  @Get("issues/:id/attachments")
  attachments(@Req() r: FastifyRequest, @Param("id") id: string) {
    return this.run(r, false, (user) =>
      this.features.attachments(parse(uuid, id), user),
    );
  }

  @Post("issues/:id/attachments")
  upload(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Body() input: unknown,
  ) {
    return this.run(r, true, (user) => {
      const { name, content } = parse(attachmentInput, input);
      return this.features.upload(parse(uuid, id), user, name, content);
    });
  }

  @Get("issues/:id/attachments/:file")
  async download(
    @Req() r: FastifyRequest,
    @Res() reply: FastifyReply,
    @Param("id") id: string,
    @Param("file") file: string,
  ) {
    const saved = await this.accounts.runAs(r, {}, ({ user }) =>
      this.features.download(parse(uuid, id), parse(uuid, file), user),
    );
    const filename = encodeURIComponent(saved.name).replace(
      /['()*]/g,
      (c) => "%" + c.charCodeAt(0).toString(16),
    );
    return reply
      .type("application/octet-stream")
      .header("Content-Disposition", `attachment; filename*=UTF-8''${filename}`)
      .header("X-Content-Type-Options", "nosniff")
      .send(saved.content);
  }

  @Delete("issues/:id/attachments/:file")
  deleteAttachment(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Param("file") file: string,
  ) {
    return this.run(r, true, (user) =>
      this.features.removeAttachment(parse(uuid, id), parse(uuid, file), user),
    );
  }

  @Get("projects/:id/reports")
  report(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Query() query: unknown,
  ) {
    return this.run(r, false, (user) =>
      this.features.report(
        parse(uuid, id),
        user,
        parse(agileReportQuery, query).sprint,
      ),
    );
  }

  @Get("projects/:id/sprints")
  sprints(@Req() r: FastifyRequest, @Param("id") id: string) {
    return this.run(r, false, (user) =>
      this.features.sprints(parse(uuid, id), user),
    );
  }

  @Post("projects/:id/sprints")
  createSprint(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Body() input: unknown,
  ) {
    return this.run(r, true, (user) =>
      this.features.saveSprint(
        parse(uuid, id),
        user,
        parse(sprintInput, input),
      ),
    );
  }

  @Patch("projects/:id/sprints/:sprint")
  editSprint(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Param("sprint") sprint: string,
    @Body() input: unknown,
  ) {
    return this.run(r, true, (user) =>
      this.features.saveSprint(
        parse(uuid, id),
        user,
        parse(sprintInput, input),
        parse(uuid, sprint),
      ),
    );
  }

  @Get("projects/:id/sprints/:sprint/history")
  history(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Param("sprint") sprint: string,
  ) {
    return this.run(r, false, (user) =>
      this.features.sprintHistory(parse(uuid, id), parse(uuid, sprint), user),
    );
  }

  @Post("projects/:id/sprints/:sprint/transition")
  transition(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Param("sprint") sprint: string,
    @Body() input: unknown,
  ) {
    return this.run(r, true, (user) => {
      const { state, reason } = parse(sprintTransitionInput, input);
      return this.features.transitionSprint(
        parse(uuid, id),
        parse(uuid, sprint),
        user,
        state,
        reason,
      );
    });
  }

  @Patch("issues/:id/sprint")
  assignSprint(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Body() input: unknown,
  ) {
    return this.run(r, true, (user) =>
      this.features.assignSprint(
        parse(uuid, id),
        user,
        parse(sprintAssignmentInput, input).sprintId,
        version(r),
      ),
    );
  }

  @Get("projects/:id/automation")
  rules(@Req() r: FastifyRequest, @Param("id") id: string) {
    return this.run(r, false, (user) =>
      this.features.rules(parse(uuid, id), user),
    );
  }

  @Post("projects/:id/automation")
  createRule(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Body() input: unknown,
  ) {
    return this.run(r, true, (user) =>
      this.features.addRule(
        parse(uuid, id),
        user,
        parse(automationInput, input),
      ),
    );
  }

  @Patch("projects/:id/automation/:rule")
  setRule(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Param("rule") rule: string,
    @Body() input: unknown,
  ) {
    return this.run(r, true, (user) =>
      this.features.changeRule(
        parse(uuid, id),
        parse(uuid, rule),
        user,
        parse(z.strictObject({ enabled: z.boolean() }), input).enabled,
      ),
    );
  }

  @Delete("projects/:id/automation/:rule")
  deleteRule(
    @Req() r: FastifyRequest,
    @Param("id") id: string,
    @Param("rule") rule: string,
  ) {
    return this.run(r, true, (user) =>
      this.features.changeRule(parse(uuid, id), parse(uuid, rule), user),
    );
  }

  @Get("projects/:id/automation-runs")
  runs(@Req() r: FastifyRequest, @Param("id") id: string) {
    return this.run(r, false, (user) =>
      this.features.automationRuns(parse(uuid, id), user),
    );
  }
}
