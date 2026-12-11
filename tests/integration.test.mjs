import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import {
  admin,
  client,
  enrollTestAdmin,
  expectStatus,
  identifier,
  testPassword,
} from "./fixture.mjs";

test("CLI enrollment, protected sessions, scoped roles, and durable issue changes", async () => {
  enrollTestAdmin();
  enrollTestAdmin();
  const anon = client();
  const owner = client();
  const guest = client();
  const foreign = client();
  const uid = identifier();
  const member = {
    username: `reader-${uid}`,
    displayName: "Test Reader",
    email: `reader-${uid}@example.test`,
    password: testPassword(),
  };

  expectStatus(await anon.request("/health/ready"), 200);
  expectStatus(await anon.request("/auth/me"), 401);
  assert.deepEqual(expectStatus(await anon.request("/auth/setup"), 200), {
    required: false,
  });
  expectStatus(
    await anon.request("/auth/login", {
      method: "POST",
      body: admin,
      requestOrigin: "http://example.test",
    }),
    403,
  );
  const enrolled = await owner.request("/auth/login", {
    method: "POST",
    body: { ...admin, username: admin.username.toUpperCase() },
  });
  expectStatus(enrolled, 200);
  assert.match(enrolled.response.headers.get("set-cookie"), /HttpOnly/);
  assert.match(enrolled.response.headers.get("set-cookie"), /SameSite=Strict/);
  assert.equal(enrolled.response.headers.get("cache-control"), "no-store");
  assert.ok(enrolled.data.user.isAdmin);
  expectStatus(
    await owner.request("/auth/me", {
      headers: { authorization: "Bearer unknown" },
    }),
    401,
  );
  expectStatus(
    await owner.request("/admin/users", {
      method: "POST",
      body: member,
      withCsrf: false,
    }),
    403,
  );
  expectStatus(
    await owner.request("/admin/users", {
      method: "POST",
      body: { ...member, isAdmin: true },
    }),
    400,
  );
  const account = expectStatus(
    await owner.request("/admin/users", { method: "POST", body: member }),
    201,
  );
  assert.equal(account.mustChangePassword, true);
  assert.equal("password" in account, false);

  const workspace = expectStatus(
    await owner.request("/workspaces", {
      method: "POST",
      body: { name: "Engineering", slug: `eng-${uid}` },
    }),
    201,
  );
  const teamsUrl = `/workspaces/${workspace.id}/teams`;
  const team = expectStatus(
    await owner.request(teamsUrl, {
      method: "POST",
      body: { name: "Delivery" },
    }),
    201,
  );
  const teamUrl = `${teamsUrl}/${team.id}`;
  expectStatus(
    await owner.request(teamsUrl, {
      method: "POST",
      body: { name: "delivery" },
    }),
    409,
  );
  const addToTeam = (actor, username, role) =>
    actor.request(`${teamUrl}/members`, {
      method: "POST",
      body: { username, role },
    });
  expectStatus(await addToTeam(owner, member.username, "member"), 404);
  expectStatus(await anon.request(teamUrl), 401);
  const projectsUrl = `/workspaces/${workspace.id}/projects`;
  const project = expectStatus(
    await owner.request(projectsUrl, {
      method: "POST",
      body: { name: "Platform", key: `P${uid}` },
    }),
    201,
  );
  const hidden = expectStatus(
    await owner.request(projectsUrl, {
      method: "POST",
      body: { name: "Hidden", key: `H${uid}` },
    }),
    201,
  );
  const projectUrl = `/projects/${project.id}`;
  const columnsUrl = `${projectUrl}/board/columns`;
  assert.deepEqual(
    expectStatus(await owner.request(columnsUrl), 200).map(({ name }) => name),
    ["To do", "In progress", "Done"],
  );

  const originalLogin = expectStatus(
    await guest.request("/auth/login", {
      method: "POST",
      body: memberLogin(member),
    }),
    200,
  );
  assert.equal(originalLogin.user.mustChangePassword, true);
  expectStatus(await guest.request("/workspaces"), 403);
  const oldCookie = guest.cookie();
  const changed = expectStatus(
    await guest.request("/auth/password/change", {
      method: "POST",
      body: { currentPassword: member.password, newPassword: testPassword() },
    }),
    200,
  );
  assert.equal(changed.user.mustChangePassword, false);
  assert.notEqual(oldCookie, guest.cookie());
  expectStatus(
    await anon.request("/auth/me", { headers: { cookie: oldCookie } }),
    401,
  );
  assert.deepEqual(expectStatus(await guest.request("/workspaces"), 200), []);
  expectStatus(await guest.request(projectUrl), 404);
  expectStatus(await guest.request(columnsUrl), 404);

  const access = { username: member.username, role: "viewer" };
  expectStatus(
    await owner.request(`${projectUrl}/members`, {
      method: "POST",
      body: access,
    }),
    404,
  );
  expectStatus(
    await owner.request(`/workspaces/${workspace.id}/members`, {
      method: "POST",
      body: { username: member.username },
    }),
    201,
  );
  expectStatus(await guest.request(teamUrl), 403);
  expectStatus(await addToTeam(guest, member.username, "lead"), 403);
  expectStatus(await addToTeam(owner, admin.username, "lead"), 201);
  expectStatus(await addToTeam(owner, member.username, "lead"), 201);
  assert.deepEqual(
    expectStatus(await owner.request(teamUrl), 200).members.map(
      ({ username, role }) => ({ username, role }),
    ),
    [
      { username: member.username, role: "lead" },
      { username: admin.username, role: "member" },
    ],
  );
  expectStatus(
    await owner.request(teamUrl, {
      method: "PATCH",
      body: { name: "Product delivery" },
    }),
    200,
  );
  assert.equal(
    expectStatus(await owner.request(teamsUrl), 200)[0].name,
    "Product delivery",
  );
  expectStatus(
    await owner.request(`${teamUrl}/members/${enrolled.data.user.id}`, {
      method: "DELETE",
    }),
    200,
  );
  assert.deepEqual(expectStatus(await guest.request(projectsUrl), 200), []);
  expectStatus(
    await owner.request(`${projectUrl}/members`, {
      method: "POST",
      body: access,
    }),
    201,
  );
  assert.equal(
    expectStatus(await guest.request(projectUrl), 200).role,
    "viewer",
  );
  expectStatus(
    await guest.request(columnsUrl, {
      method: "POST",
      body: { name: "Planning", category: "todo" },
    }),
    403,
  );
  const planning = expectStatus(
    await owner.request(columnsUrl, {
      method: "POST",
      body: { name: "Planning", category: "in_progress" },
    }),
    201,
  );
  expectStatus(
    await owner.request(columnsUrl, {
      method: "POST",
      body: { name: "planning", category: "todo" },
    }),
    409,
  );
  const renamed = expectStatus(
    await owner.request(`${columnsUrl}/${planning.id}`, {
      method: "PATCH",
      body: { name: "Ready for review" },
    }),
    200,
  );
  assert.equal(renamed.id, planning.id);
  expectStatus(
    await owner.request(`${columnsUrl}/${planning.id}`, {
      method: "PATCH",
      body: { name: "Done" },
    }),
    409,
  );
  assert.deepEqual(
    expectStatus(await guest.request(columnsUrl), 200).map(({ name }) => name),
    ["To do", "In progress", "Done", "Ready for review"],
  );
  expectStatus(await guest.request(`/projects/${hidden.id}/issues`), 404);
  expectStatus(await guest.request("/admin/audit"), 403);

  const body = {
    title: "Handle reconnect",
    description: "Preserve work across restarts",
    type: "bug",
    dueDate: "2026-11-28",
    status: renamed.id,
  };
  const foreignColumn = expectStatus(
    await owner.request(`/projects/${hidden.id}/board/columns`, {
      method: "POST",
      body: { name: "Other project", category: "todo" },
    }),
    201,
  );
  expectStatus(
    await owner.request(`${projectUrl}/issues`, {
      method: "POST",
      body: { ...body, status: foreignColumn.id },
      headers: { "idempotency-key": randomUUID() },
    }),
    400,
  );
  const headers = { "idempotency-key": randomUUID() };
  expectStatus(
    await owner.request(`${projectUrl}/issues`, { method: "POST", body }),
    400,
  );
  expectStatus(
    await guest.request(`${projectUrl}/issues`, {
      method: "POST",
      body,
      headers,
    }),
    403,
  );
  const created = expectStatus(
    await owner.request(`${projectUrl}/issues`, {
      method: "POST",
      body,
      headers,
    }),
    201,
  );
  assert.equal(created.key, `${project.key}-1`);
  assert.equal(created.dueDate, body.dueDate);
  assert.equal(created.status, renamed.id);
  const repeated = expectStatus(
    await owner.request(`${projectUrl}/issues`, {
      method: "POST",
      body,
      headers,
    }),
    201,
  );
  assert.equal(repeated.id, created.id);
  expectStatus(
    await owner.request(`${projectUrl}/issues`, {
      method: "POST",
      body: { ...body, title: "Different title" },
      headers,
    }),
    409,
  );

  const issueUrl = `/issues/${created.id}`;
  const matching = expectStatus(
    await guest.request(`${projectUrl}/issues?q=RECONNECT`),
    200,
  );
  assert.deepEqual(
    matching.items.map((issue) => issue.id),
    [created.id],
  );
  assert.deepEqual(
    expectStatus(
      await guest.request(`${projectUrl}/issues?status=${renamed.id}`),
      200,
    ).items.map((issue) => issue.id),
    [created.id],
  );
  assert.deepEqual(
    expectStatus(await guest.request(`${projectUrl}/issues?status=done`), 200)
      .items,
    [],
  );
  expectStatus(await foreign.request(issueUrl), 401);
  expectStatus(
    await guest.request(issueUrl, {
      method: "PATCH",
      headers: { "if-match": '"1"' },
      body: { title: "Forbidden" },
    }),
    403,
  );
  expectStatus(
    await owner.request(issueUrl, {
      method: "PATCH",
      body: { title: "No version" },
    }),
    428,
  );

  expectStatus(
    await owner.request(`${projectUrl}/members`, {
      method: "POST",
      body: { ...access, role: "contributor" },
    }),
    201,
  );
  const competing = await Promise.all([
    guest.request(`${issueUrl}/transition`, {
      method: "POST",
      headers: { "if-match": '"1"' },
      body: { status: "in_progress" },
    }),
    owner.request(`${issueUrl}/transition`, {
      method: "POST",
      headers: { "if-match": '"1"' },
      body: { status: "done" },
    }),
  ]);
  assert.deepEqual(
    competing.map(({ response }) => response.status).sort(),
    [200, 412],
  );
  const latest = expectStatus(await guest.request(issueUrl), 200);
  assert.equal(latest.version, 2);
  const updated = expectStatus(
    await guest.request(issueUrl, {
      method: "PATCH",
      headers: { "if-match": '"2"' },
      body: { title: "Reconnect cleanly" },
    }),
    200,
  );
  assert.equal(updated.version, 3);
  assert.equal(updated.status, latest.status);
  assert.equal(updated.dueDate, created.dueDate);

  const assigneesUrl = `${projectUrl}/issue-assignees`;
  assert.ok(
    expectStatus(await guest.request(assigneesUrl), 200).some(
      ({ id }) => id === account.id,
    ),
  );
  const editAssignment = (assigneeId, version) =>
    owner.request(issueUrl, {
      method: "PATCH",
      headers: { "if-match": `"${version}"` },
      body: { assigneeId },
    });
  expectStatus(await editAssignment(randomUUID(), updated.version), 400);
  const assigned = expectStatus(
    await editAssignment(account.id, updated.version),
    200,
  );
  assert.deepEqual(assigned.assignee, {
    id: account.id,
    displayName: member.displayName,
  });
  assert.deepEqual(
    expectStatus(
      await guest.request(`${projectUrl}/issues?assignee=${account.id}`),
      200,
    ).items.map(({ id }) => id),
    [created.id],
  );
  assert.deepEqual(
    expectStatus(
      await guest.request(`${projectUrl}/issues?assignee=unassigned`),
      200,
    ).items,
    [],
  );
  expectStatus(await editAssignment(null, updated.version), 412);

  const commentsUrl = `${issueUrl}/comments`;
  const comment = { body: "Ready for review.", requestKey: randomUUID() };
  const postComment = (actor, body) =>
    actor.request(commentsUrl, { method: "POST", body });
  expectStatus(await anon.request(commentsUrl), 401);
  const posted = expectStatus(await postComment(guest, comment), 201);
  assert.equal(posted.author, member.displayName);
  assert.equal(posted.body, comment.body);
  assert.equal(
    expectStatus(await postComment(guest, comment), 201).id,
    posted.id,
  );
  expectStatus(
    await postComment(guest, { ...comment, body: "Changed content" }),
    409,
  );
  assert.equal(
    expectStatus(await owner.request(issueUrl), 200).version,
    assigned.version,
  );

  expectStatus(
    await owner.request(`${projectUrl}/members`, {
      method: "POST",
      body: access,
    }),
    201,
  );
  expectStatus(await guest.request(assigneesUrl), 403);
  expectStatus(
    await postComment(guest, { ...comment, requestKey: randomUUID() }),
    403,
  );
  assert.deepEqual(expectStatus(await guest.request(commentsUrl), 200).items, [
    posted,
  ]);
  expectStatus(
    await owner.request(`/projects/${hidden.id}/issues`, {
      method: "POST",
      body: { title: "Assignee from another project", assigneeId: account.id },
      headers: { "idempotency-key": randomUUID() },
    }),
    400,
  );
  assert.equal(
    expectStatus(await editAssignment(null, assigned.version), 200).assignee,
    null,
  );

  expectStatus(
    await owner.request(`/workspaces/${workspace.id}/members/${account.id}`, {
      method: "DELETE",
    }),
    200,
  );
  assert.deepEqual(expectStatus(await owner.request(teamUrl), 200).members, []);
  expectStatus(await guest.request(issueUrl), 404);
  expectStatus(await guest.request(commentsUrl), 404);
  expectStatus(await guest.request(`${projectUrl}/issues`), 404);
  assert.deepEqual(expectStatus(await guest.request("/workspaces"), 200), []);
  const audit = expectStatus(await owner.request("/admin/audit"), 200);
  assert.ok(audit.some(({ action }) => action === "workspace.member_remove"));
  expectStatus(await guest.request("/auth/logout", { method: "POST" }), 200);
  expectStatus(await guest.request("/auth/me"), 401);
});

function memberLogin(member) {
  return { username: member.username, password: member.password };
}
