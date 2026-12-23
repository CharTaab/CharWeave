import { useState } from "react";
import { csvImportLimit } from "@charweave/contracts";
import type { CsvImportResult, Session } from "@charweave/contracts";
import { api } from "./api";
import { AsyncForm, DataCell, DataTable, Dialog, Field } from "./ui";

const rowStatus = {
  ready: "Ready",
  invalid: "Blocked",
  existing: "Already imported",
  imported: "Imported",
};

export function CsvImport({
  projectId,
  session,
  close,
  refresh,
}: {
  projectId: string;
  session: Session;
  close: () => void;
  refresh: () => Promise<void>;
}) {
  const [selection, select] = useState<{
    csv: string;
    result: CsvImportResult;
    applied: boolean;
  }>();
  const run = (csv: string, approved?: number[]) =>
    api<CsvImportResult>(`/projects/${projectId}/issues/import`, {
      method: "POST",
      csrf: session.csrfToken,
      body: { csv, commit: Boolean(approved), approved },
    });
  const action = selection?.applied ? "Done" : "Import ready rows";
  const ready =
    selection?.result.rows.filter((row) => row.status === "ready").length ?? 0;
  const imported =
    selection?.result.rows.filter((row) => row.status === "imported").length ??
    0;
  return (
    <Dialog title="Import issues from CSV" onClose={close} drawer>
      {selection ? (
        <>
          <p role="status">
            {selection.applied
              ? `${imported} ${imported === 1 ? "issue" : "issues"} imported.`
              : `${ready} of ${selection.result.rows.length} rows ready to import.`}
          </p>
          {!!selection.result.ignored.length && (
            <p>Ignored columns: {selection.result.ignored.join(", ")}</p>
          )}
          <DataTable
            label="Import rows"
            columns={["Record", "Title", "Result"]}
          >
            {selection.result.rows.map((row) => (
              <tr key={row.row} role="row">
                <DataCell>{row.row}</DataCell>
                <DataCell label="Title">{row.title || "Untitled"}</DataCell>
                <DataCell label="Result">
                  {row.message ?? rowStatus[row.status]}
                </DataCell>
              </tr>
            ))}
          </DataTable>
          {selection.applied || ready === 0 ? (
            <div className="form-actions">
              <button
                type="button"
                className="button secondary"
                onClick={() => select(undefined)}
              >
                Choose another file
              </button>
              <button type="button" className="button primary" onClick={close}>
                Done
              </button>
            </div>
          ) : (
            <AsyncForm
              submitLabel={action}
              cancel={() => select(undefined)}
              onSubmit={async () => {
                const result = await run(
                  selection.csv,
                  selection.result.rows
                    .filter((row) => row.status === "ready")
                    .map(({ row }) => row),
                );
                select({ ...selection, result, applied: true });
                await refresh();
              }}
            >
              <p>Blocked rows are skipped. Existing issues stay as they are.</p>
            </AsyncForm>
          )}
        </>
      ) : (
        <AsyncForm
          submitLabel="Preview CSV"
          onSubmit={async (form) => {
            const file = form.get("file");
            if (
              !(file instanceof File) ||
              !file.size ||
              file.size > csvImportLimit
            )
              throw new Error("Choose a CSV file up to 24,000 bytes.");
            const csv = new TextDecoder("utf-8", { fatal: true }).decode(
              await file.arrayBuffer(),
            );
            select({ csv, result: await run(csv), applied: false });
          }}
        >
          <Field label="CSV file" hint="Up to 100 data rows and 24,000 bytes.">
            <input
              name="file"
              type="file"
              accept=".csv,text/csv"
              required
              data-initial-focus
            />
          </Field>
          <p>
            Include External ID and Title headers. Key also works as the
            external ID. Optional columns are Description, Type, Status,
            Priority, Start date, and Due date.
          </p>
        </AsyncForm>
      )}
    </Dialog>
  );
}
