import { fireEvent, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthGuard } from "../auth/AuthGuard";
import * as conversationsApi from "../api/conversations";
import * as notificationsApi from "../api/notifications";
import SearchPage from "../app/(public)/search/page";
import { PublicLayout } from "../components/layout/PublicLayout";
import { RegisterForm } from "../features/auth/RegisterForm";
import { createQueryWrapper } from "./queryClient";
import { getTestLocation, renderWithRoute } from "./renderWithRoute";
import { resetSnoozeStoreForTests } from "../components/layout/pending/snoozeStore";
import { PublicHostContext } from "../routing/publicHostContext";
import { parsePublicHost, type PublicHost } from "../routing/subdomains";

vi.mock("../api/conversations", () => ({ getUnreadMessageCount: vi.fn(), chatErrorMessage: vi.fn() }));
vi.mock("../api/search", () => ({ searchPublic: vi.fn() }));
vi.mock("../api/notifications", () => ({
  getMyNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
}));

let mockAuth: { token: string | null; username?: string; permissions?: string[] };
vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ permissions: [], ...mockAuth }) }));

function inLayout(page: ReactNode) {
  return <PublicLayout>{page}</PublicLayout>;
}

function renderPublicPage(initialEntry = "/skrzaty") {
  return renderWithRoute(inLayout(<h1>Strona publiczna</h1>), {
    url: initialEntry,
    pattern: "/:slug",
    routes: {
      "/": inLayout(<h1>Start</h1>),
      "/account": inLayout(
        <AuthGuard>
          <h1>Konto</h1>
        </AuthGuard>,
      ),
      "/profile": inLayout(<h1>Profil</h1>),
      "/messages/:conversationId": inLayout(<h1>Wątek</h1>),
      "/scenes/:id": inLayout(<h1>Kreator sceny</h1>),
      "/search": inLayout(<SearchPage />),
      "/login": <h1>Logowanie</h1>,
    },
    wrapper: createQueryWrapper(),
  });
}

function seedConsentCookie() {
  document.cookie = `gooo_consent=1.0.0.${new Date().toISOString().slice(0, 10)}; Path=/`;
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  document.cookie = "gooo_consent=; Path=/; Max-Age=0";
  resetSnoozeStoreForTests();
  mockAuth = { token: null };
  vi.mocked(notificationsApi.getMyNotifications).mockResolvedValue([]);
  vi.mocked(conversationsApi.getUnreadMessageCount).mockResolvedValue({ count: 0 });
});

