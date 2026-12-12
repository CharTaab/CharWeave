import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import type {
  AriaAttributes,
  FormEvent,
  KeyboardEvent,
  ReactNode,
} from "react";
import { CopyIcon, CircleAlert, Eye, EyeOff, X } from "./icons";
import { errorMessage } from "./api";
import { Wordmark } from "./brand";

export function Brand() {
  return (
    <div className="brand">
      <img
        className="brand-mark"
        src="/brand/symbol.svg"
        alt=""
        width={28}
        height={28}
      />
      <Wordmark />
    </div>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p role="alert" className="error-note">
      <CircleAlert aria-hidden="true" size={16} />
      {errorMessage(error)}
    </p>
  );
}

export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  const id = useId();
  return (
    <label className="field">
      <span id={id}>{label}</span>
      {isValidElement<AriaAttributes>(children)
        ? cloneElement(children, {
            "aria-labelledby": id,
            "aria-describedby": hint ? `${id}-hint` : undefined,
          })
        : children}
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </label>
  );
}

export function PasswordField({
  label,
  autoComplete,
  isNew = false,
}: {
  label: string;
  autoComplete: "current-password" | "new-password";
  isNew?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="password-field">
      <Field
        label={label}
        hint={isNew ? "Use at least 12 characters." : undefined}
      >
        <input
          name={autoComplete}
          type={show ? "text" : "password"}
          minLength={isNew ? 12 : undefined}
          maxLength={256}
          autoComplete={autoComplete}
          required
        />
      </Field>
      <button
        type="button"
        className="icon-button password-toggle"
        aria-label={
          show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`
        }
        onClick={() => setShow(!show)}
      >
        {show ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
  );
}

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => setStatus("idle"), [value]);
  return (
    <div className="copy-control">
      <button
        type="button"
        className="button secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setStatus("copied");
          } catch {
            setStatus("failed");
          }
        }}
      >
        <CopyIcon aria-hidden="true" /> {label}
      </button>
      <span role="status">
        {status === "copied"
          ? "Copied"
          : status === "failed"
            ? "Select the text to copy it manually."
            : ""}
      </span>
    </div>
  );
}

export function dismissDisclosure(event: KeyboardEvent<HTMLDetailsElement>) {
  const disclosure = event.currentTarget;
  if (event.key !== "Escape" || !disclosure.open) return;
  event.preventDefault();
  event.stopPropagation();
  disclosure.open = false;
  disclosure.querySelector("summary")?.focus();
}

export function Dialog({
  title,
  children,
  onClose,
  drawer = false,
  lockClose = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  drawer?: boolean;
  lockClose?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-initial-focus]")?.focus();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={drawer ? "dialog drawer" : "dialog"}
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault();
        if (!lockClose) onClose();
      }}
    >
      <header className="dialog-header">
        <h2 id={heading}>{title}</h2>
        {!lockClose && (
          <button
            type="button"
            className="icon-button"
            aria-label="Close dialog"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        )}
      </header>
      <div className="dialog-body">{children}</div>
    </dialog>
  );
}

export function AsyncForm({
  children,
  onSubmit,
  cancel,
  submitLabel,
  className,
  danger = false,
}: {
  children: ReactNode;
  onSubmit: (data: FormData) => Promise<void>;
  cancel?: () => void;
  submitLabel: string;
  className?: string;
  danger?: boolean;
}) {
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await onSubmit(new FormData(event.currentTarget));
    } catch (reason) {
      setError(reason);
    } finally {
      setPending(false);
    }
  }
  return (
    <form onSubmit={submit} className={`form-stack ${className ?? ""}`}>
      {children}
      <ErrorNote error={error} />
      <div className="form-actions">
        {cancel && (
          <button type="button" className="button secondary" onClick={cancel}>
            Cancel
          </button>
        )}
        <button
          type="submit"
          className={danger ? "button danger solid" : "button primary"}
          disabled={pending}
        >
          {pending ? "Working…" : submitLabel}
        </button>
      </div>
    </form>
  );
}

export const field = (form: FormData, name: string) =>
  String(form.get(name) ?? "");
export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join("")
    .toUpperCase();

export function Avatar({ name }: { name: string }) {
  return (
    <span className="avatar" aria-hidden="true">
      {initials(name)}
    </span>
  );
}

export function Empty({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
}) {
  return (
    <section className="empty-state">
      <span className="empty-icon">{icon}</span>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function DataTable({
  label,
  columns,
  children,
}: {
  label: string;
  columns: string[];
  children: ReactNode;
}) {
  return (
    <div className="table-wrap" role="region" aria-label={label} tabIndex={0}>
      <table className="issue-table" role="table" aria-label={label}>
        <thead role="rowgroup">
          <tr role="row">
            {columns.map((column) => (
              <th key={column} scope="col" role="columnheader">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">{children}</tbody>
      </table>
    </div>
  );
}

export function DataCell({
  label,
  children,
}: {
  label?: string;
  children: ReactNode;
}) {
  return (
    <td role="cell">
      {label && (
        <span className="mobile-cell-label" aria-hidden="true">
          {label}
        </span>
      )}
      {children}
    </td>
  );
}
