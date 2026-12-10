import { browserPublicHost } from "../routing/publicHostStore";
import { parsePublicHost } from "../routing/subdomains";

/** The login JWT lives in two places kept in lockstep: localStorage (read by
 * `api/client.ts` and the plugin host's `getToken`) and the non-HttpOnly
 * `auth_token` cookie (read by the backend on GET/HEAD and by the server
 * render). Every write goes through `setSession`/`clearSession`. With
 * Organization subdomains on, the cookie is shared by the apex and every
 * subdomain, and it decides the session. */
const TOKEN_KEY = "auth_token";

interface JwtClaims {
  sub?: string;
  permissions?: string[];
  exp?: number;
}

export function decodeJwtPayload(token: string): JwtClaims {
  try {
    const base64Url = token.split(".")[1];
    if (!base64Url) return {};
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(base64));
  } catch {
    return {};
  }
}

/** A token without an `exp` claim counts as expired. */
export function isTokenExpired(token: string): boolean {
  const { exp } = decodeJwtPayload(token);
  if (!exp) return true;
  return exp * 1000 < Date.now();
}

/** True only when the token carries an `exp` that has passed. */
export function hasTokenExpired(token: string): boolean {
  const { exp } = decodeJwtPayload(token);
  return exp !== undefined && exp * 1000 < Date.now();
}

/** The raw localStorage token; `null` while server rendering. */
export function readStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

/** What the server render may know about the session: the claims of an
 * unexpired cookie token, never the token itself (it would be embedded in the
 * page's HTML/RSC payload). Garbage or expired cookies give `null`. */
export interface InitialSession {
  username: string | null;
  permissions: string[];
}

export function sessionFromToken(token: string | null | undefined): InitialSession | null {
  if (!token || isTokenExpired(token)) return null;
  const { sub, permissions } = decodeJwtPayload(token);
  return { username: sub ?? null, permissions: permissions ?? [] };
}

export function readCookieToken(): string | null {
  const prefix = `${TOKEN_KEY}=`;
  const entry = document.cookie.split("; ").find((part) => part.startsWith(prefix));
  return entry ? decodeURIComponent(entry.slice(prefix.length)) : null;
}

/** Every `auth_token` entry: a legacy host-only cookie and the domain cookie
 * can both be sent to a host. */
function readCookieTokens(): string[] {
  const prefix = `${TOKEN_KEY}=`;
  return document.cookie
    .split("; ")
    .filter((part) => part.startsWith(prefix))
    .map((entry) => decodeURIComponent(entry.slice(prefix.length)));
}

/** With Organization subdomains on, the cookie is shared by the apex and
 * every subdomain (`Domain=<base hostname>`); `null` keeps it host-only. */
function sharedCookieDomain(): string | null {
  const { config } = browserPublicHost();
  return config.enabled ? config.cookieDomain : null;
}

function writeCookie(value: string, maxAgeSeconds: number | null, domain: string | null = null): void {
  const scope = domain ? `; Domain=${domain}` : "";
  const maxAge = maxAgeSeconds === null ? "" : `; Max-Age=${maxAgeSeconds}`;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${TOKEN_KEY}=${encodeURIComponent(value)}; Path=/${scope}; SameSite=Lax${maxAge}${secure}`;
}

function expireHostOnlyCookie(): void {
  writeCookie("", 0);
}

export function setSession(jwt: string): void {
  const domain = sharedCookieDomain();
  // A host-only copy would shadow the shared cookie on this host.
  if (domain) expireHostOnlyCookie();
  localStorage.setItem(TOKEN_KEY, jwt);
  const { exp } = decodeJwtPayload(jwt);
  const maxAge = exp === undefined ? null : Math.max(0, exp - Math.floor(Date.now() / 1000));
  writeCookie(jwt, maxAge, domain);
}

export function clearSession(): void {
  localStorage.removeItem(TOKEN_KEY);
  expireHostOnlyCookie();
  // With subdomains switched off, a domain cookie from when they were on
  // would otherwise outlive the logout on this host.
  const domain = sharedCookieDomain() ?? parsePublicHost(window.location.origin).cookieDomain;
  if (domain) writeCookie("", 0, domain);
}

/** Boot reconciliation, returning the surviving token. With subdomains on,
 * the shared cookie is the source of truth (a login or logout on another
 * host changes it): a valid cookie is adopted, none clears the session. With
 * them off, a valid localStorage token wins, otherwise a valid cookie token
 * is copied to localStorage, otherwise both are cleared. The cookie is always
 * rewritten to match. */
export function reconcileSession(): string | null {
  const winner = sharedCookieDomain() ? sharedCookieWinner() : localWinner();
  if (winner) {
    setSession(winner);
  } else {
    clearSession();
  }
  return winner;
}

function localWinner(): string | null {
  const stored = readStoredToken();
  const cookie = readCookieToken();
  return stored && !isTokenExpired(stored) ? stored : cookie && !isTokenExpired(cookie) ? cookie : null;
}

function sharedCookieWinner(): string | null {
  let tokens = readCookieTokens();
  if (tokens.length > 1) {
    // Two entries: a legacy host-only cookie beside the shared one. Expire
    // it; the one left is the shared cookie.
    expireHostOnlyCookie();
    tokens = readCookieTokens();
  }
  const cookie = tokens[0];
  return cookie && !isTokenExpired(cookie) ? cookie : null;
}