describe("PublicLayout", () => {
  it("anonymous: the top bar's bell goes to /login and back to the page, no 'Zaloguj się'", () => {
    renderPublicPage();

    expect(screen.getByRole("heading", { name: "Strona publiczna" })).toBeInTheDocument();
    const bar = screen.getByRole("navigation", { name: "Menu konta" });
    expect(within(bar).getByRole("link", { name: "Powiadomienia" })).toHaveAttribute(
      "href",
      "/login?returnTo=%2Fskrzaty",
    );
    expect(within(bar).getByRole("link", { name: "Terminy" })).toHaveAttribute("href", "/meetings");
    expect(within(bar).queryByRole("link", { name: "Zaloguj się" })).not.toBeInTheDocument();
    expect(notificationsApi.getMyNotifications).not.toHaveBeenCalled();
  });

  it.each([
    ["an Organization subdomain", "acme", "https://gooo.pl/login?returnTo=https%3A%2F%2Facme.gooo.pl%2Fevent%2Fe-1%3Fx%3D1"],
    ["the apex", null, "/login?returnTo=%2Facme%2Fevent%2Fe-1%3Fx%3D1"],
  ])("anonymous on %s: the bell's returnTo is the page's own URL there", (_host, currentLabel, href) => {
    const publicHost: PublicHost = { config: parsePublicHost("https://gooo.pl"), currentLabel };
    const QueryWrapper = createQueryWrapper();
    renderWithRoute(inLayout(<h1>Wydarzenie</h1>), {
      url: "/acme/event/e-1?x=1",
      pattern: "/:slug/event/:eventId",
      wrapper: ({ children }: { children: ReactNode }) => (
        <PublicHostContext.Provider value={publicHost}>
          <QueryWrapper>{children}</QueryWrapper>
        </PublicHostContext.Provider>
      ),
    });

    const bar = screen.getByRole("navigation", { name: "Menu konta" });
    expect(within(bar).getByRole("link", { name: "Powiadomienia" })).toHaveAttribute("href", href);
  });

  it("anonymous on Start: the bell goes to plain /login", () => {
    renderPublicPage("/");

    const bar = screen.getByRole("navigation", { name: "Menu konta" });
    expect(within(bar).getByRole("link", { name: "Powiadomienia" })).toHaveAttribute("href", "/login");
  });

  it("anonymous: the bottom nav is shown and a logged-in-only tab goes to /login and back", () => {
    renderPublicPage();

    const nav = screen.getByRole("navigation", { name: "Nawigacja główna" });
    fireEvent.click(within(nav).getByRole("button", { name: "Konto" }));

    expect(getTestLocation()).toEqual({ pathname: "/login", search: "?returnTo=%2Faccount" });
  });

  it.each([
    ["/", "Start"],
    ["/account", "Konto"],
    ["/profile", "Konto"],
  ])("logged in at %s: the bottom nav highlights %s", (path, tab) => {
    mockAuth = { token: "tok" };
    renderPublicPage(path);

    const nav = screen.getByRole("navigation", { name: "Nawigacja główna" });
    expect(within(nav).getByRole("button", { name: tab })).toHaveAttribute("aria-current", "true");
  });

  it("logged in as admin: the top bar links to the admin panel; other users get no such link", () => {
    mockAuth = { token: "tok", permissions: ["READ", "ADMIN"] };
    const { unmount } = renderPublicPage("/");

    const bar = screen.getByRole("navigation", { name: "Menu konta" });
    expect(within(bar).getByRole("link", { name: "Panel admina" })).toHaveAttribute("href", "/admin/analytics");
    unmount();

    mockAuth = { token: "tok", permissions: ["READ", "EDIT"] };
    renderPublicPage("/");
    const guestBar = screen.getByRole("navigation", { name: "Menu konta" });
    expect(within(guestBar).queryByRole("link", { name: "Panel admina" })).not.toBeInTheDocument();
  });

  it("a page outside the panel sections highlights no tab", () => {
    renderPublicPage();

    const nav = screen.getByRole("navigation", { name: "Nawigacja główna" });
    for (const tab of within(nav).getAllByRole("button")) {
      expect(tab).not.toHaveAttribute("aria-current", "true");
    }
  });

  it("a chat thread keeps the top bar and the bottom nav but drops the search field", () => {
    mockAuth = { token: "tok" };
    renderPublicPage("/messages/7");

    expect(screen.getByRole("navigation", { name: "Menu konta" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Szukaj" })).not.toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Nawigacja główna" })).toBeInTheDocument();
  });

  it("the scene editor hides both global bars below 900 px, and only there", () => {
    mockAuth = { token: "tok" };
    renderPublicPage("/scenes/new");

    const topBar = screen.getByRole("navigation", { name: "Menu konta" }).closest("header");
    expect(topBar).toHaveClass("max-[899.98px]:hidden");
    expect(screen.getByRole("navigation", { name: "Nawigacja główna" }).parentElement).toHaveClass("contents", "max-[899.98px]:hidden");
  });

  it("other pages keep both global bars on a phone", () => {
    renderPublicPage();

    expect(screen.getByRole("navigation", { name: "Menu konta" }).closest("header")).not.toHaveClass("max-[899.98px]:hidden");
    expect(screen.getByRole("navigation", { name: "Nawigacja główna" }).parentElement).not.toHaveClass("max-[899.98px]:hidden");
  });

  it("/login sits inside the layout with both global bars", () => {
    renderWithRoute(inLayout(<h1>Logowanie</h1>), {
      url: "/login",
      pattern: "/login",
      wrapper: createQueryWrapper(),
    });

    expect(screen.getByRole("navigation", { name: "Menu konta" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Nawigacja główna" })).toBeInTheDocument();
  });

  it("the top bar's search field leads to /search on every page", () => {
    renderPublicPage();

    expect(screen.getByRole("link", { name: "Szukaj" })).toHaveAttribute("href", "/search");
  });

  it("anonymous: the search field opens /search inside both global bars, whose top bar drops the field", () => {
    renderPublicPage();

    fireEvent.click(screen.getByRole("link", { name: "Szukaj" }));

    expect(getTestLocation()).toEqual({ pathname: "/search", search: "" });
    expect(screen.getByRole("searchbox")).toBeInTheDocument();
    const bar = screen.getByRole("navigation", { name: "Menu konta" });
    expect(within(bar).queryByRole("link", { name: "Szukaj" })).not.toBeInTheDocument();
    expect(within(bar).getByRole("link", { name: "Gooo — Start" })).toHaveAttribute("href", "/");
    expect(within(bar).getByRole("link", { name: "Powiadomienia" })).toHaveAttribute("href", "/login?returnTo=%2Fsearch");
    expect(screen.getByRole("navigation", { name: "Nawigacja główna" })).toBeInTheDocument();
  });

  it("logged in: the top bar holds the brand, the search field, Terminy and the notification bell", async () => {
    mockAuth = { token: "tok", username: "ania" };
    renderPublicPage();

    const bar = screen.getByRole("navigation", { name: "Menu konta" });
    expect(await within(bar).findByRole("button", { name: "Powiadomienia" })).toBeInTheDocument();
    expect(within(bar).getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["/", "/search", "/meetings"]);
    expect(within(bar).getAllByRole("button")).toHaveLength(1);
    expect(notificationsApi.getMyNotifications).toHaveBeenCalled();
  });

  it("the logo is a named link to Start", () => {
    renderPublicPage();

    const bar = screen.getByRole("navigation", { name: "Menu konta" });
    expect(within(bar).getByRole("link", { name: "Gooo — Start" })).toHaveAttribute("href", "/");
  });

  it("logged in: mounts the pending-actions host once, over the page", async () => {
    mockAuth = { token: "tok", username: "guest" };
    vi.mocked(notificationsApi.getMyNotifications).mockResolvedValue([
      {
        id: "5",
        kind: "TERM_CONFIRMATION_NEEDED",
        message: "Czy przekazanie „Pucio” doszło do skutku?",
        link_path: "/ania/group/5/term/9",
        read_at: null,
        created_at: "2026-03-01T10:00:00",
        reservation_id: null,
      },
    ]);
    // An undecided visitor's consent box counts as an open sheet and holds the prompt back.
    seedConsentCookie();
    renderPublicPage();

    expect(await screen.findAllByRole("dialog", { name: "Potwierdź przekazanie" })).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Strona publiczna" })).toBeInTheDocument();
  });

  it("has no footer; an undecided visitor gets the consent box outside the main area", () => {
    renderPublicPage();

    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
    const box = screen.getByRole("region", { name: "Dbamy o Twoją prywatność" });
    expect(screen.getByRole("main")).not.toContainElement(box);
    expect(box).toHaveClass("fixed", "z-30");
  });

  it("a decided visitor gets no consent box", () => {
    seedConsentCookie();
    renderPublicPage();

    expect(screen.queryByRole("region", { name: "Dbamy o Twoją prywatność" })).not.toBeInTheDocument();
  });

  it("the register form links to the Regulamin and the privacy policy under its submit button", () => {
    renderWithRoute(<RegisterForm onSwitchToLogin={() => undefined} />, { url: "/login" });

    const notice = screen.getByText(/Zakładając konto, akceptujesz/);
    expect(notice).toHaveTextContent("Zakładając konto, akceptujesz Regulamin i znasz Politykę prywatności.");
    expect(within(notice).getByRole("link", { name: "Regulamin" })).toHaveAttribute("href", "/regulamin");
    expect(within(notice).getByRole("link", { name: "Politykę prywatności" })).toHaveAttribute("href", "/privacy");
  });
});
