export class RequestError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function request(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    csrf?: string;
    headers?: Record<string, string>;
  } = {},
) {
  const headers = new Headers(options.headers);
  if (options.body !== undefined)
    headers.set("Content-Type", "application/json");
  if (options.csrf) headers.set("X-CSRF-Token", options.csrf);
  let response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method: options.method,
      headers,
      credentials: "same-origin",
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new Error(
      "CharWeave is unreachable. Check your connection and try again.",
    );
  }
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    if (path !== "/auth/me" && result?.error?.code === "UNAUTHENTICATED") {
      window.dispatchEvent(new Event("charweave:session-revoked"));
    }
    throw new RequestError(
      response.status,
      result?.error?.code ?? "UNKNOWN",
      result?.error?.message ?? "The request could not be completed.",
    );
  }
  return response;
}

export async function api<T>(
  path: string,
  options?: Parameters<typeof request>[1],
): Promise<T> {
  const response = await request(path, options);
  return (await response.json()).data as T;
}

export async function download(path: string, filename: string) {
  const file = await (await request(path)).blob();
  const objectUrl = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong.";
export const sessionKey = ["session"] as const;
