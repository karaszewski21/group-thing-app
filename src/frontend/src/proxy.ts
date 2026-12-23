import { NextResponse, type NextRequest } from "next/server";
import { authPath } from "./auth/authPaths";
import { ABOUT_POINTS_PATH, isAppearancePath, PROTECTED_PREFIXES } from "./routing/paths";
import {
  APEX_ONLY_SEGMENTS,
  DISABLED_PUBLIC_HOST,
  hasSubdomain,
  hostnameOf,
  parsePublicHost,
  subdomainOrigin,
  type PublicHostConfig,
} from "./routing/subdomains";

export interface ProxyRequest {
  method: string;
  pathname: string;
  search: string;
  /** An `auth_token` cookie is present. Only a hint: the JWT is never verified here. */
  hasSession: boolean;
  /** The `Host` header; only compared by hostname with the configured public host. */
  host?: string | null;
}

export type ProxyDecision =
  | { kind: "next" }
  /** `location` is a path, or an absolute URL built from the configured origin; `status` defaults to 307. */
  | { kind: "redirect"; location: string; status?: 301 | 302 }
  | { kind: "rewrite"; destination: string };

function isProtected(pathname: string): boolean {
  if (isAppearancePath(pathname)) return true;
  return PROTECTED_PREFIXES.some((prefix) =>
    prefix.endsWith("/") ? pathname.startsWith(prefix) : pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** The removed `/:slug/terms` agenda: a `group_id` link opens that group's
 * page, anything else the Organization's meetings. */
function removedAgendaRedirect(pathname: string, search: string): string | null {
  const match = /^\/([^/]+)\/terms\/?$/.exec(pathname);
  if (!match) return null;
  const groupId = new URLSearchParams(search).get("group_id");
  return groupId ? `/${match[1]}/group/${encodeURIComponent(groupId)}/terms` : `/${match[1]}/meetings`;
}

function firstSegment(pathname: string): string {
  return pathname.split("/")[1] ?? "";
}

/** Today's rules: apex paths, the feature off or an unrelated host. With an
 * `origin`, redirects are absolute on it instead of relative to the request. */
function resolveApexPath(
  { method, pathname, search, hasSession }: ProxyRequest,
  backendUrl: string,
  origin = "",
): ProxyDecision {
  if (pathname === "/home") return { kind: "redirect", location: `${origin}/${search}` };
  // The old „Twoje punkty” page: the own points now sit on top of the explainer.
  if (pathname === "/points") return { kind: "redirect", location: `${origin}${ABOUT_POINTS_PATH}${search}`, status: 301 };
  const removedAgenda = removedAgendaRedirect(pathname, search);
  if (removedAgenda) return { kind: "redirect", location: origin + removedAgenda };
  if (pathname === "/" && hasSession) return { kind: "rewrite", destination: `/home${search}` };
  // The GET is the consent page; the form POST belongs to the backend.
  if (pathname === "/oauth2/authorize" && method === "POST") {
    return { kind: "rewrite", destination: `${backendUrl}/oauth2/authorize${search}` };
  }
  if (!hasSession && isProtected(pathname)) {
    return { kind: "redirect", location: origin + authPath("login", pathname + search) };
  }
  return { kind: "next" };
}

/** An Organization's subdomain shows its pages without the `/<label>` prefix. */
function resolveSubdomainPath(
  { pathname, search, hasSession }: ProxyRequest,
  label: string,
  publicHost: PublicHostConfig,
): ProxyDecision {
  const ownOrigin = subdomainOrigin(label, publicHost);
  if (pathname === `/${label}` || pathname.startsWith(`/${label}/`)) {
    return { kind: "redirect", location: ownOrigin + (pathname.slice(label.length + 1) || "/") + search, status: 301 };
  }
  if (pathname === "/terms" || pathname === "/terms/") {
    const groupId = new URLSearchParams(search).get("group_id");
    const target = groupId ? `/group/${encodeURIComponent(groupId)}/terms` : "/meetings";
    return { kind: "redirect", location: ownOrigin + target, status: 301 };
  }
  if (APEX_ONLY_SEGMENTS.has(firstSegment(pathname))) {
    return { kind: "redirect", location: publicHost.origin + pathname + search, status: 301 };
  }
  if ((pathname === "/appearance" || pathname === "/appearance/") && !hasSession) {
    const returnTo = ownOrigin + pathname + search;
    return { kind: "redirect", location: publicHost.origin + authPath("login", returnTo), status: 302 };
  }
  return { kind: "rewrite", destination: `/${label}${pathname === "/" ? "" : pathname}${search}` };
}

export function resolveProxy(
  req: ProxyRequest,
  backendUrl: string,
  publicHost: PublicHostConfig = DISABLED_PUBLIC_HOST,
): ProxyDecision {
  if (!publicHost.enabled) return resolveApexPath(req, backendUrl);
  const hostname = hostnameOf(req.host);
  const { pathname, search } = req;
  if (hostname === publicHost.hostname) {
    const segment = firstSegment(pathname);
    if ((req.method === "GET" || req.method === "HEAD") && hasSubdomain(segment)) {
      const rest = pathname.slice(segment.length + 1) || "/";
      return { kind: "redirect", location: subdomainOrigin(segment, publicHost) + rest + search, status: 301 };
    }
    return resolveApexPath(req, backendUrl, publicHost.origin);
  }
  if (!hostname.endsWith(`.${publicHost.hostname}`)) return resolveApexPath(req, backendUrl);
  const label = hostname.slice(0, -(publicHost.hostname.length + 1));
  if (!label.includes(".") && hasSubdomain(label)) return resolveSubdomainPath(req, label, publicHost);
  const location = label === "www" ? publicHost.origin + pathname + search : `${publicHost.origin}/`;
  return { kind: "redirect", location, status: 301 };
}

export function proxy(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  const decision = resolveProxy(
    {
      method: request.method,
      pathname,
      search,
      hasSession: Boolean(request.cookies.get("auth_token")?.value),
      host: request.headers.get("host"),
    },
    process.env.BACKEND_INTERNAL_URL ?? "http://localhost:8080",
    parsePublicHost(process.env.APP_PUBLIC_BASE_URL),
  );
  switch (decision.kind) {
    case "redirect":
      return NextResponse.redirect(new URL(decision.location, request.url), decision.status ?? 307);
    case "rewrite":
      return NextResponse.rewrite(new URL(decision.destination, request.url));
    case "next":
      return NextResponse.next();
  }
}

// `/api/*` must stay unmatched: the proxy buffers bodies up to 10 MB, and uploads go up to 15 MB.
export const config = {
  matcher: "/((?!api/|_next/|assets/|icons/|\\.well-known/|favicon\\.ico|icons\\.svg).*)",
};
