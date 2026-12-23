import type { Issue } from "@charweave/contracts";

function cell(value: string) {
  // Spreadsheet apps can evaluate formulas even when CSV fields are quoted.
  const safe = /^(?:[\s\p{Cf}]*[=+\-@＝＋－＠]|[\t\r\n])/u.test(value)
    ? "'" + value
    : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function issuesCsv(issues: (Issue & { statusName: string })[]) {
  const header =
    "Key,Title,Description,Type,Status,Priority,Assignee,Reporter,Start date,Due date,Created at,Updated at,Archived at";
  const lines = issues.map((issue) =>
    [
      issue.key,
      issue.title,
      issue.description,
      issue.type,
      issue.statusName,
      issue.priority,
      issue.assignee?.displayName ?? "",
      issue.reporter,
      issue.startDate ?? "",
      issue.dueDate ?? "",
      new Date(issue.createdAt).toISOString(),
      new Date(issue.updatedAt).toISOString(),
      issue.archivedAt ? new Date(issue.archivedAt).toISOString() : "",
    ]
      .map(cell)
      .join(","),
  );
  return "\uFEFF" + [header, ...lines, ""].join("\r\n");
}
