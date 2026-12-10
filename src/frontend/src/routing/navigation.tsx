/* The app's only door to the router (Next.js App Router). Every page,
 * layout and hook navigates and reads the URL through these exports, so the
 * router underneath can be swapped without touching the call sites.
 *
 * Everything here works on internal paths (`/<slug>/…`). On an Organization
 * subdomain the browser shows them without the slug, so the pathname read
 * from the router is made internal first and every href is translated only
 * at output (`resolveHref`); a target on another host is a full page load. */
"use client";

import NextLink from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type AnchorHTMLAttributes,
  type MouseEvent,
  type Ref,
} from "react";
import { assignDocument, replaceDocument } from "./documentNavigation";
import { interceptNavigation } from "./navigationGuard";
import { clearNavigationState, peekNavigationState, setNavigationState } from "./navigationState";
import { recordNavigation } from "./NavigationTracker";
import { normalizeAppPath } from "./paths";
import { usePublicHost } from "./publicHostContext";
import { browserPublicHost } from "./publicHostStore";
import { internalPathname, resolveHref } from "./subdomains";

export { useNavigationGuard, type NavigationBlocker, type NavigationTarget } from "./navigationGuard";
export { useHasInAppHistory } from "./NavigationTracker";
/** Renders the nearest `not-found.tsx` (callable while rendering a client page). */
export { notFound } from "next/navigation";

export interface NavigateOptions {
  replace?: boolean;
  /** Handed to the target page, read there once with `useNavigationState`. */
  state?: unknown;
  /** `false` keeps the scroll position. */
  scroll?: boolean;
}

/** Navigates to an absolute app path, or one history step back with `-1`. */
export type AppNavigate = (to: string | -1, options?: NavigateOptions) => void;

/** Absolute app paths pass through; a query- or fragment-only target
 * (`?edit=1`) stays on the current pathname. */
function resolveTo(to: string, currentPathname: string): string {
  return to.startsWith("?") || to.startsWith("#") ? currentPathname + to : to;
}

/** The router's pathname in its internal form (`/acme/groups` for the
 * browser's `/groups` on `acme.<base host>`). */
function useInternalPathname(): string {
  return internalPathname(usePathname(), usePublicHost());
}

function pathnameOf(to: string): string {
  return normalizeAppPath(new URL(to, "http://app.invalid").pathname);
}

function isPlainClick(event: MouseEvent<HTMLAnchorElement>): boolean {
  const target = event.currentTarget.getAttribute("target");
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey &&
    (!target || target === "_self")
  );
}

export function useAppNavigate(): AppNavigate {
  const router = useRouter();
  const pathname = useInternalPathname();
  const publicHost = usePublicHost();
  // The returned function stays stable across locations so effects that
  // navigate run once.
  const latest = useRef({ router, pathname, publicHost });
  useLayoutEffect(() => {
    latest.current = { router, pathname, publicHost };
  });

  return useCallback((target, options = {}) => {
    if (target === -1) {
      recordNavigation({ method: "back", url: null, scroll: true });
      latest.current.router.back();
      return;
    }
    const to = resolveTo(target, latest.current.pathname);
    const { href, crossHost } = resolveHref(to, latest.current.publicHost);
    const { replace = false, state, scroll = true } = options;
    const go = () => {
      if (crossHost) {
        if (replace) replaceDocument(href);
        else assignDocument(href);
        return;
      }
      setNavigationState(to, state);
      recordNavigation({ method: replace ? "replace" : "push", url: to, scroll });
      if (replace) latest.current.router.replace(href, { scroll });
      else latest.current.router.push(href, { scroll });
    };
    if (!interceptNavigation({ pathname: pathnameOf(to) }, go)) go();
  }, []);
}

export interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
  to: string;
  replace?: boolean;
  state?: unknown;
  scroll?: boolean;
  ref?: Ref<HTMLAnchorElement>;
}

/** An in-app link. A guard (`useNavigationGuard`) can hold its click back.
 * A target on another host is a plain anchor: a full page load, no state. */
export function Link({ to: target, replace = false, state, scroll = true, onClick, ...anchorProps }: LinkProps) {
  const to = resolveTo(target, useInternalPathname());
  const { href, crossHost } = resolveHref(to, usePublicHost());
  if (crossHost) return <a {...anchorProps} href={href} onClick={onClick} />;
  return (
    <NextLink
      {...anchorProps}
      href={href}
      replace={replace}
      scroll={scroll}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || !isPlainClick(event)) return;
        setNavigationState(to, state);
        recordNavigation({ method: replace ? "replace" : "push", url: to, scroll });
      }}
    />
  );
}

