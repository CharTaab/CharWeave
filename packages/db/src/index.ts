import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/node-postgres";
import { sql, type SQL } from "drizzle-orm";
import pg from "pg";

export { sql };

export function connect(role: "app" | "migration" = "app", max = 8) {
  const defaultPath =
    role === "app"
      ? "/run/charweave/app-db/password"
      : "/run/charweave/migration/password";
  const password = readFileSync(
    process.env.CW_DB_PASSWORD_FILE ?? defaultPath,
    "utf8",
  ).trim();
  if (!/^[a-f0-9]{64}$/.test(password))
    throw new Error("Database credential file is invalid.");
  const pool = new pg.Pool({
    host: process.env.CW_DB_HOST ?? "db",
    port: Number(process.env.CW_DB_PORT ?? 5432),
    database: "charweave",
    user: role === "app" ? "cw_app" : "cw_migrator",
    password,
    max,
    connectionTimeoutMillis: 3000,
    statement_timeout: 8000,
    idle_in_transaction_session_timeout: 10000,
  });
  pool.on("error", () =>
    console.error("An idle database connection was lost."),
  );
  return { db: drizzle(pool), close: () => pool.end() };
}

export type Database = ReturnType<typeof connect>["db"];
export type Executor = Pick<Database, "execute">;

export async function rows<T extends Record<string, unknown>>(
  db: Executor,
  query: SQL,
): Promise<T[]> {
  return (await db.execute(query)).rows as T[];
}

export async function one<T extends Record<string, unknown>>(
  db: Executor,
  query: SQL,
): Promise<T | undefined> {
  return (await rows<T>(db, query))[0];
}

export const schemaVersion = "011_issue_bulk_requests.sql";

export async function checkSchema(db: Executor) {
  const version = await one<{ id: string }>(
    db,
    sql`SELECT id FROM schema_migrations ORDER BY id DESC LIMIT 1`,
  );
  if (version?.id !== schemaVersion)
    throw new Error("The database schema is incompatible.");
}
