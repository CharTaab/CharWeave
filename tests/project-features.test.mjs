import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  admin,
  client,
  enrollTestAdmin,
  expectStatus,
  identifier,
  origin,
  testPassword,
} from "./fixture.mjs";

test("issue tools, sprint lifecycle, automation, saved views, and export permissions", async () => {
  enrollTestAdmin();
  const owner = client();
  const member = client();
  const outside = client();
  const suffix = identifier();
  const password = testPassword();
  const username = `planner-${suffix}`;
  const post = (who, path, body) => who.request(path, { method: "POST", body });
  const patch = (who, path, body, version) =>
    who.request(path, {
      method: "PATCH",
      body,
      headers:
        version === undefined ? undefined : { "if-match": `"${version}"` },
    });
  const remove = (who, path) => who.request(path, { method: "DELETE" });
  expectStatus(await post(owner, "/auth/login", admin), 200);
  expectStatus(
    await post(owner, "/admin/users", {
      displayName: "Sprint planner",
      email: `${username}@example.test`,
      username,
      password,
    }),
    201,
  );
  expectStatus(await post(member, "/auth/login", { username, password }), 200);
  expectStatus(
    await post(member, "/auth/password/change", {
      currentPassword: password,
      newPassword: testPassword(),
    }),
    200,
  );
  const workspace = expectStatus(
    await post(owner, "/workspaces", {
      name: "Product planning",
      slug: `features-${suffix}`,
    }),
    201,
  );
  const projects = `/workspaces/${workspace.id}/projects`;
  const project = expectStatus(
    await post(owner, projects, { name: "Delivery", key: "FEAT" }),
    201,
  );
  const other = expectStatus(
    await post(owner, projects, { name: "Another project", key: "ELSE" }),
    201,
  );
  const projectPath = `/projects/${project.id}`;
  const otherPath = `/projects/${other.id}`;
  const roles = `${projectPath}/roles`;
  const grant = (role) =>
    post(owner, `${projectPath}/members`, { username, role });
  const newIssue = (who, path, body) =>
    who.request(`${path}/issues`, {
      method: "POST",
      headers: { "idempotency-key": randomUUID() },
      body,
    });
  expectStatus(
    await post(owner, `/workspaces/${workspace.id}/members`, { username }),
    201,
  );
  expectStatus(await grant("viewer"), 201);
  expectStatus(
    await post(member, roles, {
      name: "Elevated",
      permissions: ["automation"],
    }),
    403,
  );
  const role = expectStatus(
    await post(owner, roles, {
      name: "Planner",
      permissions: ["checklists", "attachments", "sprintScope", "sprints"],
    }),
    201,
  );
  expectStatus(
    await post(owner, roles, { name: "Invalid", permissions: ["admin"] }),
    400,
  );
  expectStatus(
    await post(owner, `${otherPath}/members`, { username, role: role.id }),
    404,
  );
  expectStatus(await grant(role.id), 201);
  expectStatus(await remove(owner, `${roles}/${role.id}`), 409);

  const issue = expectStatus(
    await newIssue(owner, projectPath, { title: "Ship the project" }),
    201,
  );
  const otherIssue = expectStatus(
    await newIssue(owner, otherPath, { title: "Private work" }),
    201,
  );
  const issuePath = `/issues/${issue.id}`;
  const otherIssuePath = `/issues/${otherIssue.id}`;
  expectStatus(
    await newIssue(member, projectPath, { title: "Missing issue grant" }),
    403,
  );
  expectStatus(
    await newIssue(owner, otherPath, {
      title: "Cross-project child",
      parentId: issue.id,
    }),
    404,
  );
  const child = expectStatus(
    await newIssue(owner, projectPath, {
      title: "Write checklist",
      parentId: issue.id,
    }),
    201,
  );
  expectStatus(
    await newIssue(owner, projectPath, {
      title: "Too deeply nested",
      parentId: child.id,
    }),
    404,
  );
  assert.equal(
    expectStatus(await member.request(`${issuePath}/subtasks`), 200)[0].id,
    child.id,
  );
  expectStatus(await member.request(`${otherIssuePath}/subtasks`), 404);

  const checklists = `${issuePath}/checklists`;
  const checklist = expectStatus(
    await post(member, checklists, { name: "Release checks" }),
    201,
  );
  const item = expectStatus(
    await post(member, `${checklists}/${checklist.id}/items`, {
      title: "Verify rollout",
    }),
    201,
  );
  const itemPath = `${issuePath}/checklist-items/${item.id}`;
  expectStatus(
    await patch(owner, `${otherIssuePath}/checklist-items/${item.id}`, {
      done: true,
    }),
    404,
  );
  assert.equal(
    expectStatus(await patch(member, itemPath, { done: true }), 200).done,
    true,
  );
  assert.equal(
    expectStatus(await owner.request(checklists), 200)[0].items[0].done,
    true,
  );

  const attachments = `${issuePath}/attachments`;
  const content = Buffer.alloc(1024 * 1024, "x");
  expectStatus(
    await post(member, attachments, {
      name: "fake.png",
      content: Buffer.from("not a PNG").toString("base64"),
    }),
    400,
  );
  const attachment = expectStatus(
    await post(member, attachments, {
      name: "notes.txt",
      content: content.toString("base64"),
    }),
    201,
  );
  const file = `${attachments}/${attachment.id}`;
  expectStatus(await outside.request(file), 401);
  expectStatus(
    await owner.request(`${otherIssuePath}/attachments/${attachment.id}`),
    404,
  );
  const response = await fetch(
    new URL(`/api/v1${file}`, process.env.CW_TEST_ORIGIN),
    {
      headers: { cookie: owner.cookie() },
    },
  );
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-disposition"), /^attachment/);
  assert.equal(
    response.headers.get("content-type"),
    "application/octet-stream",
  );
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), content);

  const sprintBody = {
    name: "Iteration one",
    goal: "Complete release work",
    startDate: "2026-12-01",
    endDate: "2026-12-12",
  };
  const sprintPath = `${projectPath}/sprints`;
  const sprint = expectStatus(await post(member, sprintPath, sprintBody), 201);
  const foreignSprint = expectStatus(
    await post(owner, `${otherPath}/sprints`, sprintBody),
    201,
  );
  const later = expectStatus(
    await post(owner, sprintPath, { ...sprintBody, name: "Iteration two" }),
    201,
  );
  expectStatus(
    await patch(
      member,
      `${issuePath}/sprint`,
      { sprintId: foreignSprint.id },
      issue.version,
    ),
    404,
  );
  expectStatus(
    await patch(
      member,
      `${issuePath}/sprint`,
      { sprintId: sprint.id },
      issue.version,
    ),
    200,
  );
  expectStatus(
    await patch(
      owner,
      `/issues/${child.id}/sprint`,
      { sprintId: sprint.id },
      child.version,
    ),
    200,
  );
  const transitionIssue = (who, id, status, version) =>
    who.request(`/issues/${id}/transition`, {
      method: "POST",
      headers: { "if-match": `"${version}"` },
      body: { status },
    });
  expectStatus(
    await transitionIssue(owner, child.id, "done", child.version + 1),
    200,
  );
  expectStatus(
    await post(member, `${sprintPath}/${sprint.id}/transition`, {
      state: "active",
    }),
    201,
  );
  expectStatus(
    await post(owner, `${sprintPath}/${later.id}/transition`, {
      state: "active",
    }),
    409,
  );
  expectStatus(
    await post(member, `${sprintPath}/${sprint.id}/transition`, {
      state: "completed",
    }),
    201,
  );
  const history = expectStatus(
    await member.request(`${sprintPath}/${sprint.id}/history`),
    200,
  );
  assert.equal(history[0].issues.length, 2);
  assert.equal(history[0].issues.filter((entry) => entry.done).length, 1);
  assert.equal(
    expectStatus(await member.request(issuePath), 200).sprintId,
    null,
  );
  assert.equal(
    expectStatus(await member.request(`/issues/${child.id}`), 200).sprintId,
    sprint.id,
  );

  const automation = `${projectPath}/automation`;
  const rule = {
    name: "Prioritize new bugs",
    trigger: "issue.created",
    issueType: "bug",
    action: { type: "priority", value: "urgent" },
  };
  expectStatus(await post(member, automation, rule), 403);
  expectStatus(
    await patch(owner, `${roles}/${role.id}`, {
      name: role.name,
      permissions: ["automation", "issues"],
    }),
    200,
  );
  expectStatus(await post(member, automation, rule), 201);
  const autoIssue = expectStatus(
    await newIssue(owner, projectPath, { title: "Apply rule", type: "bug" }),
    201,
  );
  assert.equal(autoIssue.priority, "urgent");
  expectStatus(await patch(member, itemPath, { done: false }), 403);
  expectStatus(await remove(member, file), 403);
  expectStatus(
    await post(member, `${sprintPath}/${later.id}/transition`, {
      state: "active",
    }),
    403,
  );
  expectStatus(
    await patch(owner, `${roles}/${role.id}`, {
      name: role.name,
      permissions: [],
    }),
    200,
  );
  const untouched = expectStatus(
    await newIssue(owner, projectPath, {
      title: "Rule owner lost access",
      type: "bug",
    }),
    201,
  );
  assert.equal(untouched.priority, "normal");
  const runs = expectStatus(
    await owner.request(`${projectPath}/automation-runs`),
    200,
  );
  assert.deepEqual(
    runs.slice(0, 2).map((run) => run.outcome),
    ["skipped", "applied"],
  );
  const moveRule = expectStatus(
    await post(owner, automation, {
      name: "Finish reviewed work",
      trigger: "issue.moved",
      status: "in_progress",
      action: { type: "status", value: "done" },
    }),
    201,
  );
  const moved = expectStatus(
    await transitionIssue(
      owner,
      autoIssue.id,
      "in_progress",
      autoIssue.version,
    ),
    200,
  );
  assert.equal(moved.status, "done");
  assert.equal(moved.version, autoIssue.version + 2);
  expectStatus(
    await patch(owner, `${automation}/${moveRule.id}`, { enabled: false }),
    200,
  );
  assert.equal(
    expectStatus(
      await transitionIssue(owner, autoIssue.id, "in_progress", moved.version),
      200,
    ).status,
    "in_progress",
  );
  expectStatus(await remove(owner, `${automation}/${moveRule.id}`), 200);
  expectStatus(
    await post(owner, `${sprintPath}/${later.id}/transition`, {
      state: "cancelled",
      reason: "Planning changed",
    }),
    201,
  );
  expectStatus(await member.request(`${projectPath}/automation-runs`), 403);
  expectStatus(await remove(owner, file), 200);
  expectStatus(await remove(owner, `${checklists}/${checklist.id}`), 200);
  expectStatus(await grant("viewer"), 201);
  expectStatus(await remove(owner, `${roles}/${role.id}`), 200);

  const due = expectStatus(
    await newIssue(owner, projectPath, {
      title: "Record the decision",
      startDate: "2026-12-01",
      dueDate: "2026-12-11",
    }),
    201,
  );
  const duePath = `/issues/${due.id}`;
  assert.equal(due.startDate, "2026-12-01");
  expectStatus(
    await newIssue(owner, projectPath, {
      title: "Invalid schedule",
      startDate: "2026-12-12",
      dueDate: "2026-12-11",
    }),
    400,
  );
  expectStatus(
    await patch(owner, duePath, { startDate: "2026-12-12" }, due.version),
    400,
  );
  expectStatus(
    await patch(member, duePath, { startDate: "2026-12-02" }, due.version),
    403,
  );
  const monthQuery = `${projectPath}/issues?dueFrom=2026-12-01&dueTo=2026-12-31`;
  assert.deepEqual(
    expectStatus(await member.request(monthQuery), 200).items.map(
      ({ id }) => id,
    ),
    [due.id],
  );
  expectStatus(
    await member.request(
      `${projectPath}/issues?dueFrom=2026-12-31&dueTo=2026-12-01`,
    ),
    400,
  );
  expectStatus(
    await patch(member, `${duePath}/archive`, { archived: true }, due.version),
    403,
  );
  expectStatus(await outside.request(`${duePath}/activity`), 401);
  expectStatus(await member.request(`${otherIssuePath}/activity`), 404);
  expectStatus(
    await patch(owner, `${issuePath}/archive`, { archived: true }, 3),
    409,
  );

  const archived = expectStatus(
    await patch(owner, `${duePath}/archive`, { archived: true }, due.version),
    200,
  );
  assert.ok(archived.archivedAt);
  assert.deepEqual(
    expectStatus(await member.request(monthQuery), 200).items,
    [],
  );
  assert.deepEqual(
    expectStatus(
      await member.request(`${projectPath}/issues?archived=only`),
      200,
    ).items.map(({ id }) => id),
    [due.id],
  );
  expectStatus(
    await patch(
      owner,
      duePath,
      { title: "Archived edits are blocked" },
      archived.version,
    ),
    409,
  );
  expectStatus(
    await post(owner, `${duePath}/checklists`, { name: "Blocked" }),
    409,
  );
  expectStatus(
    await patch(owner, `${duePath}/archive`, { archived: false }, due.version),
    412,
  );

  const key = randomUUID();
  const clone = (who) =>
    who.request(`${duePath}/clone`, {
      method: "POST",
      headers: { "idempotency-key": key },
    });
  expectStatus(await clone(member), 403);
  const copy = expectStatus(await clone(owner), 201);
  assert.notEqual(copy.id, due.id);
  assert.equal(copy.title, due.title);
  assert.equal(copy.startDate, due.startDate);
  assert.equal(copy.dueDate, due.dueDate);
  assert.equal(copy.archivedAt, null);
  assert.equal(expectStatus(await clone(owner), 201).id, copy.id);
  const restored = expectStatus(
    await patch(
      owner,
      `${duePath}/archive`,
      { archived: false },
      archived.version,
    ),
    200,
  );
  assert.equal(restored.archivedAt, null);
  assert.deepEqual(
    expectStatus(await member.request(`${duePath}/activity`), 200).items.map(
      ({ type }) => type,
    ),
    ["issue.restore", "issue.archive", "issue.create"],
  );
  assert.deepEqual(
    expectStatus(
      await member.request(`${duePath}/activity?cursor=2`),
      200,
    ).items.map(({ type }) => type),
    ["issue.create"],
  );

  const views = `${projectPath}/views`;
  const saved = {
    name: "My work",
    visibility: "personal",
    settings: { view: "list", assignee: "me", sort: "oldest" },
  };
  const personal = expectStatus(await post(member, views, saved), 201);
  assert.deepEqual(personal.settings, saved.settings);
  const listViews = async (who) => expectStatus(await who.request(views), 200);
  assert.deepEqual(await listViews(owner), []);
  expectStatus(await remove(owner, `${views}/${personal.id}`), 404);
  expectStatus(
    await patch(owner, `${views}/${personal.id}/pin`, { pinned: true }),
    404,
  );
  expectStatus(await post(member, views, { ...saved, name: "my work" }), 409);

  const sharedInput = {
    ...saved,
    name: "Weekly triage",
    visibility: "project",
  };
  expectStatus(await post(member, views, sharedInput), 403);
  const shared = expectStatus(await post(owner, views, sharedInput), 201);
  expectStatus(
    await patch(member, `${views}/${shared.id}`, {
      name: "Cannot edit",
      settings: {},
    }),
    403,
  );
  expectStatus(await remove(owner, `${otherPath}/views/${shared.id}`), 404);
  expectStatus(await outside.request(views), 401);
  expectStatus(await member.request(`${otherPath}/views`), 404);
  expectStatus(
    await patch(member, `${views}/${shared.id}/pin`, { pinned: true }),
    200,
  );
  expectStatus(
    await patch(member, `${views}/${shared.id}/pin`, { pinned: true }),
    200,
  );
  assert.deepEqual(
    (await listViews(member)).map(({ id, pinned }) => ({ id, pinned })),
    [
      { id: shared.id, pinned: true },
      { id: personal.id, pinned: false },
    ],
  );
  assert.equal((await listViews(owner))[0].pinned, false);

  const csv = `${projectPath}/issues.csv`;
  expectStatus(await member.request(csv), 403);
  expectStatus(await outside.request(csv), 401);
  expectStatus(await owner.request(`${csv}?cursor=not-applicable`), 400);
  const reporting = expectStatus(
    await post(owner, roles, {
      name: "Reporting",
      permissions: ["exportIssues", "sharedViews"],
    }),
    201,
  );
  expectStatus(await grant(reporting.id), 201);
  expectStatus(
    await patch(member, `${views}/${shared.id}`, {
      name: "Triage",
      settings: { sprint: sprint.id },
    }),
    200,
  );
  const dangerous = expectStatus(
    await newIssue(owner, projectPath, {
      title: '=CSV review "quoted"',
      description: "Line one,\nline two",
    }),
    201,
  );
  const exportResponse = await fetch(`${origin}/api/v1${csv}?q=csv%20review`, {
    headers: { cookie: member.cookie() },
  });
  assert.equal(exportResponse.status, 200);
  assert.match(exportResponse.headers.get("content-type"), /^text\/csv/);
  assert.equal(
    exportResponse.headers.get("content-disposition"),
    'attachment; filename="FEAT-issues.csv"',
  );
  const csvContent = await exportResponse.text();
  assert.ok(
    csvContent.includes(
      `"${dangerous.key}","'=CSV review ""quoted""","Line one,\nline two"`,
    ),
    csvContent,
  );
  assert.ok(!csvContent.includes(otherIssue.title));
  assert.ok(!csvContent.includes(issue.title));
  expectStatus(await member.request(`${otherPath}/issues.csv`), 404);
  expectStatus(await grant("viewer"), 201);
  expectStatus(await member.request(csv), 403);
  expectStatus(await remove(member, `${views}/${shared.id}`), 403);
  expectStatus(await remove(member, `${views}/${personal.id}`), 200);
  expectStatus(await remove(owner, `${views}/${shared.id}`), 200);
  assert.deepEqual(await listViews(member), []);
});

