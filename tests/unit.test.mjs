import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createIssueInput,
  editIssueInput,
  issueQuery,
  loginInput,
  projectInput,
} from "../packages/contracts/dist/index.js";

test("shared contracts normalize identifiers", () => {
  assert.equal(
    loginInput.parse({ username: " ADMIN ", password: "any" }).username,
    "admin",
  );
  assert.equal(
    projectInput.parse({ name: "Platform", key: "plat" }).key,
    "PLAT",
  );
});

test("issue create supplies defaults and rejects invalid dates and unknown fields", () => {
  assert.deepEqual(createIssueInput.parse({ title: "Fix rendering" }), {
    title: "Fix rendering",
    description: "",
    type: "task",
    status: "todo",
    priority: "normal",
    dueDate: null,
  });
  assert.equal(
    createIssueInput.safeParse({ title: "Issue", dueDate: "2026-02-30" })
      .success,
    false,
  );
  assert.equal(
    createIssueInput.safeParse({ title: "Issue", version: 2 }).success,
    false,
  );
  assert.equal(editIssueInput.safeParse({ status: "done" }).success, false);
  assert.equal(createIssueInput.safeParse({ title: "Issue\0" }).success, false);
  assert.equal(
    editIssueInput.safeParse({ description: "no\0" }).success,
    false,
  );
  assert.equal(
    issueQuery.safeParse({ sort: "title; SELECT 1" }).success,
    false,
  );
});

test("TOTP matches the RFC 6238 SHA-1 test vector at 59 seconds", async () => {
  const { totp } = await import("../apps/api/dist/mfa.js");
  assert.equal(totp(Buffer.from("12345678901234567890"), 1), "287082");
});
