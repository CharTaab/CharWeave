import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type {
  AgileReport,
  FlowDay,
  Project,
  Session,
  Sprint,
} from "@charweave/contracts";
import { api } from "./api";
import { DataCell, DataTable, Dialog, ErrorNote, Field } from "./ui";

function FlowChart({ rows, sprint }: { rows: FlowDay[]; sprint: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context || !rows.length) return;
    const theme = window.matchMedia("(prefers-color-scheme: dark)");
    function draw() {
      if (!element || !context) return;
      const { width, height } = element.getBoundingClientRect();
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      element.width = width * scale;
      element.height = height * scale;
      context.scale(scale, scale);
      const color = (token: string) =>
        getComputedStyle(element).getPropertyValue(token).trim();
      const series = sprint
        ? [
            {
              color: "--cw-info",
              values: rows.map((row) => row.todo + row.inProgress + row.done),
            },
            { color: "--cw-success", values: rows.map((row) => row.done) },
            {
              color: "--cw-warning",
              values: rows.map((row) => row.todo + row.inProgress),
            },
          ]
        : [
            {
              color: "--cw-text-muted",
              values: rows.map((row) => row.todo + row.inProgress + row.done),
            },
            {
              color: "--cw-info",
              values: rows.map((row) => row.inProgress + row.done),
            },
            { color: "--cw-success", values: rows.map((row) => row.done) },
          ];
      const high = Math.max(1, ...series[0]!.values);
      const left = 32,
        right = width - 8,
        top = 14,
        bottom = height - 23;
      const x = (index: number) =>
        rows.length === 1
          ? (left + right) / 2
          : left + (index * (right - left)) / (rows.length - 1);
      const y = (value: number) => bottom - (value * (bottom - top)) / high;
      context.font = "11px system-ui";
      context.fillStyle = color("--cw-text-muted");
      context.strokeStyle = color("--cw-border");
      for (const value of [0, high]) {
        context.beginPath();
        context.moveTo(left, y(value));
        context.lineTo(right, y(value));
        context.stroke();
        context.fillText(String(value), 3, y(value) + 4);
      }
      context.fillText(rows[0]!.day, left, height - 4);
      if (rows.length > 1) {
        const label = rows.at(-1)!.day;
        context.fillText(
          label,
          right - context.measureText(label).width,
          height - 4,
        );
      }
      for (const line of series) {
        context.strokeStyle = color(line.color);
        context.fillStyle = context.strokeStyle;
        context.lineWidth = 2;
        context.beginPath();
        line.values.forEach((value, index) => {
          if (!index) context.moveTo(x(index), y(value));
          else context.lineTo(x(index), y(value));
        });
        if (rows.length === 1) {
          context.arc(x(0), y(line.values[0]!), 3, 0, Math.PI * 2);
          context.fill();
        } else {
          context.stroke();
        }
      }
    }
    const resize = new ResizeObserver(draw);
    resize.observe(element);
    theme.addEventListener("change", draw);
    return () => {
      resize.disconnect();
      theme.removeEventListener("change", draw);
    };
  }, [rows, sprint]);
  return (
    <figure className="report-chart">
      <canvas
        ref={canvas}
        role="img"
        aria-label={
          sprint
            ? "Sprint scope, completed and remaining issue trends"
            : "Cumulative flow trends"
        }
      />
      <figcaption className="feature-actions">
        {sprint ? (
          <>
            <span className="report-info">Scope</span>
            <span className="report-success">Completed</span>
            <span className="report-warning">Remaining</span>
          </>
        ) : (
          <>
            <span>Total scope</span>
            <span className="report-info">In progress and done</span>
            <span className="report-success">Done</span>
          </>
        )}
      </figcaption>
    </figure>
  );
}

function FlowTable({
  rows,
  sprint = false,
}: {
  rows: FlowDay[];
  sprint?: boolean;
}) {
  if (!rows.length) return <p>No tracked days yet.</p>;
  const columns = sprint
    ? ["Day (UTC)", "Scope", "Completed", "Remaining"]
    : ["Day (UTC)", "To do", "In progress", "Done"];
  return (
    <>
      <FlowChart rows={rows} sprint={sprint} />
      <DataTable
        label={sprint ? "Sprint burndown and burnup" : "Cumulative flow"}
        columns={columns}
      >
        {rows.map((row) => (
          <tr key={row.day} role="row">
            <DataCell>{row.day}</DataCell>
            <DataCell label={columns[1]}>
              {sprint ? row.todo + row.inProgress + row.done : row.todo}
            </DataCell>
            <DataCell label={columns[2]}>
              {sprint ? row.done : row.inProgress}
            </DataCell>
            <DataCell label={columns[3]}>
              {sprint ? row.todo + row.inProgress : row.done}
            </DataCell>
          </tr>
        ))}
      </DataTable>
    </>
  );
}

export function AgileReports({
  project,
  session,
  sprints,
  close,
}: {
  project: Project;
  session: Session;
  sprints: Sprint[];
  close: () => void;
}) {
  const [sprint, setSprint] = useState("");
  const query = useQuery({
    queryKey: ["agile-report", session.user.id, project.id, sprint],
    queryFn: () =>
      api<AgileReport>(
        `/projects/${project.id}/reports${sprint ? `?sprint=${sprint}` : ""}`,
      ),
  });
  const report = query.data;
  return (
    <Dialog title="Agile reports" onClose={close} drawer>
      <Field label="Sprint">
        <select
          value={sprint}
          onChange={(event) => setSprint(event.target.value)}
          data-initial-focus
        >
          <option value="">All project issues</option>
          {sprints.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </Field>
      <ErrorNote error={query.error} />
      {query.isPending && <p role="status">Loading reports…</p>}
      {report && !query.isError && (
        <>
          <p>
            Reports count issues you can read. Daily history starts on{" "}
            {report.trackingSince}.
          </p>
          {report.sprint && (
            <section className="feature-card">
              <h3>{report.sprint.name}</h3>
              <p>
                {report.sprint.committed} issues at start ·{" "}
                {report.sprint.finished} issues completed at close
              </p>
              <FlowTable rows={report.sprint.flow} sprint />
            </section>
          )}
          <section className="feature-card">
            <h3>Cycle time</h3>
            <p>
              {report.cycleTime.medianHours === null
                ? "No issues with a recorded start and completion in the last 30 days."
                : `Median ${new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(report.cycleTime.medianHours)} hours across ${report.cycleTime.samples} issues completed in the last 30 days.`}
            </p>
          </section>
          <section className="feature-card">
            <h3>Sprint velocity</h3>
            {report.velocity.length ? (
              <DataTable
                label="Sprint velocity"
                columns={["Sprint", "At start", "Completed"]}
              >
                {report.velocity.map((item) => (
                  <tr key={item.id} role="row">
                    <DataCell>{item.name}</DataCell>
                    <DataCell label="At start">{item.committed}</DataCell>
                    <DataCell label="Completed">{item.finished}</DataCell>
                  </tr>
                ))}
              </DataTable>
            ) : (
              <p>No completed sprints yet.</p>
            )}
          </section>
          <details className="feature-card">
            <summary>Cumulative flow over the last 30 days</summary>
            <FlowTable rows={report.flow} />
          </details>
        </>
      )}
    </Dialog>
  );
}
