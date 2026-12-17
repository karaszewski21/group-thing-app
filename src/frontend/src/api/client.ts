import { authPath } from "../auth/authPaths";
import { clearSession, readStoredToken } from "../auth/session";
import { visitHeaders } from "../features/analytics/visit";
import { clearRecentlyViewed } from "../features/home/recentlyViewedStore";
import { browserPublicHost } from "../routing/publicHostStore";

export class ApiError extends Error {
  status: number;
  statusText: string;
  body: unknown;

  constructor(status: number, statusText: string, body: unknown) {
    super(`${status} ${statusText}`);
    this.name = "ApiError";
    this.status = status;
    this.statusText = statusText;
    this.body = body;
  }
}

export interface RequestOpts {
  headers?: Record<string, string>;
}

/** Success statuses that never carry a body. */
const NO_BODY_STATUSES = new Set([204, 205]);

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const url = `/api${path}`;
  const token = readStoredToken();
  // FormData bodies set their own multipart Content-Type (with the boundary).
  const headers: Record<string, string> = {
    ...(options?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
    ...visitHeaders(),
    ...(options?.headers as Record<string, string>),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (!response.ok) {
    // Only a rejected token ends the session; an anonymous 401 (a request
    // that raced the boot reconciliation of a stale cookie) is just an error.
    if (response.status === 401 && token) {
      if (typeof window !== "undefined") {
        clearSession();
        clearRecentlyViewed();
        const { config, currentLabel } = browserPublicHost();
        if (config.enabled && currentLabel !== null) {
          // Logging in happens on the apex; it sends the user back here.
          window.location.href = config.origin + authPath("login", window.location.href);
        } else if (window.location.pathname !== "/login") {
          const returnTo = window.location.pathname + window.location.search;
          window.location.href = `/login?returnTo=${encodeURIComponent(returnTo)}`;
        }
      }
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      body = await response.text();
    }
    throw new ApiError(response.status, response.statusText, body);
  }

  if (NO_BODY_STATUSES.has(response.status)) {
    return undefined as T;
  }
  const text = await response.text();
  return (text === "" ? undefined : JSON.parse(text)) as T;
}

function mergeHeaders(opts?: RequestOpts): RequestInit | undefined {
  if (!opts?.headers) return undefined;
  // Bearer token wins on collision: strip any caller-supplied Authorization.
  const filtered: Record<string, string> = {};
  for (const [key, value] of Object.entries(opts.headers)) {
    if (key.toLowerCase() === "authorization") continue;
    filtered[key] = value;
  }
  return { headers: filtered };
}

export const api = {
  get<T>(path: string, _body?: undefined, opts?: RequestOpts): Promise<T> {
    return request<T>(path, mergeHeaders(opts));
  },

  post<T>(path: string, body: unknown, opts?: RequestOpts): Promise<T> {
    return request<T>(path, {
      method: "POST",
      body: JSON.stringify(body),
      ...mergeHeaders(opts),
    });
  },

  put<T>(path: string, body: unknown, opts?: RequestOpts): Promise<T> {
    return request<T>(path, {
      method: "PUT",
      body: JSON.stringify(body),
      ...mergeHeaders(opts),
    });
  },

  patch<T>(path: string, body: unknown, opts?: RequestOpts): Promise<T> {
    return request<T>(path, {
      method: "PATCH",
      body: JSON.stringify(body),
      ...mergeHeaders(opts),
    });
  },

  /** Multipart POST (file uploads). */
  upload<T>(path: string, body: FormData, opts?: RequestOpts): Promise<T> {
    return request<T>(path, { method: "POST", body, ...mergeHeaders(opts) });
  },

  delete<T>(path: string, _body?: undefined, opts?: RequestOpts): Promise<T> {
    return request<T>(path, { method: "DELETE", ...mergeHeaders(opts) });
  },
};
