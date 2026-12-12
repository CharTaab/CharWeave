import { one, sql } from "@charweave/db";
import type { Executor } from "@charweave/db";
import { notFound } from "./http.js";

// All subtasks share the visibility of their root issue.
export const issueRestricted = sql`EXISTS (
  SELECT 1 FROM issues root WHERE root.id = coalesce(i.parent_id, i.id) AND root.restricted
)`;

export function issueVisible(userId: string | ReturnType<typeof sql>) {
  return sql`(NOT (${issueRestricted}) OR EXISTS (
    SELECT 1 FROM issue_readers allowed_reader
    WHERE allowed_reader.issue_id = coalesce(i.parent_id, i.id)
    AND allowed_reader.user_id = ${userId}
  ))`;
}

export async function assertIssueVisible(
  db: Executor,
  id: string,
  userId: string,
) {
  if (
    !(await one(
      db,
      sql`SELECT i.id FROM issues i WHERE i.id = ${id} AND ${issueVisible(userId)}`,
    ))
  )
    throw notFound();
}
