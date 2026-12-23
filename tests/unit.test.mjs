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

test("CSV import parses exported keys and rejects malformed or oversized input", async () => {
  const { parseIssueCsv } = await import("../apps/api/dist/csv-import.js");
  const columns = [{ id: "todo", name: "To do" }];
  const parsed = parseIssueCsv(
    '\uFEFFKey,Title,Status\r\nOLD-1,"Quoted ""title""",To do\r\nOLD-2,Invalid,Unknown',
    columns,
  );
  assert.equal(parsed.rows[0].issue.title, 'Quoted "title"');
  assert.equal(parsed.rows[0].externalId, "OLD-1");
  assert.equal(parsed.rows[1].status, "invalid");
  const dates = parseIssueCsv(
    "Key,Title,Start date,Due date\nOLD-3,Scheduled,2026-03-01,2026-03-03\nOLD-4,Invalid,2026-03-04,2026-03-03",
    columns,
  );
  assert.equal(dates.rows[0].issue.startDate, "2026-03-01");
  assert.equal(dates.rows[1].status, "invalid");
  assert.throws(
    () => parseIssueCsv('Key,Title\nOLD-1,"Unclosed', columns),
    /Close the quoted field/,
  );
  assert.throws(
    () => parseIssueCsv("Key,Title\n" + "W".repeat(24000), columns),
    /24,000 bytes/,
  );
});

test("TOTP matches the RFC 6238 SHA-1 test vector at 59 seconds", async () => {
  const { totp } = await import("../apps/api/dist/mfa.js");
  assert.equal(totp(Buffer.from("12345678901234567890"), 1), "287082");
});
