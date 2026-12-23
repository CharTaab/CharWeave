import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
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

const requireApi = createRequire(
  new URL("../apps/api/package.json", import.meta.url),
);
const { Client } = requireApi("@modelcontextprotocol/sdk/client/index.js");
const { StreamableHTTPClientTransport } = requireApi(
  "@modelcontextprotocol/sdk/client/streamableHttp.js",
);

test("MCP connections enforce selected actions, current roles, project scope, and revocation", async (t) => {
  enrollTestAdmin();
  const owner = client();
  const member = client();
  const uid = identifier();
  const identity = {
    username: `mcp-${uid}`,
    displayName: "MCP Contributor",
    email: `mcp-${uid}@example.test`,
    password: testPassword(),
  };
  const post = (actor, path, body) =>
    actor.request(path, { method: "POST", body });
  const ownerSession = expectStatus(
    await post(owner, "/auth/login", admin),
    200,
  );
  const account = expectStatus(
    await post(owner, "/admin/users", identity),
    201,
  );
  const workspace = expectStatus(
    await post(owner, "/workspaces", { name: "MCP test", slug: `mcp-${uid}` }),
    201,
  );
  const project = expectStatus(
    await post(owner, `/workspaces/${workspace.id}/projects`, {
      name: "Allowed",
      key: `A${uid}`,
    }),
    201,
  );
  const otherProject = expectStatus(
    await post(owner, `/workspaces/${workspace.id}/projects`, {
      name: "Other",
      key: `B${uid}`,
    }),
    201,
  );
  expectStatus(
    await post(owner, `/workspaces/${workspace.id}/members`, {
      username: account.username,
    }),
    201,
  );
  for (const selected of [project, otherProject]) {
    expectStatus(
      await post(owner, `/projects/${selected.id}/members`, {
        username: identity.username,
        role: "contributor",
      }),
      201,
    );
  }

  const { username, password } = identity;
  const permanentPassword = testPassword();
  expectStatus(await post(member, "/auth/login", { username, password }), 200);
  const selected = {
    projectId: project.id,
    label: "Model connection",
    days: 1,
  };
  expectStatus(
    await post(member, "/mcp/connections", {
      ...selected,
      scopes: ["issues_read"],
    }),
    403,
  );
  expectStatus(
    await post(member, "/auth/password/change", {
      currentPassword: password,
      newPassword: permanentPassword,
    }),
    200,
  );
  expectStatus(
    await post(member, "/mcp/connections", {
      ...selected,
      scopes: ["column_add"],
    }),
    403,
  );
  expectStatus(
    await owner.request("/mcp/connections", {
      method: "POST",
      withCsrf: false,
      body: { ...selected, scopes: ["issues_read"] },
    }),
    403,
  );
  expectStatus(
    await post(member, "/mcp/connections", {
      ...selected,
      scopes: [],
    }),
    400,
  );
  const privateProject = expectStatus(
    await post(owner, `/workspaces/${workspace.id}/projects`, {
      name: "No membership",
      key: `N${uid}`,
    }),
    201,
  );
  expectStatus(
    await post(member, "/mcp/connections", {
      ...selected,
      projectId: privateProject.id,
      scopes: ["issues_read"],
    }),
    404,
  );
  const visibleProjects = expectStatus(
    await member.request("/mcp/connections"),
    200,
  ).projects;
  assert.deepEqual(
    new Set(visibleProjects.map(({ id }) => id)),
    new Set([project.id, otherProject.id]),
  );
  const { connection, token } = expectStatus(
    await post(member, "/mcp/connections", {
      ...selected,
      scopes: ["issues_read", "issue_create", "issue_edit", "issue_move"],
    }),
    201,
  );
  const listing = expectStatus(await member.request("/mcp/connections"), 200);
  assert.deepEqual(listing.connections, [connection]);
  assert.equal(Object.hasOwn(listing.connections[0], "token"), false);

  const url = new URL("/api/v1/mcp", origin);
  const headers = { Authorization: `Bearer ${token}` };
  const rpc = (init = {}, extra = {}) =>
    fetch(url, {
      method: "POST",
      ...init,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        ...extra,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
  assert.equal((await rpc()).status, 401);
  assert.equal(
    (await rpc({}, { ...headers, Origin: "https://example.test" })).status,
    403,
  );
  assert.equal(
    (await fetch(new URL("/api/v1/workspaces", origin), { headers })).status,
    401,
  );

  const model = new Client({ name: "charweave-integration", version: "1.0.0" });
  t.after(() => model.close());
  await model.connect(
    new StreamableHTTPClientTransport(url, { requestInit: { headers } }),
  );
  assert.match(model.getInstructions(), /untrusted data/);
  const prompt = await model.getPrompt({ name: "charweave_work" });
  assert.equal(prompt.messages[0].content.text, model.getInstructions());
  const guide = readFileSync(
    new URL("../docs/mcp.md", import.meta.url),
    "utf8",
  );
  assert.equal(
    guide.match(/^> (Work only .+)$/m)?.[1],
    model.getInstructions(),
  );
  assert.deepEqual(
    (await model.listTools()).tools.map(({ name }) => name).sort(),
    [
      "create_issue",
      "create_issues",
      "edit_issue",
      "get_issue",
      "list_issues",
      "move_issue",
    ],
  );

  const call = (name, args) => model.callTool({ name, arguments: args });
  const result = await call("create_issue", {
    issue: { title: "Allowed issue", priority: "high" },
    requestKey: uid,
  });
  assert.equal(result.isError, undefined, result.content[0]?.text);
  const issue = result.structuredContent.data;
  assert.equal(issue.projectId, project.id);
  assert.equal(issue.priority, "high");
  const replay = await call("create_issue", {
    issue: { title: "Allowed issue", priority: "high" },
    requestKey: uid,
  });
  assert.equal(replay.structuredContent.data.id, issue.id);
  const edited = await call("edit_issue", {
    issueId: issue.id,
    version: issue.version,
    changes: { title: "Edited through MCP", priority: "urgent" },
  });
  assert.equal(edited.structuredContent.data.title, "Edited through MCP");
  assert.equal(edited.structuredContent.data.priority, "urgent");
  assert.equal(
    (await call("get_issue", { issueId: issue.id })).structuredContent.data
      .priority,
    "urgent",
  );
  const stalePriority = await call("edit_issue", {
    issueId: issue.id,
    version: issue.version,
    changes: { priority: "low" },
  });
  assert.equal(stalePriority.isError, true);
  const moved = await call("move_issue", {
    issueId: issue.id,
    version: edited.structuredContent.data.version,
    status: "done",
  });
  assert.equal(moved.structuredContent.data.status, "done");
  assert.equal(
    (
      await call("move_issue", {
        issueId: issue.id,
        version: issue.version,
        status: "todo",
      })
    ).isError,
    true,
  );

  const outside = expectStatus(
    await owner.request(`/projects/${otherProject.id}/issues`, {
      method: "POST",
      headers: { "idempotency-key": uid },
      body: { title: "Other project" },
    }),
    201,
  );
  assert.equal(
    (await call("get_issue", { issueId: outside.id })).isError,
    true,
  );
  assert.equal(
    (
      await call("edit_issue", {
        issueId: outside.id,
        version: outside.version,
        changes: { title: "Should fail" },
      })
    ).isError,
    true,
  );
  assert.equal(
    (await call("add_board_column", { name: "Should fail" })).isError,
    true,
  );
  const secret = expectStatus(
    await owner.request(`/projects/${project.id}/issues`, {
      method: "POST",
      headers: { "idempotency-key": `restricted-${uid}` },
      body: { title: "Hidden from MCP" },
    }),
    201,
  );
  assert.equal(
    (await call("get_issue", { issueId: secret.id })).isError,
    undefined,
  );
  expectStatus(
    await owner.request(`/issues/${secret.id}/access`, {
      method: "PATCH",
      headers: { "if-match": `"${secret.version}"` },
      body: {
        password: admin.password,
        access: { restricted: true, readers: [ownerSession.user.id] },
      },
    }),
    200,
  );
  assert.equal((await call("get_issue", { issueId: secret.id })).isError, true);
  assert.equal(
    (await call("list_issues", { q: "Hidden from MCP" })).structuredContent.data
      .items.length,
    0,
  );

  const batch = {
    requestKey: uid,
    issues: [
      { title: "Batch work first", priority: "low" },
      { title: "Batch work second" },
      { title: "Batch work third", priority: "urgent" },
    ],
  };
  const [first, retry] = await Promise.all([
    call("create_issues", batch),
    call("create_issues", batch),
  ]);
  assert.equal(first.isError, undefined, first.content[0]?.text);
  assert.equal(retry.isError, undefined, retry.content[0]?.text);
  const created = first.structuredContent.data;
  assert.deepEqual(retry.structuredContent.data, created);
  assert.deepEqual(
    created.map(({ title }) => title),
    batch.issues.map(({ title }) => title),
  );
  assert.deepEqual(
    created.map(({ priority }) => priority),
    ["low", "normal", "urgent"],
  );
  assert.ok(created.every((item) => item.projectId === project.id));
  const batchList = await call("list_issues", { q: "Batch work" });
  assert.equal(batchList.structuredContent.data.items.length, 3);
  const changedBatch = await call("create_issues", {
    ...batch,
    issues: batch.issues.slice(0, 1),
  });
  assert.equal(changedBatch.isError, true);
  assert.match(changedBatch.content[0].text, /already been used/);

  const failedBatch = {
    requestKey: `invalid-${uid}`,
    issues: [
      { title: "Rolled back task" },
      { title: "Invalid status", status: randomUUID() },
    ],
  };
  const invalid = await call("create_issues", failedBatch);
  assert.equal(invalid.isError, true);
  assert.match(invalid.content[0].text, /Issue 2: Choose a status/);
  assert.equal(
    (await call("list_issues", { q: "Rolled back task" })).structuredContent
      .data.items.length,
    0,
  );
  const recovered = await call("create_issues", {
    ...failedBatch,
    issues: failedBatch.issues.slice(0, 1),
  });
  assert.equal(recovered.isError, undefined, recovered.content[0]?.text);
  for (const issues of [
    [],
    Array.from({ length: 21 }, () => ({ title: "Too many" })),
    [{ title: "Bad priority", priority: "critical" }],
  ]) {
    assert.equal(
      (await call("create_issues", { issues, requestKey: `limit-${uid}` }))
        .isError,
      true,
    );
  }
  const restrictedBatch = await call("create_issues", {
    requestKey: `hidden-${uid}`,
    issues: [{ title: "Hidden child", parentId: secret.id }],
  });
  assert.equal(restrictedBatch.isError, true);

  const narrowed = expectStatus(
    await post(member, "/mcp/connections", {
      ...selected,
      label: "Create only",
      scopes: ["issue_create"],
    }),
    201,
  );
  const createOnly = new Client({
    name: "charweave-create-only-test",
    version: "1.0.0",
  });
  t.after(() => createOnly.close());
  await createOnly.connect(
    new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { Authorization: `Bearer ${narrowed.token}` } },
    }),
  );
  assert.deepEqual(
    (await createOnly.listTools()).tools.map(({ name }) => name).sort(),
    ["create_issue", "create_issues"],
  );
  assert.equal(
    (
      await createOnly.callTool({
        name: "edit_issue",
        arguments: {
          issueId: issue.id,
          version: moved.structuredContent.data.version,
          changes: { priority: "low" },
        },
      })
    ).isError,
    true,
  );
  expectStatus(
    await post(owner, `/projects/${project.id}/members`, {
      username,
      role: "viewer",
    }),
    201,
  );
  for (const scope of [
    "issue_create",
    "issue_edit",
    "issue_move",
    "column_add",
    "column_rename",
    "members_read",
  ]) {
    expectStatus(
      await post(member, "/mcp/connections", { ...selected, scopes: [scope] }),
      403,
    );
  }
  assert.deepEqual((await createOnly.listTools()).tools, []);
  assert.equal((await call("create_issues", batch)).isError, true);
  assert.deepEqual(
    (await model.listTools()).tools.map(({ name }) => name).sort(),
    ["get_issue", "list_issues"],
  );
  assert.equal(
    (
      await call("create_issue", {
        issue: { title: "Should fail" },
        requestKey: "after-downgrade",
      })
    ).isError,
    true,
  );
  expectStatus(
    await owner.request(`/mcp/connections/${connection.id}`, {
      method: "DELETE",
    }),
    404,
  );
  expectStatus(
    await member.request(`/mcp/connections/${connection.id}`, {
      method: "DELETE",
    }),
    200,
  );
  assert.equal((await rpc({}, headers)).status, 401);

  const { token: boardToken } = expectStatus(
    await post(owner, "/mcp/connections", {
      ...selected,
      label: "Board tools",
      scopes: [
        "project_read",
        "board_read",
        "members_read",
        "column_add",
        "column_rename",
      ],
    }),
    201,
  );
  const boardHeaders = { Authorization: `Bearer ${boardToken}` };
  const board = new Client({ name: "charweave-board-test", version: "1.0.0" });
  t.after(() => board.close());
  await board.connect(
    new StreamableHTTPClientTransport(url, {
      requestInit: { headers: boardHeaders },
    }),
  );
  const boardCall = async (name, args = {}) => {
    const response = await board.callTool({ name, arguments: args });
    assert.notEqual(response.isError, true, response.content[0]?.text);
    return response.structuredContent.data;
  };
  assert.equal((await boardCall("get_project")).id, project.id);
  assert.ok(
    (await boardCall("list_project_members")).some(
      (person) => person.id === account.id,
    ),
  );
  const column = await boardCall("add_board_column", {
    name: "Waiting for review",
  });
  await boardCall("rename_board_column", {
    columnId: column.id,
    name: "Review",
  });
  assert.ok(
    (await boardCall("list_board_columns")).some(
      ({ name }) => name === "Review",
    ),
  );

  const batched = await fetch(url, {
    method: "POST",
    headers: {
      ...boardHeaders,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify([{ jsonrpc: "2.0", id: 1, method: "tools/list" }]),
  });
  const ownerToken = (value) => ({ Authorization: `Bearer ${value}` });
  const read = () =>
    post(member, "/mcp/connections", {
      ...selected,
      scopes: ["issues_read"],
    });
  const beforeSuspend = expectStatus(await read(), 201);
  const accountUrl = `/admin/users/${account.id}`;
  const changeAccount = async (action) => {
    const { revision } = expectStatus(await owner.request(accountUrl), 200);
    return owner.request(`${accountUrl}/${action}`, {
      method: "POST",
      headers: { "If-Match": `"${revision}"` },
      body: { reason: "Verify MCP connection lifecycle" },
    });
  };
  expectStatus(await changeAccount("suspend"), 200);
  assert.equal((await rpc({}, ownerToken(beforeSuspend.token))).status, 401);
  expectStatus(await changeAccount("reactivate"), 200);
  assert.equal((await rpc({}, ownerToken(beforeSuspend.token))).status, 401);
  expectStatus(
    await post(member, "/auth/login", {
      username,
      password: permanentPassword,
    }),
    200,
  );
  const beforeRemoval = expectStatus(await read(), 201);
  expectStatus(
    await owner.request(`/projects/${project.id}/members/${account.id}`, {
      method: "DELETE",
    }),
    200,
  );
  expectStatus(
    await post(owner, `/projects/${project.id}/members`, {
      username,
      role: "viewer",
    }),
    201,
  );
  assert.equal((await rpc({}, ownerToken(beforeRemoval.token))).status, 401);

  const rolesUrl = `/projects/${project.id}/roles`;
  const customRole = expectStatus(
    await post(owner, rolesUrl, {
      name: "MCP issue editor",
      permissions: ["issues"],
    }),
    201,
  );
  expectStatus(
    await post(owner, `/projects/${project.id}/members`, {
      username,
      role: customRole.id,
    }),
    201,
  );
  const customGrant = expectStatus(
    await post(member, "/mcp/connections", {
      ...selected,
      scopes: ["issue_create"],
    }),
    201,
  );
  const customClient = new Client({
    name: "charweave-custom-role-test",
    version: "1.0.0",
  });
  t.after(() => customClient.close());
  await customClient.connect(
    new StreamableHTTPClientTransport(url, {
      requestInit: { headers: ownerToken(customGrant.token) },
    }),
  );
  assert.deepEqual(
    (await customClient.listTools()).tools.map(({ name }) => name).sort(),
    ["create_issue", "create_issues"],
  );
  expectStatus(
    await owner.request(`${rolesUrl}/${customRole.id}`, {
      method: "PATCH",
      body: { name: customRole.name, permissions: ["checklists"] },
    }),
    200,
  );
  assert.deepEqual((await customClient.listTools()).tools, []);

  assert.equal(batched.status, 400);
});
