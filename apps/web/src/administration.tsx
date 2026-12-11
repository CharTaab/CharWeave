import { useEffect, useState } from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Plus, Shield, UserRoundMinus, Users } from "./icons";
import type {
  Account,
  CustomRole,
  AuditEvent,
  Member,
  Project,
  Session,
  Workspace,
} from "@charweave/contracts";
import { api } from "./api";
import { AccountDetails, AccountStateLabel } from "./account-details";
import { ProjectRoles } from "./project-features";
import {
  AsyncForm,
  Avatar,
  DataCell,
  DataTable,
  Dialog,
  ErrorNote,
  Field,
  field,
  PasswordField,
} from "./ui";

export function Members({
  location,
  session,
  close,
}: {
  location: Workspace | Project;
  session: Session;
  close: () => void;
}) {
  const forProject = "workspaceId" in location;
  const path = `/${forProject ? "projects" : "workspaces"}/${location.id}/members`;
  const queryKey = [path, session.user.id];
  const client = useQueryClient();
  const query = useQuery({ queryKey, queryFn: () => api<Member[]>(path) });
  const rolePath = `/projects/${location.id}/roles`;
  const roles = useQuery({
    queryKey: [rolePath, session.user.id],
    queryFn: () => api<CustomRole[]>(rolePath),
    enabled: forProject,
  });
  const customOptions = roles.data?.map((role) => (
    <option value={role.id} key={role.id}>
      {role.name}
    </option>
  ));
  const saveRole = useMutation({
    mutationFn: ({ username, role }: { username: string; role: string }) =>
      api<Member>(path, {
        method: "POST",
        csrf: session.csrfToken,
        body: { username, role },
      }),
    onSuccess: () => client.invalidateQueries({ queryKey }),
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      api<null>(`${path}/${id}`, { method: "DELETE", csrf: session.csrfToken }),
    onSuccess: () => client.invalidateQueries({ queryKey }),
  });

  return (
    <Dialog
      title={forProject ? "Project access" : "Workspace members"}
      onClose={close}
    >
      <p className="dialog-intro">
        {forProject
          ? "Grant project access to existing workspace members."
          : "Add an existing account to this workspace."}
      </p>
      <AsyncForm
        submitLabel={forProject ? "Save access" : "Add member"}
        onSubmit={async (form) => {
          await api<Member>(path, {
            method: "POST",
            csrf: session.csrfToken,
            body: {
              username: field(form, "username"),
              ...(forProject ? { role: field(form, "role") } : {}),
            },
          });
          await client.invalidateQueries({ queryKey });
        }}
      >
        <Field label="Username">
          <input name="username" required minLength={3} maxLength={32} />
        </Field>
        {forProject && (
          <Field label="Project role">
            <select name="role" defaultValue="contributor">
              <option value="admin">Administrator</option>
              <option value="contributor">Contributor</option>
              <option value="viewer">Viewer</option>
              {customOptions}
            </select>
          </Field>
        )}
      </AsyncForm>
      {forProject && (
        <dl className="role-guide">
          <div>
            <dt>Viewer</dt>
            <dd>Read project issues.</dd>
          </div>
          <div>
            <dt>Contributor</dt>
            <dd>Create, edit, and move issues.</dd>
          </div>
          <div>
            <dt>Administrator</dt>
            <dd>Manage access and board columns.</dd>
          </div>
        </dl>
      )}
      <div className="members">
        <h3>
          <Users size={17} aria-hidden="true" /> Members
        </h3>
        <ErrorNote error={query.error ?? remove.error ?? saveRole.error} />
        {query.isPending && <p role="status">Loading members…</p>}
        <ul className="member-list">
          {!query.isError &&
            query.data?.map((member) => (
              <li key={member.id}>
                <Avatar name={member.displayName} />
                <span>
                  <strong>{member.displayName}</strong>
                  <small>@{member.username}</small>
                </span>
                {forProject && member.id !== session.user.id ? (
                  <select
                    className="member-role"
                    aria-label={`Role for ${member.displayName}`}
                    value={member.role}
                    disabled={saveRole.isPending}
                    onChange={(event) =>
                      saveRole.mutate({
                        username: member.username,
                        role: event.target.value,
                      })
                    }
                  >
                    <option value="viewer">Viewer</option>
                    <option value="contributor">Contributor</option>
                    <option value="admin">Administrator</option>
                    {customOptions}
                  </select>
                ) : (
                  <span className="role-label">
                    {member.role === "admin"
                      ? "Administrator"
                      : (roles.data?.find((role) => role.id === member.role)
                          ?.name ?? member.role)}
                  </span>
                )}
                {member.id !== session.user.id && (
                  <button
                    className="icon-button"
                    disabled={remove.isPending}
                    aria-label={`Remove ${member.displayName}`}
                    onClick={() => {
                      const consequence = forProject
                        ? "They will lose access to this project."
                        : "They will lose access to this workspace and its projects.";
                      if (
                        window.confirm(
                          `Remove ${member.displayName} from ${location.name}? ${consequence}`,
                        )
                      )
                        remove.mutate(member.id);
                    }}
                  >
                    <UserRoundMinus size={17} />
                  </button>
                )}
              </li>
            ))}
        </ul>
      </div>
      {forProject && <ProjectRoles path={rolePath} session={session} />}
    </Dialog>
  );
}

