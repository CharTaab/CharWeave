import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AccessIcon,
  AuthenticatorIcon,
  TeamIcon,
  Building2,
  ChevronDown,
  ChevronRight,
  Folder,
  Kanban,
  KeyRound,
  LayoutGrid,
  List,
  LockKeyhole,
  LogOut,
  Menu,
  Plus,
  Plug,
  Search as SearchIcon,
  Shield,
  Users,
  X,
} from "./icons";
import type {
  MfaConfirmation,
  Project,
  Session,
  BoardStatus,
  Workspace,
} from "@charweave/contracts";
import { hasProjectPermission } from "@charweave/contracts";
import { Administration, Members } from "./administration";
import { api, RequestError, sessionKey } from "./api";
import { McpConnections } from "./mcp-connections";
import { Inbox } from "./notifications";
import { Issues } from "./issues";
import { Automation, Sprints } from "./project-features";
import { SavedViews } from "./saved-views";
import { Teams } from "./teams";
import { Login } from "./login";
import { MfaEnrollmentForm, RecoveryCodes } from "./mfa";
import { rootRoute } from "./navigation";
import type { Search } from "./navigation";
import {
  AsyncForm,
  Avatar,
  Brand,
  Dialog,
  dismissDisclosure,
  Empty,
  ErrorNote,
  Field,
  field,
  PasswordField,
} from "./ui";

