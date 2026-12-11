import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  Account,
  AccountAccess,
  AccountState,
  Session,
} from "@charweave/contracts";
import { ArchiveIcon, CheckIcon, ClockIcon, WarningIcon } from "./icons";
import { api, RequestError, sessionKey } from "./api";
import {
  AsyncForm,
  Dialog,
  ErrorNote,
  Field,
  field,
  PasswordField,
} from "./ui";

const labels = {
  provisioned: "Awaiting activation",
  active: "Active",
  suspended: "Deactivated",
  archived: "Archived",
};
export function AccountStateLabel({ state }: { state: AccountState }) {
  const Icon = {
    active: CheckIcon,
    provisioned: ClockIcon,
    suspended: WarningIcon,
    archived: ArchiveIcon,
  }[state];
  return (
    <span className={`account-state ${state}`}>
      <Icon aria-hidden="true" size={13} /> {labels[state]}
    </span>
  );
}

type Mode =
  | "edit"
  | "activate"
  | "suspend"
  | "reactivate"
  | "archive"
  | "reset-password"
  | "reset-mfa"
  | "revoke-sessions";
const actionLabels: Record<Mode, string> = {
  edit: "Edit account",
  activate: "Activate account",
  suspend: "Deactivate account",
  reactivate: "Reactivate account",
  archive: "Archive account",
  "reset-password": "Reset password",
  "reset-mfa": "Reset two-factor authentication",
  "revoke-sessions": "Revoke sessions",
};
const actionDescriptions: Record<Exclude<Mode, "edit">, string> = {
  activate:
    "Allow this account to sign in. Its temporary password will be valid for 24 hours.",
  suspend:
    "End all sessions and block sign-in. The account’s history and access assignments are retained.",
  reactivate:
    "Allow sign-in with current credentials. Any existing access assignments take effect again.",
  archive:
    "Permanently close this account and retain its history and username.",
  "reset-password":
    "End all sessions and replace the password with a temporary credential that expires after 24 hours.",
  "reset-mfa":
    "Remove this account’s authenticator and recovery codes, and end all sessions.",
  "revoke-sessions":
    "Sign this user out on every device. The user can sign in again with their current password.",
};

const isSensitive = (action: Mode) =>
  [
    "suspend",
    "archive",
    "reset-password",
    "reset-mfa",
    "revoke-sessions",
  ].includes(action);

function accountActions(account: Account): Mode[] {
  if (account.state === "archived") return [];
  if (account.isAdmin) return ["edit"];
  const factorActions: Mode[] = account.mfaEnabled ? ["reset-mfa"] : [];
  switch (account.state) {
    case "provisioned":
      return ["edit", "activate", "reset-password", "archive"];
    case "active":
      return [
        "edit",
        "suspend",
        "reset-password",
        "revoke-sessions",
        ...factorActions,
      ];
    case "suspended":
      return [
        "edit",
        "reactivate",
        "reset-password",
        ...factorActions,
        "archive",
      ];
  }
}

