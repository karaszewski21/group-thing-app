import { hasSubdomain, type PublicHostConfig } from "../routing/subdomains";

export function isValidImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return url.startsWith("http://") || url.startsWith("https://");
}

// URL parsers strip tab/CR/LF, so "/\t/evil.com" would resolve as the
// protocol-relative "//evil.com"; whitespace and control chars are rejected.
function hasControlOrSpace(value: string): boolean {
  for (const ch of value) {
    const code = ch.charCodeAt(0);
    if (code <= 0x20 || code === 0x7f || /\s/.test(ch)) return true;
  }
  return false;
}

export function isSafeReturnPath(value: string | null | undefined): value is string {
  if (!value) return false;
  return (
    value.startsWith("/") &&
    !value.startsWith("//") &&
    !value.includes("\\") &&
    !hasControlOrSpace(value)
  );
}

/** A login `returnTo`: a safe relative path, or (feature on) an absolute URL
 * on the apex or an Organization subdomain with the configured scheme and
 * port, without userinfo. Anything else could be an open redirect. */
export function isSafeReturnTarget(
  value: string | null | undefined,
  config: PublicHostConfig,
): value is string {
  if (!value) return false;
  if (value.startsWith("/")) return isSafeReturnPath(value);
  if (!config.enabled || hasControlOrSpace(value) || value.includes("\\")) return false;
  const prefix = `${config.scheme}://`;
  if (value.slice(0, prefix.length).toLowerCase() !== prefix) return false;
  const authority = value.slice(prefix.length).split(/[/?#]/, 1)[0];
  if (authority.includes("@")) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.port !== config.port) return false;
  const hostname = url.hostname.toLowerCase();
  if (hostname === config.hostname) return true;
  const suffix = `.${config.hostname}`;
  return hostname.endsWith(suffix) && hasSubdomain(hostname.slice(0, -suffix.length));
}