function WorkspaceShell({
  session,
  onLogout,
  onSession,
  onMfaComplete,
}: {
  session: Session;
  onLogout: () => Promise<void>;
  onSession: (value: Session) => void;
  onMfaComplete: (value: MfaConfirmation) => void;
}) {
  const [dialog, setDialog] = useState<
    | "workspace"
    | "project"
    | "workspaceMembers"
    | "workspaceTeams"
    | "projectMembers"
    | "sprints"
    | "automation"
    | "savedViews"
    | "password"
    | "mfa"
    | "inbox"
  >();
  const [creatingIssue, setCreatingIssue] = useState<BoardStatus>();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoutError, setLogoutError] = useState<unknown>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const mobileTrigger = useRef<HTMLButtonElement>(null);
  const mobileDismiss = useRef<HTMLButtonElement>(null);
  const restoreNavigationFocus = useRef(false);
  const search = rootRoute.useSearch();
  const navigate = rootRoute.useNavigate();
  const moveTo = (next: Search) => {
    setMobileOpen(false);
    setCreatingIssue(undefined);
    setDialog(undefined);
    void navigate({ search: next });
  };
  const client = useQueryClient();
  const userId = session.user.id;
  const unread = useQuery({
    queryKey: ["notifications", userId, "unread"],
    queryFn: () => api<boolean>("/notifications/unread"),
    refetchInterval: 30000,
  });
  const workspacesKey = ["workspaces", userId];
  const workspaces = useQuery({
    queryKey: workspacesKey,
    queryFn: () => api<Workspace[]>("/workspaces"),
  });
  const deepProject = useQuery({
    queryKey: ["project", userId, search.project],
    queryFn: () => api<Project>(`/projects/${search.project}`),
    enabled: Boolean(search.project),
  });
  const activeWorkspaceId = search.workspace ?? deepProject.data?.workspaceId;
  const workspace = activeWorkspaceId
    ? workspaces.data?.find((item) => item.id === activeWorkspaceId)
    : workspaces.data?.[0];
  const projectsKey = ["projects", userId, workspace?.id];
  const projects = useQuery({
    queryKey: projectsKey,
    queryFn: () => api<Project[]>(`/workspaces/${workspace?.id}/projects`),
    enabled:
      Boolean(workspace) &&
      !(search.project && !search.workspace && !deepProject.data),
  });
  const project = search.project
    ? !deepProject.isError &&
      !projects.isError &&
      deepProject.data?.workspaceId === workspace?.id
      ? deepProject.data
      : undefined
    : !projects.isError
      ? projects.data?.[0]
      : undefined;
  const update = (change: Partial<Search>) =>
    void navigate({
      search: (previous) => ({
        ...previous,
        workspace: workspace?.id,
        project: project?.id,
        ...change,
      }),
      replace: "q" in change,
    });
  const adminPage = search.section === "admin" && session.user.isAdmin;
  const close = () => setDialog(undefined);

  useEffect(() => {
    if (!mobileOpen) {
      if (restoreNavigationFocus.current) {
        restoreNavigationFocus.current = false;
        mobileTrigger.current?.focus();
      }
      return;
    }

    restoreNavigationFocus.current = true;
    mobileDismiss.current?.focus();
    const compact = window.matchMedia("(max-width: 720px)");
    const onViewportChange = () => {
      if (!compact.matches) setMobileOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) {
        event.preventDefault();
        setMobileOpen(false);
      }
    };
    compact.addEventListener("change", onViewportChange);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      compact.removeEventListener("change", onViewportChange);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileOpen]);

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k" &&
        searchInput.current &&
        !document.querySelector("dialog[open]")
      ) {
        event.preventDefault();
        searchInput.current.focus();
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  return (
    <div className="shell">
      {!mobileOpen && (
        <a className="skip-link" href="#main-content">
          Skip to main content
        </a>
      )}
      {mobileOpen && (
        <button
          className="sidebar-scrim"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
          tabIndex={-1}
        />
      )}
      <aside
        className={`sidebar ${mobileOpen ? "mobile-open" : ""}`}
        aria-label="Workspace navigation"
      >
        <div className="sidebar-top">
          <Link
            to="/"
            search={{}}
            onClick={() => setMobileOpen(false)}
            aria-label="CharWeave home"
          >
            <Brand />
          </Link>
          <button
            ref={mobileDismiss}
            className="icon-button mobile-close"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
          >
            <X size={20} />
          </button>
        </div>
        <div className="workspace-control">
          <span className="workspace-symbol">
            <Building2 size={19} aria-hidden="true" />
          </span>
          <label>
            <span>Workspace</span>
            <select
              aria-label="Workspace"
              value={workspace?.id ?? ""}
              onChange={(event) => moveTo({ workspace: event.target.value })}
            >
              {!workspace && (
                <option value="">
                  {workspaces.isPending ? "Loading…" : "Select workspace"}
                </option>
              )}
              {workspaces.data?.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <ChevronDown
            className="workspace-chevron"
            size={16}
            aria-hidden="true"
          />
        </div>
        <nav className="sidebar-nav" aria-label="Projects">
          <div className="sidebar-section">
            <span>Projects</span>
            {workspace?.role === "admin" && (
              <button
                className="icon-button"
                aria-label="New project"
                onClick={() => setDialog("project")}
              >
                <Plus size={17} />
              </button>
            )}
          </div>
          {projects.isFetching && !projects.data && (
            <p className="sidebar-message" role="status">
              Loading projects…
            </p>
          )}
          {!projects.isError &&
            projects.data?.map((item) => (
              <button
                type="button"
                key={item.id}
                aria-current={
                  project?.id === item.id && !adminPage ? "page" : undefined
                }
                className={`project-link ${project?.id === item.id && !adminPage ? "active" : ""}`}
                onClick={() =>
                  moveTo({ workspace: workspace?.id, project: item.id })
                }
              >
                <span className="nav-project-mark" aria-hidden="true">
                  {item.key.slice(0, 1)}
                </span>
                <span>{item.name}</span>
              </button>
            ))}
          {workspace && projects.data?.length === 0 && (
            <p className="sidebar-message">No projects yet</p>
          )}
        </nav>
        <div className="sidebar-footer">
          {session.user.isAdmin && (
            <button
              className={`utility-link ${adminPage ? "active" : ""}`}
              onClick={() =>
                moveTo({ workspace: workspace?.id, section: "admin" })
              }
            >
              <Shield size={17} />
              Administration
            </button>
          )}
          {workspace?.role === "admin" && (
            <button
              className="utility-link"
              onClick={() => setDialog("workspaceMembers")}
            >
              <Users size={17} />
              Workspace members
            </button>
          )}
          {workspace?.role === "admin" && (
            <button
              className="utility-link"
              onClick={() => setDialog("workspaceTeams")}
            >
              <TeamIcon size={17} aria-hidden="true" />
              Teams
            </button>
          )}
          {session.user.isAdmin && (
            <button
              className="utility-link"
              onClick={() => setDialog("workspace")}
            >
              <Plus size={17} />
              New workspace
            </button>
          )}
        </div>
      </aside>
      <main
        id="main-content"
        className="main-panel"
        tabIndex={-1}
        inert={mobileOpen}
      >
        <div className="topbar">
          <button
            ref={mobileTrigger}
            className="icon-button mobile-menu"
            onClick={() => setMobileOpen(true)}
            aria-expanded={mobileOpen}
            aria-label="Open navigation"
          >
            <Menu size={21} />
          </button>
          <div className="breadcrumb">
            <LayoutGrid size={17} aria-hidden="true" />
            <span>{workspace?.name ?? "CharWeave"}</span>
            {(adminPage || project) && (
              <>
                <ChevronRight size={15} aria-hidden="true" />
                <strong>{adminPage ? "Administration" : project?.name}</strong>
              </>
            )}
          </div>
          <div className="topbar-actions">
            {!adminPage && project && (
              <label className="search-control">
                <SearchIcon size={17} aria-hidden="true" />
                <span className="sr-only">Search issues</span>
                <input
                  ref={searchInput}
                  value={search.q ?? ""}
                  placeholder="Search issues…"
                  maxLength={120}
                  onChange={(event) =>
                    update({ q: event.target.value || undefined })
                  }
                />
              </label>
            )}
            <details className="profile" onKeyDown={dismissDisclosure}>
              <summary aria-label="Account menu">
                <Avatar name={session.user.displayName} />
                <ChevronDown size={15} aria-hidden="true" />
              </summary>
              <div className="profile-menu">
                <strong>{session.user.displayName}</strong>
                <small>@{session.user.username}</small>
                <button
                  type="button"
                  className="utility-link"
                  onClick={(event) => {
                    const menu = event.currentTarget.closest("details");
                    if (menu) {
                      menu.open = false;
                      menu.querySelector("summary")?.focus();
                    }
                    setDialog("inbox");
                  }}
                >
                  Notifications{unread.data ? " · Unread" : ""}
                </button>
                <button
                  className="utility-link"
                  onClick={(event) => {
                    const menu = event.currentTarget.closest("details");
                    if (menu) {
                      menu.open = false;
                      menu.querySelector("summary")?.focus();
                    }
                    setDialog("password");
                  }}
                >
                  <KeyRound size={16} />
                  Change password
                </button>
                <button
                  className="utility-link"
                  onClick={() => {
                    setLogoutError(null);
                    void onLogout().catch(setLogoutError);
                  }}
                >
                  <LogOut size={16} />
                  Sign out
                </button>
                <button
                  className="utility-link"
                  onClick={(event) => {
                    const menu = event.currentTarget.closest("details");
                    if (menu) {
                      menu.open = false;
                      menu.querySelector("summary")?.focus();
                    }
                    setDialog("mfa");
                  }}
                >
                  <AuthenticatorIcon size={16} />
                  {session.mfaEnabled
                    ? "Turn off two-factor authentication"
                    : "Set up two-factor authentication"}
                </button>
                <button
                  type="button"
                  className="utility-link"
                  onClick={(event) => {
                    const menu = event.currentTarget.closest("details");
                    if (menu) {
                      menu.open = false;
                      menu.querySelector("summary")?.focus();
                    }
                    update({ mcp: "access" });
                  }}
                >
                  <Plug size={16} aria-hidden="true" /> MCP connections
                </button>
                <ErrorNote error={logoutError} />
              </div>
            </details>
          </div>
        </div>

        {adminPage ? (
          <Administration session={session} />
        ) : project ? (
          <>
            <header className="project-header">
              <div className="project-mark">
                <Folder size={25} aria-hidden="true" />
              </div>
              <div className="project-heading">
                <div className="project-meta">
                  <bdi>{project.key}</bdi>
                  <span>
                    <LockKeyhole size={13} aria-hidden="true" />
                    Private project
                  </span>
                </div>
                <h1>{project.name}</h1>
                {project.description && <p>{project.description}</p>}
              </div>
              <div className="header-action">
                {project.role === "admin" && (
                  <button
                    className="button secondary"
                    onClick={() => setDialog("projectMembers")}
                  >
                    <AccessIcon size={17} />
                    Access
                  </button>
                )}
                {search.view !== "archive" &&
                  hasProjectPermission(project, "issues") && (
                    <button
                      className="button primary"
                      onClick={() => setCreatingIssue("todo")}
                    >
                      <Plus size={18} />
                      New issue
                    </button>
                  )}
              </div>
            </header>
            <nav className="view-tabs" aria-label="Project views">
              <button
                className={search.view ? "" : "selected"}
                aria-pressed={!search.view}
                onClick={() => update({ view: undefined })}
              >
                <Kanban size={17} />
                Board
              </button>
              <button
                className={search.view === "list" ? "selected" : ""}
                aria-pressed={search.view === "list"}
                onClick={() => update({ view: "list" })}
              >
                <List size={18} />
                List
              </button>
              <button
                className={search.view === "calendar" ? "selected" : ""}
                aria-pressed={search.view === "calendar"}
                onClick={() => update({ view: "calendar" })}
              >
                Calendar
              </button>
              <button
                className={search.view === "gantt" ? "selected" : ""}
                aria-pressed={search.view === "gantt"}
                onClick={() => update({ view: "gantt" })}
              >
                Gantt
              </button>
              <button
                className={search.view === "archive" ? "selected" : ""}
                aria-pressed={search.view === "archive"}
                onClick={() =>
                  update({
                    view: "archive",
                    sprint: undefined,
                    status: undefined,
                  })
                }
              >
                Archive
              </button>
              <button onClick={() => setDialog("sprints")}>Sprints</button>
              <button onClick={() => setDialog("savedViews")}>
                Saved views
              </button>
              {hasProjectPermission(project, "automation") && (
                <button onClick={() => setDialog("automation")}>
                  Automation
                </button>
              )}
            </nav>
            {dialog === "savedViews" && (
              <SavedViews
                key={`saved-views-${project.id}`}
                {...{ project, session, search, close }}
                open={(settings) =>
                  moveTo({
                    workspace: project.workspaceId,
                    project: project.id,
                    ...settings,
                  })
                }
              />
            )}
            {dialog === "sprints" && (
              <Sprints
                project={project}
                session={session}
                close={() => setDialog(undefined)}
                showIssues={(sprint) => {
                  update({
                    sprint,
                    view: search.view === "archive" ? "list" : search.view,
                    issue: undefined,
                    q: undefined,
                    status: undefined,
                    priority: undefined,
                    assignee: undefined,
                  });
                  setDialog(undefined);
                }}
              />
            )}
            {dialog === "automation" &&
              hasProjectPermission(project, "automation") && (
                <Automation
                  project={project}
                  session={session}
                  close={() => setDialog(undefined)}
                />
              )}
            <Issues
              key={project.id}
              {...{ project, session, search, update }}
              creating={creatingIssue}
              setCreating={setCreatingIssue}
            />
          </>
        ) : (
          <div className="landing">
            {workspaces.isError ||
            (search.project && deepProject.isError) ||
            projects.isError ? (
              <ErrorNote
                error={workspaces.error ?? deepProject.error ?? projects.error}
              />
            ) : workspaces.isPending ||
              Boolean(search.project && deepProject.isPending) ||
              (workspace && projects.isPending) ? (
              <p role="status" className="loading">
                Loading workspace…
              </p>
            ) : !workspace ? (
              <Empty icon={<Building2 size={27} />} title="No workspace access">
                <p>
                  {session.user.isAdmin
                    ? "Create a workspace to organize projects and invite your team."
                    : "Your administrator can grant access to a workspace."}
                </p>
                {session.user.isAdmin && (
                  <button
                    className="button primary"
                    onClick={() => setDialog("workspace")}
                  >
                    <Plus size={16} />
                    Create workspace
                  </button>
                )}
              </Empty>
            ) : (
              <Empty icon={<Folder size={27} />} title="No projects yet">
                <p>
                  {workspace.role === "admin"
                    ? "Create a private project to start tracking issues."
                    : "Projects will appear here once you’re granted access."}
                </p>
                {workspace.role === "admin" && (
                  <button
                    className="button primary"
                    onClick={() => setDialog("project")}
                  >
                    <Plus size={16} />
                    Create project
                  </button>
                )}
              </Empty>
            )}
          </div>
        )}
      </main>
      {dialog === "workspace" && (
        <Dialog title="New workspace" onClose={close}>
          <AsyncForm
            submitLabel="Create workspace"
            cancel={close}
            onSubmit={async (form) => {
              const created = await api<Workspace>("/workspaces", {
                method: "POST",
                csrf: session.csrfToken,
                body: { name: field(form, "name"), slug: field(form, "slug") },
              });
              await client.invalidateQueries({ queryKey: workspacesKey });
              moveTo({ workspace: created.id });
            }}
          >
            <Field label="Workspace name">
              <input
                name="name"
                placeholder="e.g. Engineering"
                required
                maxLength={180}
              />
            </Field>
            <Field
              label="Workspace slug"
              hint="Use letters, numbers and single hyphens."
            >
              <input
                name="slug"
                placeholder="engineering"
                required
                maxLength={48}
              />
            </Field>
          </AsyncForm>
        </Dialog>
      )}
      {dialog === "project" && workspace && (
        <Dialog title="New project" onClose={close}>
          <AsyncForm
            submitLabel="Create project"
            cancel={close}
            onSubmit={async (form) => {
              const created = await api<Project>(
                `/workspaces/${workspace.id}/projects`,
                {
                  method: "POST",
                  csrf: session.csrfToken,
                  body: {
                    name: field(form, "name"),
                    key: field(form, "key"),
                    description: field(form, "description"),
                  },
                },
              );
              await client.invalidateQueries({ queryKey: projectsKey });
              moveTo({ workspace: workspace.id, project: created.id });
            }}
          >
            <Field label="Project name">
              <input
                name="name"
                placeholder="e.g. Platform"
                required
                maxLength={180}
              />
            </Field>
            <Field
              label="Project key"
              hint="2–10 letters or digits, starting with a letter. Issue keys use this prefix."
            >
              <input
                name="key"
                placeholder="PLAT"
                required
                minLength={2}
                maxLength={10}
              />
            </Field>
            <Field label="Description">
              <textarea name="description" rows={3} maxLength={500} />
            </Field>
          </AsyncForm>
        </Dialog>
      )}
      {dialog === "inbox" && (
        <Inbox
          session={session}
          close={close}
          open={(item) =>
            moveTo({ project: item.projectId, issue: item.issueId })
          }
        />
      )}
      {dialog === "workspaceMembers" && workspace && (
        <Members location={workspace} session={session} close={close} />
      )}
      {dialog === "workspaceTeams" && workspace && (
        <Teams
          key={workspace.id}
          workspace={workspace}
          session={session}
          close={close}
        />
      )}
      {dialog === "projectMembers" && project && (
        <Members location={project} session={session} close={close} />
      )}
      {search.mcp === "access" && (
        <McpConnections
          session={session}
          initialProject={search.project ?? project?.id}
          close={() => update({ mcp: undefined })}
        />
      )}
      {dialog === "mfa" && session.mfaEnabled && (
        <Dialog title="Turn off two-factor authentication" onClose={close}>
          <AsyncForm
            submitLabel="Turn off"
            cancel={close}
            onSubmit={async (form) => {
              const updated = await api<Session>("/auth/mfa/disable", {
                method: "POST",
                csrf: session.csrfToken,
                body: {
                  password: field(form, "current-password"),
                  code: field(form, "code"),
                },
              });
              onSession(updated);
              close();
            }}
          >
            <p>
              Confirm your password and a code. This also signs you out on other
              devices and invalidates your recovery codes.
            </p>
            <PasswordField
              label="Current password"
              autoComplete="current-password"
            />
            <Field label="Authenticator or recovery code">
              <input
                name="code"
                required
                autoComplete="one-time-code"
                maxLength={24}
              />
            </Field>
          </AsyncForm>
        </Dialog>
      )}
      {dialog === "mfa" && !session.mfaEnabled && (
        <Dialog title="Set up two-factor authentication" onClose={close}>
          <MfaEnrollmentForm
            session={session}
            onComplete={(value) => {
              close();
              onMfaComplete(value);
            }}
            cancel={close}
          />
        </Dialog>
      )}
      {dialog === "password" && (
        <Dialog title="Change password" onClose={close}>
          <AsyncForm
            submitLabel="Change password"
            cancel={close}
            onSubmit={async (form) => {
              const updated = await api<Session>("/auth/password/change", {
                method: "POST",
                csrf: session.csrfToken,
                body: {
                  currentPassword: field(form, "current-password"),
                  newPassword: field(form, "new-password"),
                },
              });
              onSession(updated);
              close();
            }}
          >
            <PasswordField
              label="Current password"
              autoComplete="current-password"
            />
            <PasswordField
              label="New password"
              autoComplete="new-password"
              isNew
            />
          </AsyncForm>
        </Dialog>
      )}
    </div>
  );
}

export function App() {
  const mcpAccess = rootRoute.useSearch({
    select: (search) => search.mcp === "access",
  });
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>();
  const client = useQueryClient();
  const navigate = rootRoute.useNavigate();
  const session = useQuery({
    queryKey: sessionKey,
    refetchInterval: (query) => (query.state.data ? 15000 : false),
    queryFn: () =>
      api<Session>("/auth/me").catch((error: unknown) => {
        if (error instanceof RequestError && error.status === 401) return null;
        throw error;
      }),
  });
  const setup = useQuery({
    queryKey: ["setup"],
    queryFn: () => api<{ required: boolean }>("/auth/setup"),
    enabled: session.data === null,
    refetchInterval: (query) => (query.state.data?.required ? 5000 : false),
  });
  const signedIn = (value: Session) => {
    void client.cancelQueries({ queryKey: sessionKey });
    client.setQueryData(sessionKey, value);
  };
  const onMfaComplete = (result: MfaConfirmation) => {
    signedIn(result.session);
    setRecoveryCodes(result.recoveryCodes);
  };
  useEffect(() => {
    const revoked = () =>
      void client.invalidateQueries({ queryKey: sessionKey });
    window.addEventListener("charweave:session-revoked", revoked);
    return () =>
      window.removeEventListener("charweave:session-revoked", revoked);
  }, [client]);
  useEffect(() => {
    if (session.data === null) {
      setRecoveryCodes(undefined);
      client.removeQueries({
        predicate: (query) =>
          query.queryKey[0] !== sessionKey[0] && query.queryKey[0] !== "setup",
      });
    }
  }, [client, session.data]);
  async function logout() {
    try {
      await api("/auth/logout", {
        method: "POST",
        csrf: session.data?.csrfToken,
      });
    } catch (error) {
      if (!(error instanceof RequestError && error.status === 401)) throw error;
    }
    await client.cancelQueries();
    client.setQueryData(sessionKey, null);
    void navigate({ search: {}, replace: true });
  }
  if (session.isPending || (session.data === null && setup.isPending))
    return (
      <main className="bootstrap-screen">
        <Brand />
        <p role="status">Loading CharWeave…</p>
      </main>
    );
  if (session.isError || (session.data === null && setup.isError))
    return (
      <main className="bootstrap-screen">
        <Brand />
        <ErrorNote error={session.error ?? setup.error} />
        <button
          className="button secondary"
          onClick={() =>
            void (session.isError ? session.refetch() : setup.refetch())
          }
        >
          Try again
        </button>
      </main>
    );
  if (recoveryCodes && session.data)
    return (
      <main className="bootstrap-screen">
        <Brand />
        <RecoveryCodes
          codes={recoveryCodes}
          onClose={() => setRecoveryCodes(undefined)}
        />
      </main>
    );
  if (!session.data || session.data.user.mustChangePassword) {
    return (
      <Login
        key={session.data?.user.id ?? "signed-out"}
        session={session.data ?? undefined}
        onSession={signedIn}
        onLogout={() => void logout().catch(() => session.refetch())}
        setupRequired={session.data === null && setup.data?.required}
        mcpAccess={mcpAccess}
        onCheckSetup={() => void setup.refetch()}
        checkingSetup={setup.isFetching}
      />
    );
  }
  return (
    <WorkspaceShell
      key={session.data.user.id}
      session={session.data}
      onLogout={logout}
      onSession={signedIn}
      onMfaComplete={onMfaComplete}
    />
  );
}
