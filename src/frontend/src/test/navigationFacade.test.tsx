import { act, fireEvent, render, screen } from "@testing-library/react";
import { useLayoutEffect, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assignDocument, replaceDocument } from "../routing/documentNavigation";
import {
  Link,
  Navigate,
  replaceAddress,
  useAppNavigate,
  useAppPathname,
  useAppSearchParams,
  useHasInAppHistory,
  useNavigationGuard,
  useNavigationState,
  type AppNavigate,
} from "../routing/navigation";
import { clearAllNavigationStates, peekNavigationState } from "../routing/navigationState";
import { NavigationTracker, subscribeNavigationCalls, type NavigationCall } from "../routing/NavigationTracker";
import { matchPath, normalizeAppPath } from "../routing/paths";
import { PublicHostContext } from "../routing/publicHostContext";
import { browserPublicHost, setBrowserPublicHost } from "../routing/publicHostStore";
import { DISABLED_PUBLIC_HOST, parsePublicHost, type PublicHost } from "../routing/subdomains";
import { getMockRouterCalls, getMockUrl, resetMockNavigation } from "./navigationMock";
import { getTestLocation, getTestRouter, renderWithRoute } from "./renderWithRoute";

vi.mock("../routing/documentNavigation", () => ({ assignDocument: vi.fn(), replaceDocument: vi.fn() }));

function StatePage() {
  const state = useNavigationState<{ note: string }>();
  return <p>{state ? state.note : "bez stanu"}</p>;
}

function HistoryPage() {
  const hasInAppHistory = useHasInAppHistory();
  return (
    <>
      <p>{hasInAppHistory ? "z historią" : "bez historii"}</p>
      <Link to="/next">Dalej</Link>
    </>
  );
}

function SearchPage() {
  const [searchParams, setSearchParams] = useAppSearchParams();
  return (
    <button
      type="button"
      onClick={() =>
        setSearchParams(
          (params) => {
            params.set("tab", "layout");
            return params;
          },
          { replace: true },
        )
      }
    >
      {searchParams.get("tab") ?? "brak"}
    </button>
  );
}

function GuardedPage() {
  const pathname = useAppPathname();
  const blocker = useNavigationGuard((next) => next.pathname !== pathname);
  return (
    <>
      <p>{blocker.state}</p>
      <Link to="/other">Inna strona</Link>
      <button type="button" onClick={blocker.proceed}>
        Odrzuć
      </button>
      <button type="button" onClick={blocker.reset}>
        Zostań
      </button>
    </>
  );
}