/** Navigates once it is rendered (a client redirect). `reload` makes it a
 * full page load replacing the current entry instead: the client router keeps
 * each URL's route as the proxy answered it, a guest's `/login` redirect
 * included, and `router.refresh()` does not drop that, so a client navigation
 * right after the session changes can replay the guest's answer. */
export function Navigate({ to, replace = false, reload = false }: { to: string; replace?: boolean; reload?: boolean }) {
  const navigate = useAppNavigate();
  const publicHost = usePublicHost();
  useEffect(() => {
    if (reload) replaceDocument(resolveHref(to, publicHost).href);
    else navigate(to, { replace });
  }, [navigate, publicHost, to, replace, reload]);
  return null;
}

/** The current route's params, keyed as in the route patterns; a catch-all
 * segment is `"*"` (the rest of the path, joined with `/`). */
export function useAppParams<
  Params extends Record<string, string | undefined> = Record<string, string | undefined>,
>(): Readonly<Partial<Params>> {
  const params = useParams();
  return useMemo(() => {
    const appParams: Record<string, string> = {};
    for (const [key, value] of Object.entries(params ?? {})) {
      if (Array.isArray(value)) appParams["*"] = value.join("/");
      else if (value !== undefined) appParams[key] = value;
    }
    return appParams as Readonly<Partial<Params>>;
  }, [params]);
}

/** The internal app pathname: `/home` (the session holder's `/`) reads as
 * `/`, a subdomain's `/groups` as `/<slug>/groups`. */
export function useAppPathname(): string {
  return normalizeAppPath(useInternalPathname());
}

/** The query string, with its leading `?` (empty when there is none). */
export function useAppSearch(): string {
  const query = useSearchParams().toString();
  return query ? `?${query}` : "";
}

function subscribeHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener("popstate", onChange);
  };
}

/** The fragment, with its leading `#` (empty when there is none; always
 * empty on the server, which never sees it). */
export function useAppHash(): string {
  // The router's search params change with every URL change, hash-only ones
  // included, so this re-renders and re-reads the hash after a navigation.
  useSearchParams();
  return useSyncExternalStore(
    subscribeHash,
    () => window.location.hash,
    () => "",
  );
}

type SearchParamsInit = ConstructorParameters<typeof URLSearchParams>[0];
export type SetSearchParams = (
  next: SearchParamsInit | ((current: URLSearchParams) => SearchParamsInit),
  options?: { replace?: boolean },
) => void;

/** The query string as `URLSearchParams`, and a setter that keeps the
 * pathname and the scroll position. */
export function useAppSearchParams(): [URLSearchParams, SetSearchParams] {
  const pathname = useInternalPathname();
  const search = useAppSearch();
  const navigate = useAppNavigate();
  const searchParams = useMemo(() => new URLSearchParams(search), [search]);

  const setSearchParams = useCallback<SetSearchParams>(
    (next, { replace = false } = {}) => {
      const init = typeof next === "function" ? next(new URLSearchParams(searchParams)) : next;
      const query = new URLSearchParams(init).toString();
      navigate(query ? `${pathname}?${query}` : pathname, { replace, scroll: false });
    },
    [navigate, pathname, searchParams],
  );

  return [searchParams, setSearchParams];
}

/** The state the previous page handed over with this navigation, read once:
 * a later visit, a reload or a remount gets `null`. A reader above the pages
 * (the panel) passes `isAddressed`: it then sees and consumes only the state
 * meant for it, leaving any other for a page reader that mounts later. */
export function useNavigationState<T>(isAddressed?: (state: T) => boolean): T | null {
  const url = useAppPathname() + useAppSearch();
  const [entry, setEntry] = useState(() => ({ url, state: peekNavigationState(url) }));
  let current = entry;
  if (entry.url !== url) {
    current = { url, state: peekNavigationState(url) };
    setEntry(current);
  }
  const addressed = current.state !== null && (isAddressed?.(current.state as T) ?? true);
  useEffect(() => {
    if (addressed) clearNavigationState(current.url);
  }, [addressed, current.url]);
  return addressed ? (current.state as T) : null;
}

/** Rewrites the address bar to the internal `path` without navigating, so
 * the page keeps its state (an embedded plugin frame is not reloaded);
 * `useAppPathname` follows it. Same-host paths only. */
export function replaceAddress(path: string): void {
  window.history.replaceState(null, "", resolveHref(path, browserPublicHost()).href);
}

/** Re-renders server-provided data (server components, metadata). */
export function useRouterRefresh(): () => void {
  const router = useRouter();
  return useCallback(() => router.refresh(), [router]);
}
