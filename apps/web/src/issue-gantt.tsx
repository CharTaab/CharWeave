import type { Issue } from "@charweave/contracts";
import type { CSSProperties } from "react";
import { calendarDates } from "./issue-calendar";

export function IssueGantt({
  month,
  issues,
  onMonth,
  onOpen,
}: {
  month: string;
  issues: Issue[];
  onMonth: (month: string | undefined) => void;
  onOpen: (id: string) => void;
}) {
  const { start, end } = calendarDates(month);
  const days = end.getUTCDate();
  const firstDay = start.toISOString().slice(0, 10);
  const lastDay = end.toISOString().slice(0, 10);
  const scheduled = issues.filter((issue) => {
    const first = issue.startDate ?? issue.dueDate;
    const last = issue.dueDate ?? issue.startDate;
    return first && last && first <= lastDay && last >= firstDay;
  });
  const unscheduled = issues.filter(
    (issue) => !issue.startDate && !issue.dueDate,
  );
  const label = new Intl.DateTimeFormat(undefined, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(start);
  function move(direction: number) {
    const target = new Date(start);
    target.setUTCMonth(target.getUTCMonth() + direction);
    onMonth(target.toISOString().slice(0, 7));
  }
  return (
    <section aria-label="Gantt chart">
      <header className="feature-heading calendar-header">
        <div>
          <h2>{label}</h2>
          <p>
            Issues with a start or due date appear on the timeline. Scroll
            horizontally to see the rest of the month.
          </p>
        </div>
        <div className="feature-actions">
          <button
            className="button secondary"
            disabled={month === "0001-01"}
            onClick={() => move(-1)}
          >
            Previous month
          </button>
          <button
            className="button secondary"
            onClick={() => onMonth(undefined)}
          >
            Today
          </button>
          <button
            className="button secondary"
            disabled={month === "9999-12"}
            onClick={() => move(1)}
          >
            Next month
          </button>
        </div>
      </header>
      <div
        className="gantt-scroll"
        role="region"
        aria-label="Gantt timeline"
        tabIndex={0}
      >
        <div
          className="gantt-grid"
          style={{ "--gantt-days": days } as CSSProperties}
        >
          <div className="gantt-heading">
            <strong>Issue</strong>
            <div className="gantt-days">
              {Array.from({ length: days }, (_, i) => (
                <span key={i}>{i + 1}</span>
              ))}
            </div>
          </div>
          {scheduled.map((issue) => {
            const first = issue.startDate ?? issue.dueDate!;
            const last = issue.dueDate ?? issue.startDate!;
            const from = first < firstDay ? 1 : Number(first.slice(8, 10));
            const to = last > lastDay ? days : Number(last.slice(8, 10));
            return (
              <div className="gantt-row" key={issue.id}>
                <button
                  className="gantt-issue"
                  title={issue.title}
                  onClick={() => onOpen(issue.id)}
                >
                  <bdi>{issue.key}</bdi>
                  <span>{issue.title}</span>
                </button>
                <div className="gantt-track">
                  <button
                    className="gantt-bar"
                    style={{ gridColumn: `${from} / ${to + 1}` }}
                    onClick={() => onOpen(issue.id)}
                    aria-label={`${issue.key}: ${issue.title}, ${first} to ${last}`}
                  >
                    <span>{issue.title}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {scheduled.length === 0 && (
        <p>No loaded issues scheduled for this month.</p>
      )}
      {unscheduled.length > 0 && (
        <div className="gantt-unscheduled">
          <h3>Unscheduled</h3>
          <p>Add a start or due date to show these issues on the timeline.</p>
          {unscheduled.map((issue) => (
            <button
              key={issue.id}
              className="table-issue"
              onClick={() => onOpen(issue.id)}
            >
              <bdi>{issue.key}</bdi>
              <span>{issue.title}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
