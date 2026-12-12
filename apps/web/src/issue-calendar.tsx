import type { Issue } from "@charweave/contracts";

const iso = (date: Date) => date.toISOString().slice(0, 10);
export function currentCalendarMonth() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function calendarDates(month: string) {
  const start = new Date(`${month}-01T00:00:00Z`);
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  return { start, end };
}

export function IssueCalendar({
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
  const longDay = new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  const monthLabel = new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(start);
  const weekday = new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    timeZone: "UTC",
  });
  const issuesByDate = new Map<string, Issue[]>();
  for (const issue of issues) {
    if (!issue.dueDate) continue;
    const sameDay = issuesByDate.get(issue.dueDate);
    if (sameDay) sameDay.push(issue);
    else issuesByDate.set(issue.dueDate, [issue]);
  }
  function move(direction: number) {
    const target = new Date(start);
    target.setUTCMonth(target.getUTCMonth() + direction);
    onMonth(iso(target).slice(0, 7));
  }
  return (
    <section aria-label="Due-date calendar">
      <header className="feature-heading calendar-header">
        <h2>{monthLabel}</h2>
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
      <div className="issue-calendar">
        {Array.from({ length: 7 }, (_, index) => (
          <span key={index} className="calendar-weekday" aria-hidden="true">
            {weekday.format(new Date(Date.UTC(2024, 0, index + 7)))}
          </span>
        ))}
        {Array.from({ length: start.getUTCDay() }, (_, index) => (
          <span
            className="calendar-spacer"
            aria-hidden="true"
            key={`spacer-${index}`}
          />
        ))}
        {Array.from({ length: end.getUTCDate() }, (_, index) => {
          const date = new Date(start);
          date.setUTCDate(index + 1);
          const day = iso(date);
          const items = issuesByDate.get(day) ?? [];
          return (
            <div
              key={day}
              className={
                items.length ? "calendar-day" : "calendar-day calendar-empty"
              }
            >
              <time aria-label={longDay.format(date)} dateTime={day}>
                <span className="calendar-numeric-date">{index + 1}</span>
                <span className="calendar-agenda-date">
                  {longDay.format(date)}
                </span>
              </time>
              {items.map((item) => (
                <button
                  key={item.id}
                  className="table-issue"
                  onClick={() => onOpen(item.id)}
                >
                  <bdi>{item.key}</bdi>
                  <span>{item.title}</span>
                </button>
              ))}
            </div>
          );
        })}
      </div>
      {issues.length === 0 && <p>No issues due this month.</p>}
    </section>
  );
}
