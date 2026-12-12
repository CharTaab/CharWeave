import { setTimeout as delay } from "node:timers/promises";
import { writeFile, rename } from "node:fs/promises";
import { checkSchema, connect, sql } from "@charweave/db";
import { notifyDueIssues } from "./notifications.js";

const abort = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => abort.abort());
const connection = connect("app", 1);

try {
  while (!abort.signal.aborted) {
    try {
      await checkSchema(connection.db);
      await connection.db
        .execute(sql`DELETE FROM sessions WHERE token_digest IN (
        SELECT token_digest FROM sessions
        WHERE expires_at <= now() ORDER BY expires_at LIMIT 500
      )`);
      await connection.db
        .execute(sql`DELETE FROM issue_creations WHERE (user_id, project_id, idempotency_key) IN (
        SELECT user_id, project_id, idempotency_key FROM issue_creations
        WHERE expires_at <= now() ORDER BY expires_at LIMIT 500
      )`);
      await notifyDueIssues(connection.db);
      await writeFile("/tmp/cw-heartbeat-next", String(Date.now()), {
        mode: 0o600,
      });
      await rename("/tmp/cw-heartbeat-next", "/tmp/cw-heartbeat");
    } catch {
      console.error(
        "CharWeave could not complete its database maintenance cycle.",
      );
    }
    await delay(15000, undefined, { signal: abort.signal }).catch(
      (error: unknown) => {
        if (!(error instanceof Error) || error.name !== "AbortError")
          throw error;
      },
    );
  }
} finally {
  await connection.close();
}