test("bulk issue updates preview, apply per-item rules, and safely replay", async () => {
  enrollTestAdmin();
  const owner = client();
  const member = client();
  const suffix = identifier();
  const username = `bulk-${suffix}`;
  const password = testPassword();
  const post = (who, path, body, key) =>
    who.request(path, {
      method: "POST",
      body,
      headers: key ? { "Idempotency-Key": key } : undefined,
    });
  expectStatus(await post(owner, "/auth/login", admin), 200);
  const viewer = expectStatus(
    await post(owner, "/admin/users", {
      displayName: "Bulk tester",
      username,
      email: `${username}@example.test`,
      password,
    }),
    201,
  );
  expectStatus(await post(member, "/auth/login", { username, password }), 200);
  expectStatus(
    await post(member, "/auth/password/change", {
      currentPassword: password,
      newPassword: testPassword(),
    }),
    200,
  );
  const workspace = expectStatus(
    await post(owner, "/workspaces", {
      name: "Bulk test",
      slug: `bulk-${suffix}`,
    }),
    201,
  );
  const space = `/workspaces/${workspace.id}`;
  const project = expectStatus(
    await post(owner, `${space}/projects`, {
      name: "Bulk updates",
      key: "BULK",
    }),
    201,
  );
  const other = expectStatus(
    await post(owner, `${space}/projects`, {
      name: "Separate project",
      key: "OTHR",
    }),
    201,
  );
  const path = `/projects/${project.id}`;
  const endpoint = `${path}/issues/bulk`;
  const grant = (role) => post(owner, `${path}/members`, { username, role });
  expectStatus(await post(owner, `${space}/members`, { username }), 201);
  expectStatus(await grant("viewer"), 201);
  const newIssue = async (projectId, body) =>
    expectStatus(
      await post(owner, `/projects/${projectId}/issues`, body, randomUUID()),
      201,
    );
  const load = async (id) =>
    expectStatus(await owner.request(`/issues/${id}`), 200);
  const parent = await newIssue(project.id, { title: "Primary issue" });
  const child = await newIssue(project.id, {
    title: "Subtask",
    parentId: parent.id,
  });
  const remote = await newIssue(other.id, { title: "Separate work" });
  const target = ({ id, version }) => ({ id, version });
  const select = (items, type, value) => ({
    items: items.map(target),
    action: { type, value },
  });
  const preview = (body, who = owner) => post(who, `${endpoint}/preview`, body);
  const apply = (body, who = owner, key = randomUUID()) =>
    post(who, endpoint, body, key);

  const priority = select(
    [parent, { ...child, version: child.version + 1 }, remote],
    "priority",
    "urgent",
  );
  expectStatus(await preview(priority, member), 403);
  expectStatus(await post(owner, endpoint, priority), 400);
  expectStatus(
    await preview({ ...priority, items: [target(parent), target(parent)] }),
    400,
  );
  expectStatus(
    await owner.request(`${endpoint}/preview`, {
      method: "POST",
      body: priority,
      withCsrf: false,
    }),
    403,
  );
  const invalid = expectStatus(await preview(priority), 200);
  assert.deepEqual(
    invalid.map(({ id, outcome, code }) => [id, outcome, code]),
    [
      [parent.id, "ready", undefined],
      [child.id, "blocked", "STALE_VERSION"],
      [remote.id, "blocked", "NOT_FOUND"],
    ],
  );
  assert.deepEqual(await load(parent.id), parent);
  const key = randomUUID();
  const changed = expectStatus(await apply(priority, owner, key), 200);
  assert.deepEqual(
    changed.map(({ outcome }) => outcome),
    ["updated", "blocked", "blocked"],
  );
  const updated = await load(parent.id);
  assert.equal(updated.priority, "urgent");
  assert.equal(updated.version, parent.version + 1);
  assert.deepEqual(await load(remote.id), remote);
  assert.deepEqual(
    expectStatus(await apply(priority, owner, key), 200),
    changed,
  );
  expectStatus(
    await apply(select([updated], "priority", "high"), owner, key),
    409,
  );
  assert.deepEqual(await load(parent.id), updated);

  const role = expectStatus(
    await post(owner, `${path}/roles`, {
      name: "Bulk editor",
      permissions: ["issues"],
    }),
    201,
  );
  expectStatus(await grant(role.id), 201);
  const assignment = select([updated], "assignee", viewer.id);
  assert.equal(
    expectStatus(await preview(assignment, member), 200)[0].outcome,
    "ready",
  );
  expectStatus(await grant("viewer"), 201);
  expectStatus(await apply(assignment, member), 403);
  assert.equal(
    expectStatus(await preview(assignment), 200)[0].code,
    "INVALID_ASSIGNEE",
  );
  expectStatus(await grant(role.id), 201);
  assert.equal(
    expectStatus(await apply(assignment, member), 200)[0].outcome,
    "updated",
  );
  assert.equal((await load(parent.id)).assignee.id, viewer.id);
  expectStatus(
    await apply(select([await load(parent.id)], "assignee", null), member),
    200,
  );
  assert.equal((await load(parent.id)).assignee, null);

  const status = select([await load(parent.id), child], "status", "done");
  expectStatus(
    await post(owner, `${path}/automation`, {
      name: "Set completion priority",
      trigger: "issue.moved",
      status: "done",
      action: { type: "priority", value: "low" },
    }),
    201,
  );
  assert.ok(
    expectStatus(await apply(status, member), 200).every(
      ({ outcome }) => outcome === "updated",
    ),
  );
  const completed = await Promise.all([load(parent.id), load(child.id)]);
  assert.ok(
    completed.every(
      (issue) => issue.status === "done" && issue.priority === "low",
    ),
  );
  assert.ok(
    expectStatus(await preview(select(completed, "status", "done")), 200).every(
      ({ outcome }) => outcome === "unchanged",
    ),
  );

  const [parentDone, childDone] = completed;
  assert.equal(
    expectStatus(await preview(select([parentDone], "archive", true)), 200)[0]
      .code,
    "CONFLICT",
  );
  const archive = select([parentDone, childDone], "archive", true);
  assert.ok(
    expectStatus(await preview(archive), 200).every(
      ({ outcome }) => outcome === "ready",
    ),
  );
  assert.equal((await load(parent.id)).archivedAt, null);
  assert.ok(
    expectStatus(await apply(archive), 200).every(
      ({ outcome }) => outcome === "updated",
    ),
  );
  const archived = await Promise.all([load(child.id), load(parent.id)]);
  assert.ok(archived.every((issue) => issue.archivedAt));
  assert.equal(
    expectStatus(
      await preview(select(archived.slice(0, 1), "archive", false)),
      200,
    )[0].code,
    "CONFLICT",
  );
  assert.ok(
    expectStatus(await apply(select(archived, "archive", false)), 200).every(
      ({ outcome }) => outcome === "updated",
    ),
  );
  assert.equal((await load(child.id)).archivedAt, null);
});
