import { createIssueInput, csvImportLimit } from "@charweave/contracts";
import type {
  BoardColumn,
  CreateIssue,
  CsvImportRow,
} from "@charweave/contracts";
import { ApiError } from "./http.js";

type ParsedRow = CsvImportRow & { externalId?: string; issue?: CreateIssue };

function invalidCsv(message: string) {
  return new ApiError("INVALID_CSV", message, 400);
}

function readCsv(input: string) {
  if (Buffer.byteLength(input, "utf8") > csvImportLimit)
    throw invalidCsv("Choose a CSV file up to 24,000 bytes.");
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/u.test(input))
    throw invalidCsv("The CSV contains unsupported control characters.");
  const csv = input.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoting: "open" | "closed" | undefined;
  const finishField = () => {
    row.push(value);
    if (row.length > 40) throw invalidCsv("Use at most 40 CSV columns.");
    value = "";
    quoting = undefined;
  };
  const finishRow = () => {
    finishField();
    rows.push(row);
    if (rows.length > 101)
      throw invalidCsv("Import at most 100 data rows at a time.");
    row = [];
  };
  for (let index = 0; index < csv.length; index++) {
    const character = csv[index];
    if (quoting === "open") {
      if (character !== '"') value += character;
      else if (csv[index + 1] === '"') {
        value += '"';
        index++;
      } else quoting = "closed";
    } else if (character === ",") {
      finishField();
    } else if (character === "\r" || character === "\n") {
      if (character === "\r" && csv[index + 1] === "\n") index++;
      finishRow();
    } else if (character === '"' && !value && !quoting) {
      quoting = "open";
    } else if (character === '"' || quoting === "closed") {
      throw invalidCsv(
        `Check the quotation marks in CSV record ${rows.length + 1}.`,
      );
    } else {
      value += character;
    }
  }
  if (quoting === "open")
    throw invalidCsv("Close the quoted field at the end of the CSV.");
  if (quoting === "closed" || row.length || value) finishRow();
  return rows;
}

export function parseIssueCsv(
  csv: string,
  columns: Pick<BoardColumn, "id" | "name">[],
) {
  const [header, ...records] = readCsv(csv);
  if (!header) throw invalidCsv("Add a CSV header and at least one issue.");
  const fields = [
    "external id",
    "title",
    "description",
    "type",
    "status",
    "priority",
    "start date",
    "due date",
  ];
  const indexes = new Map<string, number>();
  const ignored: string[] = [];
  for (const [index, raw] of header.entries()) {
    const normalized = raw
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, " ");
    const field = normalized === "key" ? "external id" : normalized;
    if (!fields.includes(field)) {
      if (raw.trim()) ignored.push(raw.trim().slice(0, 100));
      continue;
    }
    if (indexes.has(field))
      throw invalidCsv(`The CSV has more than one ${field} column.`);
    indexes.set(field, index);
  }
  if (!indexes.has("external id") || !indexes.has("title"))
    throw invalidCsv("Include External ID (or Key) and Title columns.");

  const seen = new Set<string>();
  const rows: ParsedRow[] = [];
  for (const [index, record] of records.entries()) {
    if (record.every((cell) => !cell.trim())) continue;
    const field = (name: string) =>
      record[indexes.get(name) ?? -1]?.trim() ?? "";
    const title = field("title");
    const result = { row: index + 2, title: title.slice(0, 180) };
    const externalId = field("external id");
    const rawStatus = field("status");
    const status =
      columns.find(({ id }) => id === rawStatus) ??
      columns.find(
        ({ name }) => name.toLowerCase() === rawStatus.toLowerCase(),
      );
    const parsed = createIssueInput.safeParse({
      title,
      description: field("description"),
      type: field("type").toLowerCase() || undefined,
      priority: field("priority").toLowerCase() || undefined,
      startDate: field("start date") || undefined,
      status: status?.id,
      dueDate: field("due date") || undefined,
    });
    const message =
      record.length !== header.length
        ? "The number of fields does not match the header."
        : !externalId || externalId.length > 120 || /[\r\n\t]/.test(externalId)
          ? "Enter an external ID up to 120 characters."
          : seen.has(externalId)
            ? "This external ID already appears in the file."
            : rawStatus && !status
              ? "Choose a status from this project's board."
              : !parsed.success
                ? `Check the ${parsed.error.issues[0]?.path.join(".") || "issue"} field.`
                : parsed.data.startDate &&
                    parsed.data.dueDate &&
                    parsed.data.startDate > parsed.data.dueDate
                  ? "The start date must be on or before the due date."
                  : undefined;
    if (message || !parsed.success)
      rows.push({ ...result, status: "invalid", message });
    else {
      seen.add(externalId);
      rows.push({ ...result, status: "ready", externalId, issue: parsed.data });
    }
  }
  if (!rows.length)
    throw invalidCsv("Add at least one issue below the CSV header.");
  return { rows, ignored };
}
