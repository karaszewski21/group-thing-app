import { browserPublicHost } from "../routing/publicHostStore";
import { parsePublicHost } from "../routing/subdomains";

/** With Organization subdomains on, shared cookies are sent to the apex and
 * every subdomain (`Domain=<base hostname>`); `null` keeps them host-only. */
export function sharedCookieDomain(): string | null {
  const { config } = browserPublicHost();
  return config.enabled ? config.cookieDomain : null;
}

/** A non-HttpOnly `Path=/; SameSite=Lax` cookie, `Secure` on https; a `null`
 * Max-Age makes it a session cookie. */
export function writeDocumentCookie(
  name: string,
  value: string,
  maxAgeSeconds: number | null,
  domain: string | null = null,
): void {
  const scope = domain ? `; Domain=${domain}` : "";
  const maxAge = maxAgeSeconds === null ? "" : `; Max-Age=${maxAgeSeconds}`;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/${scope}; SameSite=Lax${maxAge}${secure}`;
}

/** Expires the host-only copy and the domain copy. With subdomains switched
 * off, a domain cookie from when they were on would otherwise outlive the
 * expiry on this host, so the parsed apex is used then. */
export function expireDocumentCookie(name: string): void {
  writeDocumentCookie(name, "", 0);
  const domain = sharedCookieDomain() ?? parsePublicHost(window.location.origin).cookieDomain;
  if (domain) writeDocumentCookie(name, "", 0, domain);
}