export function AccountDetails({
  id,
  session,
  close,
  refresh,
}: {
  id: string;
  session: Session;
  close: () => void;
  refresh: () => Promise<unknown>;
}) {
  const [operation, setOperation] = useState<{
    mode: Mode;
    revision: number;
  }>();
  const mode = operation?.mode;
  const [saved, setSaved] = useState("");
  const client = useQueryClient();
  const path = `/admin/users/${id}`;
  const accountKey = ["account", session.user.id, id];
  const account = useQuery({
    queryKey: accountKey,
    queryFn: () => api<Account>(path),
  });
  const access = useQuery({
    queryKey: ["account-access", session.user.id, id],
    queryFn: () => api<AccountAccess>(`${path}/access`),
  });
  const current = !account.isError ? account.data : undefined;
  const actions = current ? accountActions(current) : [];
  return (
    <Dialog
      title={mode ? actionLabels[mode] : "Manage account"}
      onClose={close}
      drawer
    >
      {account.isPending && <p role="status">Loading account…</p>}
      <ErrorNote error={account.error} />
      {current &&
        (mode ? (
          <AsyncForm
            key={mode}
            danger={isSensitive(mode)}
            submitLabel={mode === "edit" ? "Save changes" : actionLabels[mode]}
            cancel={() => setOperation(undefined)}
            onSubmit={async (form) => {
              const headers = { "If-Match": `"${operation?.revision}"` };
              try {
                const updated = await api<Account>(
                  mode === "edit" ? path : `${path}/${mode}`,
                  {
                    method: mode === "edit" ? "PATCH" : "POST",
                    headers,
                    csrf: session.csrfToken,
                    body:
                      mode === "edit"
                        ? {
                            username: field(form, "username"),
                            displayName: field(form, "displayName"),
                            email: field(form, "email"),
                          }
                        : {
                            reason: field(form, "reason"),
                            ...(mode === "reset-password"
                              ? { password: field(form, "new-password") }
                              : {}),
                          },
                  },
                );
                client.setQueryData(accountKey, updated);
                await Promise.all([refresh(), access.refetch()]);
                if (updated.id === session.user.id)
                  await client.invalidateQueries({ queryKey: sessionKey });
                setSaved(
                  mode === "edit"
                    ? "Account updated."
                    : "Account action completed.",
                );
                setOperation(undefined);
              } catch (error) {
                if (error instanceof RequestError && error.status === 412) {
                  await account.refetch();
                  setOperation(undefined);
                  setSaved(
                    "Account changed. Review its current details before trying again.",
                  );
                  return;
                }
                throw error;
              }
            }}
          >
            {mode === "edit" ? (
              <>
                <Field label="Display name">
                  <input
                    name="displayName"
                    required
                    maxLength={80}
                    defaultValue={current.displayName}
                  />
                </Field>
                <Field
                  label="Username"
                  hint="Changing the username signs the user out on all devices."
                >
                  <input
                    name="username"
                    required
                    minLength={3}
                    maxLength={32}
                    defaultValue={current.username}
                  />
                </Field>
                <Field label="Email">
                  <input
                    name="email"
                    type="email"
                    required
                    maxLength={254}
                    defaultValue={current.email}
                  />
                </Field>
              </>
            ) : (
              <>
                <p className="dialog-intro">{actionDescriptions[mode]}</p>
                {mode === "reset-password" && (
                  <PasswordField
                    label="Temporary password"
                    autoComplete="new-password"
                    isNew
                  />
                )}
                <Field label="Reason">
                  <textarea
                    name="reason"
                    minLength={3}
                    maxLength={500}
                    rows={3}
                    required
                  />
                </Field>
              </>
            )}
          </AsyncForm>
        ) : (
          <>
            <div className="detail-heading">
              <AccountStateLabel state={current.state} />
              <h3>{current.displayName}</h3>
              <p>
                @{current.username} · {current.email}
              </p>
            </div>
            {saved && (
              <p className="account-feedback" role="status">
                {saved}
              </p>
            )}
            {[false, true].map((sensitive) => {
              const group = actions.filter(
                (action) => isSensitive(action) === sensitive,
              );
              if (!group.length) return null;
              return (
                <section
                  className={sensitive ? "account-danger" : "account-next"}
                  key={String(sensitive)}
                >
                  <h3>{sensitive ? "Sensitive actions" : "Account actions"}</h3>
                  <div className="account-action-list">
                    {group.map((action) => (
                      <button
                        type="button"
                        key={action}
                        className={
                          sensitive
                            ? "button danger"
                            : action === "edit"
                              ? "button secondary"
                              : "button primary"
                        }
                        disabled={account.isFetching}
                        onClick={() => {
                          setSaved("");
                          setOperation({
                            mode: action,
                            revision: current.revision,
                          });
                        }}
                      >
                        {actionLabels[action]}
                      </button>
                    ))}
                  </div>
                </section>
              );
            })}
            <div className="members">
              <h3>Access assignments</h3>
              <p className="dialog-intro">
                {current.state !== "active"
                  ? "This account cannot sign in or use these grants."
                  : current.mustChangePassword
                    ? "The user must change their temporary password before they can use these grants."
                    : "Grants shown here are limited to workspaces and projects you can administer."}
              </p>
              <ErrorNote error={access.error} />
              {access.isPending && <p role="status">Loading access…</p>}
              {!access.isError && access.data && (
                <ul className="member-list">
                  {access.data.workspaceGrants.map((grant) => (
                    <li key={grant.id}>
                      <span>
                        {grant.name}
                        <small>Workspace</small>
                      </span>
                      <span className="role-label">{grant.role}</span>
                    </li>
                  ))}
                  {access.data.projectGrants.map((grant) => (
                    <li key={grant.id}>
                      <span>
                        {grant.name}
                        <small>Project · {grant.key}</small>
                      </span>
                      <span className="role-label">
                        {grant.customRoleName ?? grant.role}
                      </span>
                    </li>
                  ))}
                  {!access.data.workspaceGrants.length &&
                    !access.data.projectGrants.length && (
                      <li>No visible grants</li>
                    )}
                </ul>
              )}
            </div>
          </>
        ))}
    </Dialog>
  );
}