const auditNames: Record<string, string> = {
  "project.role_save": "Custom project role saved",
  "project.role_remove": "Custom project role removed",
  "board.column_create": "Board column added",
  "board.column_rename": "Board column renamed",
  "mcp.connection_create": "MCP connection created",
  "mcp.connection_revoke": "MCP connection revoked",
  "mcp.create_issue": "Issue created via MCP",
  "mcp.edit_issue": "Issue edited via MCP",
  "mcp.move_issue": "Issue moved via MCP",
  "mcp.add_board_column": "Board column added via MCP",
  "mcp.rename_board_column": "Board column renamed via MCP",
  "admin.enroll": "Installation administrator enrolled",
  "account.create": "Account created",
  "account.edit": "Account edited",
  "account.activate": "Account activated",
  "account.suspend": "Account deactivated",
  "account.reactivate": "Account reactivated",
  "account.archive": "Account archived",
  "account.reset_password": "Temporary password assigned",
  "account.mfa_disable": "Two-factor authentication turned off",
  "account.mfa_enroll": "Two-factor authentication enabled",
  "account.reset_mfa": "Two-factor authentication reset",
  "account.revoke_sessions": "Account sessions revoked",
  "admin.recover": "Installation administrator recovered",
  "account.password_change": "Password changed",
  "workspace.create": "Workspace created",
  "workspace.member_add": "Workspace member added",
  "workspace.member_remove": "Workspace member removed",
  "team.create": "Team created",
  "team.rename": "Team renamed",
  "team.member_set": "Team membership updated",
  "team.member_remove": "Team member removed",
  "project.create": "Project created",
  "project.member_set": "Project access updated",
  "project.member_remove": "Project access removed",
};

