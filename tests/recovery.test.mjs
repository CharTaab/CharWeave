import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { closeSync, mkdtempSync, openSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  admin,
  client,
  enrollTestAdmin,
  expectStatus,
  identifier,
} from "./fixture.mjs";

function compose(project, args, { files = [], port, input, output } = {}) {
  return spawnSync(
    "docker",
    [
      "compose",
      "-p",
      project,
      ...files.flatMap((file) => ["-f", file]),
      ...args,
    ],
    {
      encoding: "utf8",
      env: port ? { ...process.env, CHARWEAVE_PORT: port } : process.env,
      stdio: [input ?? "ignore", output ?? "pipe", "pipe"],
      timeout: 120_000,
    },
  );
}

function run(project, args, options) {
  const result = compose(project, args, options);
  assert.equal(result.status, 0, result.stderr || result.error?.message);
}

test("a cold backup restores accounts, issues, attachments, and saved views into empty Compose volumes", async (t) => {
  enrollTestAdmin();
  const source = process.env.CW_TEST_COMPOSE_PROJECT;
  const destination = `${source}-restore-${identifier()}`;
  const port = process.env.CW_TEST_RECOVERY_PORT ?? "18092";
  const files = ["compose.yaml", "compose.recovery.yaml"];
  const recovery = ["run", "--rm", "-T", "--no-deps", "recovery"];
  const temp = mkdtempSync(join(tmpdir(), "charweave-recovery-"));
  const archive = join(temp, "installation.tar.gz");
  t.after(() => rmSync(temp, { recursive: true }));

  const owner = client();
  expectStatus(
    await owner.request("/auth/login", { method: "POST", body: admin }),
    200,
  );
  const slug = `recovery-${identifier()}`;
  const workspace = expectStatus(
    await owner.request("/workspaces", {
      method: "POST",
      body: { name: "Recovery check", slug },
    }),
    201,
  );
  const project = expectStatus(
    await owner.request(`/workspaces/${workspace.id}/projects`, {
      method: "POST",
      body: { name: "Recovery check", key: `R${identifier()}` },
    }),
    201,
  );
  const issue = expectStatus(
    await owner.request(`/projects/${project.id}/issues`, {
      method: "POST",
      headers: { "idempotency-key": identifier() },
      body: { title: "Restore this issue" },
    }),
    201,
  );
  const contents = "Restore these attachment bytes.";
  const attachment = expectStatus(
    await owner.request(`/issues/${issue.id}/attachments`, {
      method: "POST",
      body: {
        name: "restore.txt",
        content: Buffer.from(contents).toString("base64"),
      },
    }),
    201,
  );
  const viewsPath = `/projects/${project.id}/views`;
  const view = expectStatus(
    await owner.request(viewsPath, {
      method: "POST",
      body: {
        name: "Recovery view",
        visibility: "personal",
        settings: { view: "list" },
      },
    }),
    201,
  );
  expectStatus(
    await owner.request(`${viewsPath}/${view.id}/pin`, {
      method: "PATCH",
      body: { pinned: true },
    }),
    200,
  );

  const live = compose(source, [...recovery, "backup"], {
    files,
    output: "ignore",
  });
  assert.equal(live.status, 1, live.stderr);
  assert.match(live.stderr, /Stop PostgreSQL cleanly/);

  run(source, ["stop", "gateway", "api", "worker", "db"]);
  const output = openSync(archive, "wx", 0o600);
  try {
    run(source, [...recovery, "backup"], { files, output });
  } finally {
    closeSync(output);
    run(source, ["up", "-d", "--wait"]);
  }

  t.after(() => run(destination, ["down", "--volumes"], { files, port }));
  const input = openSync(archive, "r");
  try {
    run(destination, [...recovery, "restore"], { files, port, input });
  } finally {
    closeSync(input);
  }
  const nonempty = compose(destination, [...recovery, "restore"], {
    files,
    port,
  });
  assert.equal(nonempty.status, 1, nonempty.stderr);
  assert.match(nonempty.stderr, /empty volumes/);

  run(destination, ["up", "--build", "-d", "--wait", "db"], { port });
  run(
    destination,
    [
      "exec",
      "-T",
      "db",
      "gosu",
      "postgres",
      "psql",
      "--no-psqlrc",
      "--dbname=charweave",
      "--set",
      "ON_ERROR_STOP=1",
      "--command=TRUNCATE cw.sessions",
    ],
    { port },
  );
  run(destination, ["up", "--build", "-d", "--wait"], { port });
  const origin = `http://localhost:${port}/api/v1`;
  const revoked = await fetch(`${origin}/auth/me`, {
    headers: { cookie: owner.cookie() },
  });
  assert.equal(revoked.status, 401);
  const login = await fetch(`${origin}/auth/login`, {
    method: "POST",
    headers: {
      origin: new URL(origin).origin,
      "content-type": "application/json",
    },
    body: JSON.stringify(admin),
  });
  assert.equal(login.status, 200);
  const headers = { cookie: login.headers.get("set-cookie").split(";", 1)[0] };
  const restored = await fetch(`${origin}/issues/${issue.id}`, { headers });
  assert.equal(restored.status, 200);
  assert.deepEqual((await restored.json()).data, issue);
  const restoredFile = await fetch(
    `${origin}/issues/${issue.id}/attachments/${attachment.id}`,
    { headers },
  );
  assert.equal(restoredFile.status, 200);
  assert.equal(await restoredFile.text(), contents);
  const restoredViews = await fetch(`${origin}${viewsPath}`, { headers });
  assert.equal(restoredViews.status, 200);
  assert.deepEqual((await restoredViews.json()).data, [
    { ...view, pinned: true },
  ]);
});
