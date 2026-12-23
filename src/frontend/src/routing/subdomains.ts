import { RESERVED_SLUGS } from "./reservedSlugs";

/** Every Organization slug with a subdomain is served at `<slug>.<base host>`.
 * The rule mirrors `app/organizations/slugs.py` (`has_subdomain`,
 * `public_host`, `slugify`); `test/subdomains.test.ts` checks both against
 * `src/backend/tests/data/subdomain_cases.json`. */

/** The backend `RESERVED_SLUGS`, as a set (`test/reservedSlugs.test.ts`). It
 * decides which slugs get a subdomain; `""`, `favicon.ico` and `index.html`
 * can never pass the label rule but are kept so both lists stay equal. */
export const SUBDOMAIN_RESERVED_LABELS: ReadonlySet<string> = new Set([
  "home",
  "login",
  "register",
  "oauth2",
  "krag",
  "panel",
  "onboarding",
  "meetings",
  "items",
  "podarki",
  "profile",
  "settings",
  "places",
  "family",
  "account",
  "search",
  "wanted",
  "points",
  "plan",
  "scenes",
  "about",
  "privacy",
  "pomoc",
  "regulamin",
  "cookies",
  "verify-email",
  "reset-password",
  "unsubscribe",
  "add",
  "messages",
  "groups",
  "events",
  "organization",
  "product",
  "products",
  "categories",
  "moderation",
  "plugins",
  "group",
  "event",
  "access",
  "terms",
  "api",
  "assets",
  "static",
  "favicon.ico",
  "index.html",
  "admin",
  "app",
  "public",
  "www",
  "mine",
  "",
  "mail",
  "mx",
  "smtp",
  "imap",
  "pop",
  "pop3",
  "ftp",
  "cdn",
  "dev",
  "staging",
  "test",
  "ns1",
  "ns2",
  "autodiscover",
  "autoconfig",
  "webmail",
  "status",
  "docs",
  "email",
  "www2",
  "m",
  "mg",
  "mta",
  "bounce",
  "bounces",
  "em",
  "link",
  "links",
  "track",
  "click",
  "url",
  "send",
  "mailgun",
  "newsletter",
  "icons",
]);

/** Top-level routes that a subdomain sends to the apex: the frontend route
 * list minus the Organization sub-pages served on the subdomain itself, plus
 * the old `/points`, which the apex redirects to `/about/points`. */
export const APEX_ONLY_SEGMENTS: ReadonlySet<string> = new Set([
  ...RESERVED_SLUGS.filter((segment) => !["groups", "items", "meetings"].includes(segment)),
  "points",
]);

const MAX_SLUG_LENGTH = 63;
const DNS_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const HYPHENATED_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CIRCLE_PSEUDO_SLUG = /^k-[0-9a-f]{12}$/;
const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const DEFAULT_PORTS: Record<string, string> = { http: "80", https: "443" };

export function hasSubdomain(slug: string): boolean {
  return (
    DNS_LABEL.test(slug) &&
    !SUBDOMAIN_RESERVED_LABELS.has(slug) &&
    !HYPHENATED_UUID.test(slug) &&
    !CIRCLE_PSEUDO_SLUG.test(slug)
  );
}

/** `APP_PUBLIC_BASE_URL` parsed. `hostname` has no port; `port` is `""` for
 * the scheme's default; every field is empty when the feature is off. */
export interface PublicHostConfig {
  enabled: boolean;
  scheme: string;
  hostname: string;
  port: string;
  origin: string;
  cookieDomain: string | null;
}

/** The config plus the label of the subdomain being served (`null` on the apex). */
export interface PublicHost {
  config: PublicHostConfig;
  currentLabel: string | null;
}

export const DISABLED_PUBLIC_HOST: PublicHostConfig = {
  enabled: false,
  scheme: "",
  hostname: "",
  port: "",
  origin: "",
  cookieDomain: null,
};

/** On only for an http(s) base whose hostname has a dot and is neither
 * `localhost` nor an IP literal. */
export function parsePublicHost(baseUrl: string | null | undefined): PublicHostConfig {
  let url: URL;
  try {
    url = new URL((baseUrl ?? "").trim());
  } catch {
    return DISABLED_PUBLIC_HOST;
  }
  const scheme = url.protocol.replace(/:$/, "");
  const hostname = url.hostname.toLowerCase();
  if (
    !(scheme in DEFAULT_PORTS) ||
    !hostname.includes(".") ||
    hostname === "localhost" ||
    hostname.startsWith("[") ||
    IPV4.test(hostname)
  ) {
    return DISABLED_PUBLIC_HOST;
  }
  const port = url.port === DEFAULT_PORTS[scheme] ? "" : url.port;
  return {
    enabled: true,
    scheme,
    hostname,
    port,
    origin: `${scheme}://${hostname}${port ? `:${port}` : ""}`,
    cookieDomain: hostname,
  };
}

