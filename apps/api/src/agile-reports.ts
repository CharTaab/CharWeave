import { one, rows, sql } from "@charweave/db";
import type { Executor } from "@charweave/db";
import type {
  AgileReport,
  FlowDay,
  SprintVelocity,
} from "@charweave/contracts";
import { notFound } from "./http.js";
import { issueVisible } from "./issue-access.js";

type ReportSprint = {
  id: string;
  name: string;
  startedAt: string | null;
  closedAt: string | null;
};

function visibleIssues(projectId: string, userId: string) {
  return sql`SELECT i.id FROM issues i WHERE i.project_id = ${projectId} AND ${issueVisible(userId)}`;
}

// Scope is computed from the last recorded state at each UTC day's cutoff.
function dailyFlow(
  db: Executor,
  projectId: string,
  userId: string,
  tracking: string,
  sprint?: ReportSprint,
) {
  const end = sprint?.closedAt ?? null;
  const start = sprint?.startedAt ?? null;
  const limit = sprint ? 89 : 29;
  return rows<FlowDay>(
    db,
    sql`WITH visible AS MATERIALIZED (${visibleIssues(projectId, userId)}),
    window_end AS (SELECT coalesce(${end}::timestamptz, now()) AS at),
    days AS (
      SELECT day::date AS day, least(
        (day::date + 1)::timestamp AT TIME ZONE 'UTC', window_end.at
      ) AS cutoff
      FROM window_end CROSS JOIN LATERAL generate_series(
        greatest(${tracking}::date, (${start}::timestamptz AT TIME ZONE 'UTC')::date,
          (window_end.at AT TIME ZONE 'UTC')::date - ${limit}::integer)::timestamp,
        (window_end.at AT TIME ZONE 'UTC')::date::timestamp,
        interval '1 day'
      ) AS day
    )
    SELECT d.day::text, count(e.issue_id) FILTER (WHERE e.category = 'todo')::int AS todo,
      count(e.issue_id) FILTER (WHERE e.category = 'in_progress')::int AS "inProgress",
      count(e.issue_id) FILTER (WHERE e.category = 'done')::int AS done
    FROM days d LEFT JOIN visible v ON true
    LEFT JOIN LATERAL (
      SELECT issue_id, category, sprint_id, archived FROM issue_flow_events
      WHERE issue_id = v.id AND occurred_at < d.cutoff
      ORDER BY occurred_at DESC, version DESC LIMIT 1
    ) e ON NOT e.archived AND ${sprint ? sql`e.sprint_id = ${sprint.id}` : sql`true`}
    GROUP BY d.day ORDER BY d.day`,
  );
}

function sprintSummary(
  db: Executor,
  projectId: string,
  userId: string,
  sprintId?: string,
) {
  return rows<SprintVelocity>(
    db,
    sql`WITH visible AS MATERIALIZED (${visibleIssues(projectId, userId)}),
    selected AS (
      SELECT id, name, closed_at FROM sprints s WHERE s.project_id = ${projectId}
        AND ${sprintId ? sql`s.id = ${sprintId}` : sql`s.state = 'completed'`}
      ORDER BY s.closed_at DESC, s.id LIMIT 12
    )
    SELECT s.id, s.name, coalesce(count(v.id) FILTER (WHERE h.event = 'active'), 0)::int AS committed,
      coalesce(count(v.id) FILTER (WHERE h.event = 'completed' AND snapshot.value->>'done' = 'true'), 0)::int AS finished
    FROM selected s LEFT JOIN sprint_history h ON h.sprint_id = s.id
    LEFT JOIN LATERAL jsonb_array_elements(h.issues) AS snapshot ON true
    LEFT JOIN visible v ON v.id = (snapshot.value->>'id')::uuid
    GROUP BY s.id, s.name, s.closed_at ORDER BY s.closed_at DESC, s.id`,
  );
}

async function cycleTime(db: Executor, projectId: string, userId: string) {
  return (
    (await one<AgileReport["cycleTime"]>(
      db,
      sql`WITH visible AS MATERIALIZED (${visibleIssues(projectId, userId)}),
    changes AS (
      SELECT e.issue_id, e.category, e.occurred_at, e.baseline,
        lag(e.category) OVER (PARTITION BY e.issue_id ORDER BY e.version) AS previous
      FROM issue_flow_events e JOIN visible v ON v.id = e.issue_id
    ), periods AS (
      SELECT issue_id,
        min(occurred_at) FILTER (WHERE category = 'in_progress' AND previous IS DISTINCT FROM category AND NOT baseline) AS started,
        max(occurred_at) FILTER (WHERE category = 'done' AND previous IS DISTINCT FROM category AND NOT baseline) AS finished
      FROM changes GROUP BY issue_id
    )
    SELECT count(*)::int AS samples, percentile_cont(0.5) WITHIN GROUP (
      ORDER BY extract(epoch FROM (periods.finished - periods.started)) / 3600.0
    ) AS "medianHours"
    FROM periods JOIN issues i ON i.id = periods.issue_id
    JOIN board_columns b ON b.project_id = i.project_id AND b.id = i.status AND b.category = 'done'
    WHERE periods.started <= periods.finished AND periods.finished >= now() - interval '30 days'`,
    )) ?? { samples: 0, medianHours: null }
  );
}

export async function agileReport(
  db: Executor,
  projectId: string,
  userId: string,
  sprintId?: string,
): Promise<AgileReport> {
  const tracking = await one<{ day: string }>(
    db,
    sql`SELECT ((applied_at AT TIME ZONE 'UTC')::date)::text AS day
    FROM schema_migrations WHERE id = '012_roadmap_workflows.sql'`,
  );
  if (!tracking) throw new Error("Agile report tracking is unavailable.");
  const sprint = sprintId
    ? await one<ReportSprint>(
        db,
        sql`SELECT id, name, started_at::text AS "startedAt",
    closed_at::text AS "closedAt" FROM sprints WHERE id = ${sprintId} AND project_id = ${projectId}`,
      )
    : undefined;
  if (sprintId && !sprint) throw notFound();

  const flow = await dailyFlow(db, projectId, userId, tracking.day);
  const velocity = await sprintSummary(db, projectId, userId);
  const cycle = await cycleTime(db, projectId, userId);
  const summary =
    sprint && (await sprintSummary(db, projectId, userId, sprint.id))[0];
  return {
    trackingSince: tracking.day,
    flow,
    velocity,
    cycleTime: cycle,
    sprint: summary
      ? {
          ...summary,
          flow: sprint.startedAt
            ? await dailyFlow(db, projectId, userId, tracking.day, sprint)
            : [],
        }
      : null,
  };
}
