import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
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

test("issue visibility, notifications, reports, and CSV import enforce live grants", async () => {
  enrollTestAdmin();
  const owner = client();
  const suffix = identifier();
  const send = (who, path, body, method = "POST", headers) =>
    who.request(path, { method, body, headers });
  const get = async (who, path, code = 200) =>
    expectStatus(await who.request(path), code);
  const login = expectStatus(await send(owner, "/auth/login", admin), 200);
  const user = async (label) => {
    const username = `${label}-${suffix}`;
    const password = testPassword();
    const who = client();
    const account = expectStatus(
      await send(owner, "/admin/users", {
        username,
        password,
        displayName: label,
        email: `${username}@example.test`,
      }),
      201,
    );
    expectStatus(await send(who, "/auth/login", { username, password }), 200);
    expectStatus(
      await send(who, "/auth/password/change", {
        currentPassword: password,
        newPassword: testPassword(),
      }),
      200,
    );
    return { who, username, id: account.id };
  };
  const alice = await user("alice");
  const bob = await user("bob");
  const workspace = expectStatus(
    await send(owner, "/workspaces", {
      name: "Restricted project tests",
      slug: `roadmap-${suffix}`,
    }),
    201,
  );
  const space = `/workspaces/${workspace.id}`;
  const project = expectStatus(
    await send(owner, `${space}/projects`, {
      name: "Roadmap",
      key: `R${suffix}`,
    }),
    201,
  );
  const path = `/projects/${project.id}`;
  const grant = (member, role) =>
    send(owner, `${path}/members`, { username: member.username, role });
  for (const member of [alice, bob])
    expectStatus(
      await send(owner, `${space}/members`, { username: member.username }),
      201,
    );
  expectStatus(await grant(alice, "viewer"), 201);
  const operator = expectStatus(
    await send(owner, `${path}/roles`, {
      name: "Workflow operator",
      permissions: [
        "issues",
        "comments",
        "sprints",
        "automation",
        "reports",
        "exportIssues",
      ],
    }),
    201,
  );
  expectStatus(await grant(bob, operator.id), 201);
  const issue = (body) =>
    send(owner, `${path}/issues`, body, "POST", {
      "idempotency-key": randomUUID(),
    });
  const publicIssue = expectStatus(await issue({ title: "Public issue" }), 201);
  const hidden = expectStatus(
    await issue({ title: "Restricted planning", assigneeId: bob.id }),
    201,
  );
  const child = expectStatus(
    await issue({ title: "Restricted subtask", parentId: hidden.id }),
    201,
  );
  const issuePath = `/issues/${hidden.id}`;
  const childPath = `/issues/${child.id}`;
  const notificationPath = "/notifications";
  const inbox = async ({ who }) => (await get(who, notificationPath)).items;
  assert.ok(
    (await inbox(bob)).some(
      (item) => item.issueId === hidden.id && item.kind === "assignment",
    ),
  );
  const readAccess = `${issuePath}/access`;
  const updateAccess = (version, readers, password = admin.password) =>
    send(
      owner,
      readAccess,
      {
        access: { restricted: true, readers },
        password,
      },
      "PATCH",
      { "if-match": `"${version}"` },
    );
  const ownerId = login.user.id;
  expectStatus(
    await updateAccess(hidden.version, [ownerId, alice.id], "incorrect"),
    401,
  );
  expectStatus(
    await updateAccess(hidden.version, [ownerId, randomUUID()]),
    409,
  );
  let restricted = expectStatus(
    await updateAccess(hidden.version, [ownerId, alice.id]),
    200,
  );
  assert.equal(restricted.restricted, true);
  assert.equal((await get(alice.who, childPath)).restricted, true);
  await get(alice.who, readAccess, 403);
  for (const url of [
    issuePath,
    readAccess,
    childPath,
    `${issuePath}/comments`,
    `${issuePath}/attachments`,
    `${issuePath}/checklists`,
    `${issuePath}/activity`,
    `${issuePath}/subtasks`,
  ])
    await get(bob.who, url, 404);
  assert.deepEqual(
    (await get(bob.who, `${path}/issues`)).items.map(({ id }) => id),
    [publicIssue.id],
  );
  const exported = await fetch(`${origin}/api/v1${path}/issues.csv`, {
    headers: { cookie: bob.who.cookie() },
  });
  assert.equal(exported.status, 200);
  assert.ok(!(await exported.text()).includes("Restricted"));
  assert.ok(!(await inbox(bob)).some(({ issueId }) => issueId === hidden.id));
  expectStatus(
    await send(bob.who, issuePath, { title: "Should not change" }, "PATCH", {
      "if-match": `"${restricted.version}"`,
    }),
    404,
  );
  const clone = expectStatus(
    await send(owner, `${issuePath}/clone`, undefined, "POST", {
      "idempotency-key": randomUUID(),
    }),
    201,
  );
  assert.equal(clone.restricted, true);
  await get(bob.who, `/issues/${clone.id}`, 404);
  expectStatus(
    await send(
      bob.who,
      `${path}/issues`,
      { title: "Child", parentId: hidden.id },
      "POST",
      { "idempotency-key": randomUUID() },
    ),
    404,
  );

  const comment = (body, key = randomUUID()) =>
    send(owner, `${issuePath}/comments`, { requestKey: key, body });
  const mentionKey = randomUUID();
  const mention = `Please review @${alice.username} and @${bob.username}.`;
  expectStatus(await comment(mention, mentionKey), 201);
  expectStatus(await comment(mention, mentionKey), 201);
  const alert = (await inbox(alice)).find(({ kind }) => kind === "mention");
  assert.equal(alert.issueId, hidden.id);
  assert.equal((await inbox(alice)).length, 1);
  assert.ok(!(await inbox(bob)).some(({ issueId }) => issueId === hidden.id));
  assert.equal(await get(alice.who, "/notifications/unread"), true);
  expectStatus(
    await send(bob.who, `${notificationPath}/${alert.id}/read`),
    404,
  );
  expectStatus(
    await send(alice.who, `${notificationPath}/${alert.id}/read`),
    200,
  );
  assert.equal(await get(alice.who, "/notifications/unread"), false);
  expectStatus(
    await send(
      alice.who,
      "/notifications/preferences",
      { disabled: ["mention"] },
      "PATCH",
    ),
    200,
  );
  expectStatus(await comment(`Again, @${alice.username}.`), 201);
  assert.equal((await inbox(alice)).length, 1);
  await get(alice.who, `${path}/reports`, 403);

  expectStatus(await grant(alice, "contributor"), 201);
  const fieldChange = (assigneeId, dueDate) =>
    send(
      owner,
      issuePath,
      { assigneeId, ...(dueDate ? { dueDate } : {}) },
      "PATCH",
      { "if-match": `"${restricted.version}"` },
    );
  const today = new Date().toISOString().slice(0, 10);
  restricted = expectStatus(await fieldChange(alice.id, today), 200);
  expectStatus(await fieldChange(bob.id), 400);
  const sprint = expectStatus(
    await send(owner, `${path}/sprints`, {
      name: "Permissioned sprint",
      goal: "Complete one restricted and one public issue",
      startDate: today,
      endDate: today,
    }),
    201,
  );
  for (const item of [restricted, publicIssue]) {
    expectStatus(
      await send(
        owner,
        `/issues/${item.id}/sprint`,
        { sprintId: sprint.id },
        "PATCH",
        { "if-match": `"${item.version}"` },
      ),
      200,
    );
  }
  const sprintPath = `${path}/sprints/${sprint.id}`;
  expectStatus(
    await send(owner, `${sprintPath}/transition`, { state: "active" }),
    201,
  );
  assert.ok((await inbox(alice)).some(({ kind }) => kind === "sprint"));
  const reportPath = `${path}/reports?sprint=${sprint.id}`;
  const bobReport = await get(bob.who, reportPath);
  assert.equal(bobReport.sprint.committed, 1);
  assert.equal((await get(owner, reportPath)).sprint.committed, 2);
  assert.equal(
    (await get(bob.who, `${sprintPath}/history`))[0].issues.length,
    1,
  );

  // The due reminders run in the Compose worker.
  for (let attempt = 0; attempt < 18; attempt++) {
    if ((await inbox(alice)).some(({ kind }) => kind === "due")) break;
    await delay(1000);
  }
  assert.ok((await inbox(alice)).some(({ kind }) => kind === "due"));
  const transition = async (item, status) => {
    const current = await get(owner, `/issues/${item.id}`);
    return expectStatus(
      await send(owner, `/issues/${item.id}/transition`, { status }, "POST", {
        "if-match": `"${current.version}"`,
      }),
      200,
    );
  };
  expectStatus(
    await send(bob.who, `${path}/automation`, {
      name: "Prioritize completed issues",
      trigger: "issue.moved",
      status: "done",
      action: { type: "priority", value: "urgent" },
    }),
    201,
  );
  await transition(restricted, "in_progress");
  assert.equal((await transition(restricted, "done")).priority, "normal");
  await transition(publicIssue, "in_progress");
  assert.equal((await transition(publicIssue, "done")).priority, "urgent");
  const runs = await get(bob.who, `${path}/automation-runs`);
  assert.deepEqual(
    runs.map(({ issueKey }) => issueKey),
    [publicIssue.key],
  );
  expectStatus(
    await send(owner, `${sprintPath}/transition`, { state: "completed" }),
    201,
  );
  const completed = await get(bob.who, reportPath);
  assert.deepEqual(
    completed.velocity.map(({ committed, finished }) => [committed, finished]),
    [[1, 1]],
  );
  assert.equal(completed.cycleTime.samples, 1);
  assert.equal((await get(owner, reportPath)).cycleTime.samples, 2);
  assert.equal(completed.sprint.flow.at(-1).done, 1);
  assert.ok(completed.flow.length);
  expectStatus(await send(alice.who, "/notifications/read-all"), 200);
  assert.equal(await get(alice.who, "/notifications/unread"), false);

  const csvPath = `${path}/issues/import`;
  const csv =
    'External ID,Title,Description,Priority,Assignee\r\nIMP-1,"Sync, ""quoted""","First line\nSecond line",high,someone\r\nIMP-2,Invalid priority,,invalid,\r\nIMP-3,Unconfirmed row,,normal,';
  const preview = { csv, commit: false };
  expectStatus(await send(bob.who, csvPath, preview), 403);
  expectStatus(await send(owner, csvPath, { csv, commit: true }), 400);
  const before = expectStatus(await send(owner, csvPath, preview), 200);
  assert.deepEqual(before.ignored, ["Assignee"]);
  assert.deepEqual(
    before.rows.map(({ status }) => status),
    ["ready", "invalid", "ready"],
  );
  assert.deepEqual((await get(owner, `${path}/issues?q=Sync`)).items, []);
  const approved = { csv, commit: true, approved: [2] };
  const imported = expectStatus(await send(owner, csvPath, approved), 200);
  assert.deepEqual(
    imported.rows.map(({ status }) => status),
    ["imported", "invalid", "invalid"],
  );
  const [{ description, assignee }] = (
    await get(owner, `${path}/issues?q=Sync`)
  ).items;
  assert.equal(description, "First line\nSecond line");
  assert.equal(assignee, null);
  const replay = expectStatus(await send(owner, csvPath, approved), 200);
  assert.equal(replay.rows[0].status, "existing");
  const changed = expectStatus(
    await send(owner, csvPath, {
      csv: csv.replace("First line", "Changed line"),
      commit: true,
      approved: [2],
    }),
    200,
  );
  assert.equal(changed.rows[0].status, "invalid");

  restricted = await get(owner, issuePath);
  expectStatus(await updateAccess(restricted.version, [ownerId]), 200);
  await get(alice.who, issuePath, 404);
  assert.ok(!(await inbox(alice)).some(({ issueId }) => issueId === hidden.id));
  expectStatus(
    await send(alice.who, `${notificationPath}/${alert.id}/read`),
    404,
  );
  assert.equal((await get(alice.who, reportPath)).sprint.finished, 1);
  const createdPrivate = expectStatus(
    await issue({ title: "Private from the start", restrictToMe: true }),
    201,
  );
  assert.equal(createdPrivate.restricted, true);
  await get(bob.who, `/issues/${createdPrivate.id}`, 404);
  expectStatus(
    await send(
      bob.who,
      `${path}/issues`,
      { title: "Private create without access", restrictToMe: true },
      "POST",
      { "idempotency-key": randomUUID() },
    ),
    403,
  );
});
