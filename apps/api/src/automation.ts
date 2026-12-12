import { one, rows, sql } from "@charweave/db";
import type { Executor } from "@charweave/db";
import { hasProjectPermission } from "@charweave/contracts";
import type { AutomationInput, Issue, Project } from "@charweave/contracts";
import { issueVisible } from "./issue-access.js";

export async function runIssueAutomation(
  db: Executor,
  issue: Issue,
  trigger: AutomationInput["trigger"],
) {
  const rules = await rows<{
    id: string;
    ownerId: string;
    active: boolean;
    role: Project["role"] | null;
    permissions: Project["permissions"];
    definition: AutomationInput;
    visible: boolean;
  }>(
    db,
    sql`SELECT r.id, r.owner_id AS "ownerId", u.state = 'active' AND c.temporary_until IS NULL AS active,
    m.role, cr.permissions, r.definition, ${issueVisible(sql`r.owner_id`)} AS visible
    FROM automation_rules r JOIN issues i ON i.id = ${issue.id} JOIN users u ON u.id = r.owner_id
    JOIN credentials c ON c.user_id = u.id
    LEFT JOIN project_members m ON m.project_id = r.project_id AND m.user_id = r.owner_id
    LEFT JOIN project_roles cr ON cr.id = m.custom_role_id
    WHERE r.project_id = ${issue.projectId} AND r.enabled
    ORDER BY r.created_at, r.id`,
  );
  for (const rule of rules) {
    const { definition, role, permissions } = rule;
    if (
      !rule.visible ||
      definition.trigger !== trigger ||
      (definition.issueType && definition.issueType !== issue.type) ||
      (definition.status && definition.status !== issue.status)
    )
      continue;
    const allowed =
      rule.active &&
      role &&
      hasProjectPermission({ role, permissions }, "automation") &&
      hasProjectPermission({ role, permissions }, "issues");
    const { action } = definition;
    let updated: { version: number } | undefined;
    if (allowed) {
      updated = await one<{ version: number }>(
        db,
        action.type === "priority"
          ? sql`UPDATE issues SET priority = ${action.value}, version = version + 1, updated_at = now()
          WHERE id = ${issue.id} AND priority <> ${action.value} RETURNING version`
          : sql`UPDATE issues SET status = ${action.value}, version = version + 1, updated_at = now()
          WHERE id = ${issue.id} AND status <> ${action.value}
            AND EXISTS (SELECT 1 FROM board_columns WHERE project_id = ${issue.projectId} AND id = ${action.value})
          RETURNING version`,
      );
      if (updated)
        await db.execute(sql`INSERT INTO domain_events (issue_id, user_id, type, version, payload)
        VALUES (${issue.id}, ${rule.ownerId}, 'issue.automation', ${updated.version},
          jsonb_build_object('ruleId', ${rule.id}::uuid, 'field', ${action.type}::text))`);
    }
    await db.execute(sql`INSERT INTO automation_runs (rule_id, project_id, issue_id, rule_name, trigger, outcome)
      VALUES (${rule.id}, ${issue.projectId}, ${issue.id}, ${definition.name}, ${trigger}, ${updated ? "applied" : "skipped"})`);
  }
}
