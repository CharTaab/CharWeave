import { createRootRoute } from "@tanstack/react-router";
import { priorities, statusId, uuid } from "@charweave/contracts";
import type { BoardStatus, Priority } from "@charweave/contracts";

export type Search = {
  workspace?: string;
  project?: string;
  section?: "admin";
  mcp?: "access";
  view?: "list";
  issue?: string;
  q?: string;
  status?: BoardStatus;
  priority?: Priority;
  assignee?: string;
  sprint?: string;
  sort?: "oldest";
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
      view: search.view === "list" ? "list" : undefined,
      q:
        typeof search.q === "string"
          ? search.q.slice(0, 120) || undefined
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
    };
  },
});