describe("navigation facade", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, "", "/");
  });

  it("hands navigation state to the next page once", () => {
    renderWithRoute(<Link to="/next" state={{ note: "Dodano" }}>Dalej</Link>, {
      url: "/start",
      pattern: "/start",
      routes: { "/next": <StatePage />, "/away": <p>Gdzie indziej</p> },
    });

    fireEvent.click(screen.getByRole("link", { name: "Dalej" }));
    expect(screen.getByText("Dodano")).toBeInTheDocument();

    act(() => getTestRouter().navigate("/away"));
    act(() => getTestRouter().navigate("/next"));
    expect(screen.getByText("bez stanu")).toBeInTheDocument();
  });

  it("reports in-app history only after a client navigation", () => {
    renderWithRoute(<HistoryPage />, { url: "/start" });

    expect(screen.getByText("bez historii")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "Dalej" }));

    expect(getTestLocation().pathname).toBe("/next");
    expect(screen.getByText("z historią")).toBeInTheDocument();
  });

  it("keeps the other params and the scroll position on a functional search-param update", () => {
    renderWithRoute(<SearchPage />, { url: "/muzyczne-skrzaty?edit=1" });

    fireEvent.click(screen.getByRole("button", { name: "brak" }));

    expect(getTestLocation()).toEqual({ pathname: "/muzyczne-skrzaty", search: "?edit=1&tab=layout" });
    expect(getTestRouter().calls.at(-1)).toEqual({
      method: "replace",
      url: "/muzyczne-skrzaty?edit=1&tab=layout",
      scroll: false,
    });
    expect(screen.getByRole("button", { name: "layout" })).toBeInTheDocument();
  });

  it("holds back a link click until the guard proceeds", () => {
    renderWithRoute(<GuardedPage />, {
      url: "/editor",
      pattern: "/editor",
      routes: { "/other": <p>Druga strona</p> },
    });

    fireEvent.click(screen.getByRole("link", { name: "Inna strona" }));

    expect(getTestLocation().pathname).toBe("/editor");
    expect(screen.getByText("blocked")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Odrzuć" }));

    expect(getTestLocation().pathname).toBe("/other");
    expect(screen.getByText("Druga strona")).toBeInTheDocument();
  });

  it("holds back a programmatic navigation and stays on reset", () => {
    renderWithRoute(<GuardedPage />, {
      url: "/editor?tab=photos",
      pattern: "/editor",
      routes: { "/other": <p>Druga strona</p> },
    });

    act(() => getTestRouter().navigate("/editor?tab=layout"));
    expect(getTestLocation().search).toBe("?tab=layout");
    expect(screen.getByText("unblocked")).toBeInTheDocument();

    act(() => getTestRouter().navigate("/other"));
    expect(screen.getByText("blocked")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Zostań" }));

    expect(getTestLocation().pathname).toBe("/editor");
    expect(screen.getByText("unblocked")).toBeInTheDocument();
    expect(getTestRouter().calls.map((call) => call.url)).toEqual(["/editor?tab=layout"]);
  });

  it("puts the guarded URL back on a blocked history step and steps back on proceed", () => {
    window.history.replaceState(null, "", "/editor");
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    renderWithRoute(<GuardedPage />, { url: "/editor", pattern: "/editor" });

    act(() => {
      window.history.replaceState(null, "", "/previous");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(window.location.pathname).toBe("/editor");
    expect(screen.getByText("blocked")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Odrzuć" }));

    expect(back).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["/home", "/"],
    ["/", "/"],
    ["/homes", "/homes"],
    ["/home/x", "/home/x"],
  ])("normalizes %s to %s", (pathname, expected) => {
    expect(normalizeAppPath(pathname)).toBe(expected);
  });

  it("matches route patterns with params and a splat", () => {
    expect(matchPath("/messages/:conversationId", "/messages/c-1")).toEqual({ params: { conversationId: "c-1" } });
    expect(matchPath("/messages/:conversationId", "/messages")).toBeNull();
    expect(matchPath("/search", "/search/")).toEqual({ params: {} });
    expect(matchPath("/admin/plugins/:pluginId/*", "/admin/plugins/p-1/a/b")).toEqual({
      params: { pluginId: "p-1", "*": "a/b" },
    });
    expect(matchPath("/admin/plugins/:pluginId/*", "/admin/plugins/p-1")).toEqual({
      params: { pluginId: "p-1", "*": "" },
    });
    expect(matchPath("/a/:id", "/b/1")).toBeNull();
  });
});

const CONFIG = parsePublicHost("https://gooo.pl");
const ON_ACME: PublicHost = { config: CONFIG, currentLabel: "acme" };
const ON_APEX: PublicHost = { config: CONFIG, currentLabel: null };
const FEATURE_OFF: PublicHost = { config: DISABLED_PUBLIC_HOST, currentLabel: null };

let navigate: AppNavigate | null = null;

function NavigateProbe() {
  const appNavigate = useAppNavigate();
  useLayoutEffect(() => {
    navigate = appNavigate;
  }, [appNavigate]);
  return null;
}

/** The page whose internal pathname is a key of `pages`. */
function Pages({ pages }: { pages: Record<string, ReactNode> }) {
  return pages[useAppPathname()] ?? null;
}

/** Renders `ui` on `publicHost` at the browser URL `url`; on a subdomain the
 * mocked router reports it without the `/<label>` prefix, as Next does. */
function renderOnHost(ui: ReactNode, url: string, publicHost: PublicHost) {
  clearAllNavigationStates();
  const label = publicHost.currentLabel;
  resetMockNavigation(url, ["*"], label ? { rewrittenPrefix: `/${label}` } : undefined);
  const calls: NavigationCall[] = [];
  const unsubscribe = subscribeNavigationCalls((call) => calls.push(call));
  const result = render(
    <PublicHostContext.Provider value={publicHost}>
      <NavigationTracker />
      <NavigateProbe />
      {ui}
    </PublicHostContext.Provider>,
  );
  return { ...result, calls, unsubscribe };
}

function nav(): AppNavigate {
  if (!navigate) throw new Error("NavigateProbe not rendered");
  return navigate;
}

describe("navigation facade on an Organization subdomain", () => {
  const stopDocumentNavigation = (event: MouseEvent) => event.preventDefault();

  beforeEach(() => {
    vi.mocked(assignDocument).mockClear();
    vi.mocked(replaceDocument).mockClear();
    window.addEventListener("click", stopDocumentNavigation);
  });

  afterEach(() => {
    window.removeEventListener("click", stopDocumentNavigation);
    setBrowserPublicHost({ config: DISABLED_PUBLIC_HOST, currentLabel: null });
    window.history.replaceState(null, "", "/");
  });

  it("renders same-host hrefs without the prefix and cross-host ones as absolute URLs", () => {
    renderOnHost(
      <>
        <Link to="?x=1">Filtr</Link>
        <Link to="/acme/event/e-1">Wydarzenie</Link>
        <Link to="/search">Szukaj</Link>
        <Link to="/zielony-krag/groups">Inna organizacja</Link>
      </>,
      "/groups",
      ON_ACME,
    );

    expect(screen.getByRole("link", { name: "Filtr" })).toHaveAttribute("href", "/groups?x=1");
    expect(screen.getByRole("link", { name: "Wydarzenie" })).toHaveAttribute("href", "/event/e-1");
    expect(screen.getByRole("link", { name: "Szukaj" })).toHaveAttribute("href", "https://gooo.pl/search");
    expect(screen.getByRole("link", { name: "Inna organizacja" })).toHaveAttribute(
      "href",
      "https://zielony-krag.gooo.pl/groups",
    );
  });

  it("keeps a search-param update on the subdomain page", () => {
    function SearchPage() {
      const [searchParams, setSearchParams] = useAppSearchParams();
      return (
        <button type="button" onClick={() => setSearchParams({ x: "1" })}>
          {searchParams.get("x") ?? "brak"}
        </button>
      );
    }
    renderOnHost(<SearchPage />, "/groups", ON_ACME);

    fireEvent.click(screen.getByRole("button", { name: "brak" }));

    expect(getMockRouterCalls()).toEqual([{ method: "push", href: "/groups?x=1", scroll: false }]);
    expect(getMockUrl()).toEqual({ pathname: "/groups", search: "?x=1", hash: "" });
    expect(screen.getByRole("button", { name: "1" })).toBeInTheDocument();
  });

  it("hands navigation state to a same-host page under its internal URL", () => {
    function StatePage() {
      const state = useNavigationState<{ note: string }>();
      return <p>{state ? state.note : "bez stanu"}</p>;
    }
    renderOnHost(
      <Pages
        pages={{
          "/acme": (
            <Link to="/acme/event/e-1" state={{ note: "Zapisano" }}>
              Wydarzenie
            </Link>
          ),
          "/acme/event/e-1": <StatePage />,
        }}
      />,
      "/",
      ON_ACME,
    );

    fireEvent.click(screen.getByRole("link", { name: "Wydarzenie" }));

    expect(getMockUrl().pathname).toBe("/event/e-1");
    expect(screen.getByText("Zapisano")).toBeInTheDocument();
  });

  it("leaves the router, the history count and the navigation state alone on a cross-host link", () => {
    const { calls, unsubscribe } = renderOnHost(
      <Link to="/search" state={{ note: "x" }}>
        Szukaj
      </Link>,
      "/groups",
      ON_ACME,
    );

    fireEvent.click(screen.getByRole("link", { name: "Szukaj" }));
    unsubscribe();

    expect(getMockRouterCalls()).toEqual([]);
    expect(calls).toEqual([]);
    expect(peekNavigationState("/search")).toBeNull();
  });

  it("loads a cross-host target as a new document, replacing the entry on replace", () => {
    const { calls, unsubscribe } = renderOnHost(null, "/groups", ON_ACME);

    act(() => nav()("/messages", { state: { note: "x" } }));
    act(() => nav()("/zielony-krag", { replace: true }));
    unsubscribe();

    expect(assignDocument).toHaveBeenCalledWith("https://gooo.pl/messages");
    expect(replaceDocument).toHaveBeenCalledWith("https://zielony-krag.gooo.pl/");
    expect(getMockRouterCalls()).toEqual([]);
    expect(calls).toEqual([]);
    expect(peekNavigationState("/messages")).toBeNull();
  });

  it("translates Navigate with reload and replaceAddress to the same-host address", () => {
    renderOnHost(<Navigate to="/acme/groups" reload />, "/", ON_ACME);
    expect(replaceDocument).toHaveBeenCalledWith("/groups");

    setBrowserPublicHost(ON_ACME);
    expect(browserPublicHost()).toBe(ON_ACME);
    replaceAddress("/acme/items?x=1");
    expect(window.location.pathname + window.location.search).toBe("/items?x=1");
  });

  it.each([
    { host: "the apex", publicHost: ON_APEX, search: "/search", org: "https://acme.gooo.pl/groups" },
    { host: "a feature-off host", publicHost: FEATURE_OFF, search: "/search", org: "/acme/groups" },
  ])("keeps today's outputs on $host", ({ publicHost, search, org }) => {
    renderOnHost(
      <>
        <Link to="?x=1">Filtr</Link>
        <Link to="/search">Szukaj</Link>
        <Link to="/acme/groups">Organizacja</Link>
      </>,
      "/meetings",
      publicHost,
    );

    expect(screen.getByRole("link", { name: "Filtr" })).toHaveAttribute("href", "/meetings?x=1");
    expect(screen.getByRole("link", { name: "Szukaj" })).toHaveAttribute("href", search);
    expect(screen.getByRole("link", { name: "Organizacja" })).toHaveAttribute("href", org);

    act(() => nav()("/messages", { state: { note: "Wiadomość" } }));
    expect(getMockRouterCalls()).toEqual([{ method: "push", href: "/messages", scroll: true }]);
    expect(peekNavigationState("/messages")).toEqual({ note: "Wiadomość" });
    expect(assignDocument).not.toHaveBeenCalled();
  });
});