/** A `Host` header lower-cased without its port; hosts are compared by
 * hostname only. */
export function hostnameOf(host: string | null | undefined): string {
  const value = (host ?? "").trim().toLowerCase();
  if (value.startsWith("[")) {
    const end = value.indexOf("]");
    return end === -1 ? value : value.slice(0, end + 1);
  }
  const colon = value.indexOf(":");
  return colon === -1 ? value : value.slice(0, colon);
}

/** `<scheme>://<label>.<hostname>[:port]`, without a trailing slash. */
export function subdomainOrigin(label: string, config: PublicHostConfig): string {
  return `${config.scheme}://${label}.${config.hostname}${config.port ? `:${config.port}` : ""}`;
}

/** The internal (`/<slug>/…`) pathname of a pathname seen on a subdomain,
 * where the browser shows it without the slug prefix. */
export function internalPathname(raw: string, publicHost: PublicHost): string {
  const label = publicHost.currentLabel;
  if (!publicHost.config.enabled || label === null) return raw;
  if (raw === `/${label}` || raw.startsWith(`/${label}/`)) return raw;
  return `/${label}${raw === "/" ? "" : raw}`;
}

const ABSOLUTE_URL = /^https?:\/\//i;

function splitPath(href: string): { path: string; suffix: string; first: string; rest: string } {
  const cut = href.search(/[?#]/);
  const path = cut === -1 ? href : href.slice(0, cut);
  const suffix = cut === -1 ? "" : href.slice(cut);
  const first = path.split("/")[1] ?? "";
  const rest = path.slice(first.length + 1) || "/";
  return { path, suffix, first, rest };
}

/** Where an internal href points from the current host: the same-host href,
 * or an absolute URL (`crossHost`) that needs a full page load. */
export function resolveHref(
  internalHref: string,
  publicHost: PublicHost,
): { href: string; crossHost: boolean } {
  if (ABSOLUTE_URL.test(internalHref)) return { href: internalHref, crossHost: true };
  const { config, currentLabel } = publicHost;
  if (!config.enabled || !internalHref.startsWith("/")) return { href: internalHref, crossHost: false };
  const { path, suffix, first, rest } = splitPath(internalHref);
  if (currentLabel !== null && first === currentLabel) return { href: rest + suffix, crossHost: false };
  if (hasSubdomain(first)) return { href: subdomainOrigin(first, config) + rest + suffix, crossHost: true };
  if (currentLabel !== null) return { href: config.origin + path + suffix, crossHost: true };
  return { href: internalHref, crossHost: false };
}

/** The canonical absolute URL of an internal path: the subdomain form for an
 * Organization path with a subdomain, otherwise the apex. With the feature
 * off, `fallbackOrigin` + path. */
export function publicUrl(internalPath: string, config: PublicHostConfig, fallbackOrigin = ""): string {
  if (ABSOLUTE_URL.test(internalPath)) return internalPath;
  if (!config.enabled) return fallbackOrigin + internalPath;
  const { path, suffix, first, rest } = splitPath(internalPath);
  if (hasSubdomain(first)) return subdomainOrigin(first, config) + rest + suffix;
  return config.origin + path + suffix;
}

const POLISH_LETTERS: Record<string, string> = {
  ą: "a", ć: "c", ę: "e", ł: "l", ń: "n", ó: "o", ś: "s", ź: "z", ż: "z",
  Ą: "A", Ć: "C", Ę: "E", Ł: "L", Ń: "N", Ó: "O", Ś: "S", Ź: "Z", Ż: "Z",
};

/** Same test as the backend's `uuid.UUID(candidate)`: 32 hex digits once
 * the hyphens are dropped. */
function isUuidShaped(slug: string): boolean {
  return /^[0-9a-f]{32}$/.test(slug.replace(/-/g, ""));
}

/** The slug the backend would most likely give a new Organization named
 * `name` (`slugify` plus the first `-2` of `_generate_unique_slug`; a taken
 * slug cannot be known here). For the founding hint only. */
export function previewSlug(name: string): string {
  const slug =
    name
      .replace(/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g, (letter) => POLISH_LETTERS[letter])
      .normalize("NFKD")
      .replace(/[\u0080-￿]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, MAX_SLUG_LENGTH)
      .replace(/-+$/, "") || "organizacja";
  const reserved = SUBDOMAIN_RESERVED_LABELS.has(slug) || isUuidShaped(slug) || CIRCLE_PSEUDO_SLUG.test(slug);
  return reserved ? `${slug.slice(0, MAX_SLUG_LENGTH - 2).replace(/-+$/, "")}-2` : slug;
}
