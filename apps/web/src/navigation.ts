import { createRootRoute } from "@tanstack/react-router";
import {
  issueGrouping,
  priorities,
  statusId,
  uuid,
} from "@charweave/contracts";
import type {
  BoardStatus,
  Priority,
  SavedViewSettings,
} from "@charweave/contracts";

export type Search = {
  workspace?: string;
  project?: string;
  section?: "admin";
  mcp?: "access";
  view?: "list" | "calendar" | "gantt" | "archive";
  month?: string;
  issue?: string;
  q?: string;
  status?: BoardStatus;
  priority?: Priority;
  assignee?: string;
  sprint?: string;
  sort?: "oldest";
  groupBy?: SavedViewSettings["groupBy"];
};

const id = (value: unknown) =>
  typeof value === "string" && /^[0-9a-f-]{36}$/.test(value)
    ? value
    : undefined;
export const rootRoute = createRootRoute({
  validateSearch(search: Record<string, unknown>): Search {
    return {
      workspace: id(search.workspace),
      project: id(search.project),
      issue: id(search.issue),
      section: search.section === "admin" ? "admin" : undefined,
      mcp: search.mcp === "access" ? "access" : undefined,
      view:
        search.view === "list" ||
        search.view === "calendar" ||
        search.view === "gantt" ||
        search.view === "archive"
          ? search.view
          : undefined,
      month:
        typeof search.month === "string" &&
        /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(search.month)
          ? search.month
          : undefined,
      q:
        typeof search.q === "string"
          ? search.q.replaceAll("\0", "").slice(0, 120) || undefined
          : undefined,
      status: statusId.safeParse(search.status).success
        ? (search.status as BoardStatus)
        : undefined,
      priority: priorities.find((value) => value === search.priority),
      assignee:
        search.assignee === "unassigned"
          ? "unassigned"
          : uuid.safeParse(search.assignee).data,
      sprint:
        search.sprint === "backlog"
          ? "backlog"
          : uuid.safeParse(search.sprint).data,
      sort: search.sort === "oldest" ? "oldest" : undefined,
      groupBy: issueGrouping.safeParse(search.groupBy).data,
    };
  },
});