export function Administration({ session }: { session: Session }) {
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setAppliedSearch(search), 250);
    return () => window.clearTimeout(timer);
  }, [search]);
  const [tab, setTab] = useState<"accounts" | "audit">("accounts");
  const client = useQueryClient();
  const accountsKey = ["accounts", session.user.id];
  const auditKey = ["audit", session.user.id];
  const users = useQuery({
    queryKey: [...accountsKey, appliedSearch],
    placeholderData: keepPreviousData,
    queryFn: () =>
      api<Account[]>(
        `/admin/users?${new URLSearchParams({ q: appliedSearch })}`,
      ),
    enabled: tab === "accounts",
  });
  const audit = useQuery({
    queryKey: auditKey,
    queryFn: () => api<AuditEvent[]>("/admin/audit"),
    enabled: tab === "audit",
  });

  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: accountsKey }),
      client.invalidateQueries({ queryKey: auditKey }),
    ]);

  return (
    <>
      <header className="project-header">
        <div className="project-mark">
          <Shield size={23} aria-hidden="true" />
        </div>
        <div className="project-heading">
          <h1>Administration</h1>
          <p>Manage local accounts and review installation activity.</p>
        </div>
        {tab === "accounts" && (
          <button
            className="button primary header-action"
            onClick={() => setCreating(true)}
          >
            <Plus size={17} />
            New account
          </button>
        )}
      </header>
      <nav className="view-tabs" aria-label="Administration views">
        <button
          className={tab === "accounts" ? "selected" : ""}
          aria-pressed={tab === "accounts"}
          onClick={() => setTab("accounts")}
        >
          Accounts
        </button>
        <button
          className={tab === "audit" ? "selected" : ""}
          aria-pressed={tab === "audit"}
          onClick={() => setTab("audit")}
        >
          Audit log
        </button>
      </nav>
      <div className="content-area">
        {tab === "accounts" ? (
          <>
            <div className="account-search">
              <Field label="Find an account">
                <input
                  type="search"
                  value={search}
                  maxLength={254}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Name, username or email"
                />
              </Field>
            </div>
            <ErrorNote error={users.error} />
            {users.isPending && <p role="status">Loading accounts…</p>}
            {users.data?.length === 0 && (
              <p role="status">No matching accounts.</p>
            )}
            {!users.isError && !!users.data?.length && (
              <DataTable
                label="Accounts"
                columns={["Name", "Username", "Role", "Status", "Password"]}
              >
                {users.data.map((user) => (
                  <tr role="row" key={user.id}>
                    <DataCell>
                      <button
                        className="table-issue account-name"
                        aria-label={`Manage ${user.displayName}`}
                        onClick={() => setSelected(user.id)}
                      >
                        <Avatar name={user.displayName} />
                        {user.displayName}
                      </button>
                    </DataCell>
                    <DataCell label="Username">{user.username}</DataCell>
                    <DataCell label="Role">
                      {user.isAdmin ? "Installation admin" : "Member"}
                    </DataCell>
                    <DataCell label="Status">
                      <AccountStateLabel state={user.state} />
                    </DataCell>
                    <DataCell label="Password">
                      {user.mustChangePassword ? "Temporary" : "Set"}
                    </DataCell>
                  </tr>
                ))}
              </DataTable>
            )}
          </>
        ) : (
          <>
            <ErrorNote error={audit.error} />
            {audit.isPending && <p role="status">Loading audit log…</p>}
            {!audit.isError && audit.data && (
              <DataTable
                label="Audit log"
                columns={["Event", "Actor", "Source", "Time", "Reason"]}
              >
                {audit.data.map((event) => (
                  <tr role="row" key={event.id}>
                    <DataCell>
                      {auditNames[event.action] ?? event.action}
                    </DataCell>
                    <DataCell label="Actor">
                      {event.actor ?? "Host operator"}
                    </DataCell>
                    <DataCell label="Source">
                      {event.source === "cli"
                        ? "Command line"
                        : event.action.startsWith("mcp.") &&
                            !event.action.startsWith("mcp.connection_")
                          ? "MCP"
                          : "Web app"}
                    </DataCell>
                    <DataCell label="Time">
                      {new Intl.DateTimeFormat(undefined, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(new Date(event.createdAt))}
                    </DataCell>
                    <DataCell label="Reason">{event.reason ?? "—"}</DataCell>
                  </tr>
                ))}
              </DataTable>
            )}
          </>
        )}
      </div>
      {selected && (
        <AccountDetails
          id={selected}
          session={session}
          close={() => setSelected(undefined)}
          refresh={refresh}
        />
      )}
      {creating && (
        <Dialog title="New account" onClose={() => setCreating(false)}>
          <p className="dialog-intro">
            Temporary passwords expire after 24 hours and must be changed at the
            first sign-in.
          </p>
          <AsyncForm
            submitLabel="Create account"
            cancel={() => setCreating(false)}
            onSubmit={async (form) => {
              await api<Account>("/admin/users", {
                method: "POST",
                csrf: session.csrfToken,
                body: {
                  username: field(form, "username"),
                  displayName: field(form, "displayName"),
                  email: field(form, "email"),
                  password: field(form, "new-password"),
                  activate: form.get("activate") === "on",
                },
              });
              await refresh();
              setCreating(false);
            }}
          >
            <Field label="Display name">
              <input name="displayName" required maxLength={80} />
            </Field>
            <Field label="Username">
              <input name="username" required minLength={3} maxLength={32} />
            </Field>
            <Field label="Email">
              <input type="email" name="email" required maxLength={254} />
            </Field>
            <PasswordField
              label="Temporary password"
              autoComplete="new-password"
              isNew
            />
            <label className="account-checkbox">
              <input type="checkbox" name="activate" />
              Allow sign-in immediately
            </label>
          </AsyncForm>
        </Dialog>
      )}
    </>
  );
}
