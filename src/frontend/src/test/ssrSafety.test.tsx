// @vitest-environment node
import { ChakraProvider } from "@chakra-ui/react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionFromToken } from "../auth/session";
import type { EventDetailResponse } from "../api/events";
import type { GroupAccessResponse } from "../api/groups";
import type { ItemActionsResponse } from "../api/itemActions";
import type { ItemDetailsResponse } from "../api/items";
import type { PartyProfileResponse } from "../api/ownerItems";
import type { MyOrganizationResponse, PublicOrganizationResponse } from "../api/organizations";
import type { MyProfileResponse } from "../api/people";
import PanelLayout from "../app/(public)/(panel)/layout";
import AdminHomeRoutePage from "../app/admin/page";
import SettingsPage from "../app/(public)/(panel)/settings/page";
import PublicRouteLayout from "../app/(public)/layout";
import PrivacyRoutePage from "../app/(public)/privacy/page";
import CookiesRoutePage from "../app/(public)/cookies/page";
import HelpRoutePage from "../app/(public)/pomoc/page";
import TermsOfServiceRoutePage from "../app/(public)/regulamin/page";
import ResetPasswordRoutePage from "../app/(public)/reset-password/page";
import UnsubscribeRoutePage from "../app/(public)/unsubscribe/page";
import VerifyEmailRoutePage from "../app/(public)/verify-email/page";
import SearchPage from "../app/(public)/search/page";
import { AuthProvider } from "../auth/AuthContext";
import { PublicLayout } from "../components/layout/PublicLayout";
import { PageViewTracker } from "../features/analytics/PageViewTracker";
import { ConsentContext } from "../features/consent/useCookieConsent";
import { LoginPage } from "../features/auth/LoginPage";
import { EmailSettingsView } from "../features/email/EmailSettingsView";
import { AppDataProvider } from "../features/panel/AppDataContext";
import { BlockedPeoplePage } from "../features/messages/BlockedPeoplePage";
import { InboxPage } from "../features/messages/InboxPage";
import { SceneAvatar } from "../features/scenes/SceneAvatar";
import { SceneEditorPage } from "../features/scenes/SceneEditorPage";
import { SceneLibraryView } from "../features/scenes/SceneLibraryView";
import { SceneView } from "../features/scenes/SceneView";
import { itemRouteElement, ownerRouteElement } from "./itemRoute";
import { eventRouteElement } from "./eventRoute";
import { termRouteElement } from "./termRoute";
import { LandingPage } from "../features/landing/LandingPage";
import { PanelGate } from "../features/panel/PanelGate";
import { PublicHostContext } from "../routing/publicHostContext";
import { parsePublicHost } from "../routing/subdomains";
import { CHAT_BLOCKS_KEY } from "../hooks/useChatSafety";
import { CONVERSATIONS_KEY } from "../hooks/useConversations";
import { EVENT_KEY } from "../hooks/useEvent";
import { ITEM_ACTIONS_KEY } from "../hooks/useItemActions";
import { ITEM_DETAILS_KEY } from "../hooks/useItemDetail";
import { MY_ORGANIZATION_KEY } from "../hooks/useMyOrganization";
import { MY_PROFILE_KEY } from "../hooks/useMyProfile";
import { OWNER_ITEMS_KEY } from "../hooks/useOwnerItems";
import { PUBLIC_ORGANIZATION_KEY } from "../hooks/usePublicOrganization";
import { GROUP_ACCESS_KEY } from "../hooks/useTermAccess";
import { system } from "../theme/system";
import { makeItemLocation } from "./fixtures/locations";
import { createTestQueryClient } from "./queryClient";
import { routeElement } from "./renderWithRoute";

vi.mock("../api/server", () => ({
  getEventOnServer: async () => null,
  getPublicCircleOnServer: async () => null,
}));

const EVENT_ID = "ev-1";
const GROUP_ID = "5f0c2a7e-3b1d-4e6a-9c8f-0000000000a5";
const TERM_ID = "1c2d3e4f-5a6b-4c7d-8e9f-0000000000c1";

const EVENT: EventDetailResponse = {
  id: EVENT_ID,
  name: "Piknik w parku",
  description: "Kocyki i lemoniada",
  starts_at: "2026-11-02T14:00:00",
  ends_at: "2026-11-02T18:00:00",
  location: null,
  created_at: "",
  updated_at: "",
  author_slug: "zielony-krag",
  banner_url: null,
  attendee_count: 0,
  is_author: false,
  author_display_name: "Fundacja Zielony Krąg",
  organization: null,
  participants: [],
  is_attending: false,
  has_ended: false,
  open_reservations: null,
};

const ACCESS: GroupAccessResponse = {
  group: {
    id: GROUP_ID,
    name: "Muzyczne Skrzaty",
    organizer_display_name: "Ania Kowalska",
    organizer_slug: "ania",
    organizer_party_id: null,
    visibility: "PUBLIC",
    organization: null,
    term: {
      id: TERM_ID,
      occurs_on: "2026-11-20T17:00:00",
      description: "Zajęcia w parku",
      needed_items: [],
      item_listings: [],
      price: null,
      payment_url: null,
      payment_method: null,
      scene_template_id: null,
      scene: null,
    },
    guardians: [],
  },
  access: {
    is_member: false,
    is_organizer: false,
    can_view_content: true,
    is_attending: false,
    is_active_attendee: false,
    payment_status: null,
    viewer_party_id: null,
  },
};

const ITEM_ID = "it-1";
const ITEM_ADDRESS = "ul. Polna 12, 32-650 Kęty";

const ITEM: ItemDetailsResponse = {
  id: ITEM_ID,
  product_id: "p-1",
  name: "Wózek spacerowy",
  category_id: "c-1",
  category_name: "Wózki",
  condition: "GOOD",
  listing_status: "ACTIVE",
  description: null,
  photos: [],
  product_photo_url: null,
  is_owner: true,
  location_id: "loc-1",
  deleted_at: null,
  status: { code: "AVAILABLE", term_occurs_on: null, due_date: null, counterparty_label: null, personal_pickup: false },
};

const ITEM_ACTIONS: ItemActionsResponse = {
  mode: "GIFT",
  points_price: null,
  is_featured: false,
  visibility: "PUBLIC",
  available: true,
  reservation: null,
  party_reservation: null,
  owner: { party_id: "party-1", display_name: "Ania Kowalska", slug: null, items_total: 1 },
  viewer: "OWN",
  location: makeItemLocation({ formatted_address: ITEM_ADDRESS }),
  contexts: [],
  personal_pickup_available: true,
  pending_proposals: 0,
  proposals: [],
  my_proposal: null,
};

const PARTY_ID = "0b6f3c1e-9a7d-4c2e-8f1a-2d3e4f5a6b7c";

const PARTY_PROFILE: PartyProfileResponse = {
  owner: { party_id: PARTY_ID, display_name: "Ania Kowalska", slug: null },
  organization: null,
  bio: "Oddaję ubranka po córce.",
  page_layout: "BANNER",
  palette_preset: null,
  primary_color: null,
  accent_color: null,
  logo: null,
  avatar: { url: "https://cdn.test/a.webp", thumb_url: "https://cdn.test/a-t.webp" },
  cover: { url: "https://cdn.test/c.webp", thumb_url: "https://cdn.test/c-t.webp" },
  gallery: [{ url: "https://cdn.test/g.webp", thumb_url: "https://cdn.test/g-t.webp" }],
  nearest: null,
  counts: { GIFT: 1, SWAP: 0, POINTS: 0 },
  recent_items: [],
  is_me: true,
};

const MY_PROFILE: MyProfileResponse = {
  id: "profile-1",
  party_id: PARTY_ID,
  account_user_id: "user-1",
  display_name: "Ania Kowalska",
  email: null,
  bio: "Oddaję ubranka po córce.",
  created_at: "",
  updated_at: "",
  is_organizer: false,
  page_layout: "BANNER",
  palette_preset: null,
  primary_color: null,
  accent_color: null,
  media: [],
  email_verified: true,
};

/** An unsigned JWT-shaped token: the server render only decodes its claims. */
const SESSION = `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ sub: "ania@example.com", permissions: [], exp: 4_102_444_800 }))}.signature`;

/** The app's provider stack (with `Providers`' trackers) around one routed page, rendered as on the server. */
function renderOnServer(
  url: string,
  pattern: string,
  page: ReactElement,
  client: QueryClient = createTestQueryClient(),
  token: string | null = null,
): string {
  return renderToString(
    <QueryClientProvider client={client}>
      <ChakraProvider value={system}>
        <AuthProvider initialSession={sessionFromToken(token)}>
          <PageViewTracker />
          {routeElement(page, { url, pattern })}
        </AuthProvider>
      </ChakraProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  // A server render never fetches; any request reaching the network is a bug.
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("fetch during server render"))));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const ORGANIZER_ITEM_ROUTE = await itemRouteElement("/zielony-krag/product/it-1");
const ORGANIZATION_ROUTE = await ownerRouteElement("/zielony-krag");
const PROFILE_ROUTE = await ownerRouteElement(`/${PARTY_ID}`);
const EVENT_ROUTE = await eventRouteElement(`/zielony-krag/event/${EVENT_ID}`);
const TERM_ROUTE = await termRouteElement(`/ania/group/${GROUP_ID}/term/${TERM_ID}`);

describe("SSR safety", () => {
  it("renders the landing page inside PublicLayout and the login page without browser globals", () => {
    expect(typeof window).toBe("undefined");
    const landing = renderOnServer(
      "/",
      "/",
      <PublicLayout>
        <LandingPage />
      </PublicLayout>,
    );
    expect(landing.length).toBeGreaterThan(0);
    expect(landing).not.toContain("Ostatnio oglądane");

    const login = renderOnServer("/login", "/login", <LoginPage />);
    expect(login.length).toBeGreaterThan(0);
  });

  it("renders the page view tracker on the server without a beacon", () => {
    const html = renderOnServer("/search", "/search", <p>Szukaj</p>, createTestQueryClient(), SESSION);
    expect(html).toContain("Szukaj");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("renders the Google slot skeleton on /login with a client ID, without a script or a request", () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_CLIENT_ID", "client-1.apps.googleusercontent.com");
    try {
      const login = renderOnServer("/login", "/login", <LoginPage />);
      expect(login).toContain('aria-hidden="true" class="h-11 w-full max-w-[400px] animate-pulse rounded-full bg-line"');
      expect(login).toContain('role="status"');
      expect(login).toContain("lub emailem");
      expect(login).not.toContain("<script");
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("renders the logged-in PublicLayout chrome with its pending-actions host for a cookie session", () => {
    const html = renderOnServer(
      "/meetings",
      "/meetings",
      <PublicLayout>
        <p>Spotkania</p>
      </PublicLayout>,
      createTestQueryClient(),
      "dummy",
    );
    expect(html).toContain("Spotkania");
  });

  it("renders the anonymous /add tiles with the want form link and without any request", () => {
    const html = renderOnServer("/add", "/add", <PanelGate>{null}</PanelGate>);
    expect(html).toContain("Co dodajesz?");
    expect(html).toContain("/login?returnTo=%2Fadd%2Fwanted");
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    { session: "anonymous", token: null },
    { session: "cookie", token: SESSION },
  ])("renders the $session /search page with the field and tabs inside the global bars", ({ token }) => {
    const html = renderOnServer(
      "/search?q=klocki",
      "/search",
      <PublicRouteLayout>
        <SearchPage />
      </PublicRouteLayout>,
      createTestQueryClient(),
      token,
    );
    expect(html).toContain('type="search"');
    expect(html).toContain('value="klocki"');
    expect(html).toContain('role="tablist"');
    expect(html).toContain("Szukam…");
    expect(html).toContain('aria-label="Kategoria"');
    // The scope control sits in the closed „Filtry” sheet.
    expect(html).not.toContain('role="radiogroup"');
    expect(html).toContain('aria-label="Menu konta"');
    expect(html).toContain('aria-label="Nawigacja główna"');
    expect(html).not.toContain("Szukaj rzeczy i spotkań");
  });

  it.each([
    { session: "anonymous", token: null },
    { session: "cookie", token: SESSION },
  ])("renders the mailed-link pages for a $session visitor without a request", ({ token }) => {
    const pages = [
      { url: "/verify-email?token=v-1", pattern: "/verify-email", page: <VerifyEmailRoutePage />, text: "Sprawdzamy link…" },
      { url: "/reset-password?token=r-1", pattern: "/reset-password", page: <ResetPasswordRoutePage />, text: "Sprawdzamy link…" },
      {
        url: "/unsubscribe?token=1.WANTS.party-1.sig",
        pattern: "/unsubscribe",
        page: <UnsubscribeRoutePage />,
        text: "Wyłącz tę kategorię",
      },
    ];
    for (const { url, pattern, page, text } of pages) {
      const html = renderOnServer(url, pattern, <PublicRouteLayout>{page}</PublicRouteLayout>, createTestQueryClient(), token);
      expect(html, url).toContain(text);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps the /admin home redirect browser-only for a cookie session, without a request", () => {
    const html = renderOnServer("/admin", "/admin", <AdminHomeRoutePage />, createTestQueryClient(), SESSION);
    // Only the providers' global styles: nothing of the page renders on the server.
    expect(html.replace(/<style[^>]*>[^<]*<\/style>/g, "")).toBe("");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("renders /privacy with the consent box for an undecided visitor, without a footer or a request", () => {
    const html = renderOnServer("/privacy", "/privacy", <PublicRouteLayout><PrivacyRoutePage /></PublicRouteLayout>);
    expect(html).toContain("Polityka prywatności");
    expect(html).toContain('role="region"');
    expect(html).toContain("Dbamy o Twoją prywatność");
    expect(html).toContain('href="/cookies"');
    expect(html).not.toContain("<footer");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("renders no consent box on the server once the request carries a choice", () => {
    const html = renderOnServer(
      "/privacy",
      "/privacy",
      <ConsentContext.Provider value="00">
        <PublicRouteLayout>
          <PrivacyRoutePage />
        </PublicRouteLayout>
      </ConsentContext.Provider>,
    );
    expect(html).toContain("Polityka prywatności");
    expect(html).not.toContain("Dbamy o Twoją prywatność");
  });

  it.each([
    ["/pomoc", <HelpRoutePage key="help" />, "Pomoc", "Jak założyć konto?"],
    ["/regulamin", <TermsOfServiceRoutePage key="terms" />, "Regulamin", "14. Zmiany Regulaminu"],
    ["/cookies", <CookiesRoutePage key="cookies" />, "Polityka cookies", "Ustawienia plików cookie"],
  ])("renders %s for a guest on the server without a request", (url, page, title, content) => {
    const html = renderOnServer(url, url, page);
    expect(html).toContain(`>${title}</h1>`);
    expect(html).toContain(content);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("renders the anonymous reset-link request form on /reset-password", () => {
    const html = renderOnServer("/reset-password", "/reset-password", <ResetPasswordRoutePage />);
    expect(html).toContain("Nie pamiętasz hasła?");
    expect(html).toContain('type="email"');
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps /settings browser-only behind the panel layout and server-safe on its own for a cookie session", () => {
    const client = createTestQueryClient();
    client.setQueryData([MY_PROFILE_KEY, "server-session"], MY_PROFILE);

    const panel = renderOnServer(
      "/settings",
      "/settings",
      <PanelLayout>
        <SettingsPage />
      </PanelLayout>,
      client,
      SESSION,
    );
    expect(panel).not.toContain("Powiadomienia e-mail");

    const view = renderOnServer("/settings", "/settings", <EmailSettingsView />, client, SESSION);
    expect(view).toContain("Powiadomienia e-mail");
    expect(view).toContain('href="/account"');
    expect(fetch).not.toHaveBeenCalled();
  });

  it("renders the message archive and the blocked people on their own for a cookie session without a request", () => {
    const client = createTestQueryClient();
    client.setQueryData([...CONVERSATIONS_KEY, "ania@example.com", "archived"], {
      pages: [{ items: [], next_cursor: null, archive_after_days: 90 }],
      pageParams: [null],
    });
    client.setQueryData([CHAT_BLOCKS_KEY, "ania@example.com"], [
      { party_id: PARTY_ID, name: "Jan Nowak", created_at: "2026-12-09T10:00:00" },
    ]);

    const archive = renderOnServer("/messages/archive", "/messages/archive", <InboxPage view="archived" />, client, SESSION);
    expect(archive).toContain("Rozmowy bez nowych wiadomości od 90 dni.");
    expect(archive).toContain('href="/messages"');

    const blocked = renderOnServer("/messages/blocked", "/messages/blocked", <BlockedPeoplePage />, client, SESSION);
    expect(blocked).toContain("Zablokowane osoby");
    expect(blocked).toContain("Jan Nowak");
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    { page: "scene library", url: "/scenes", pattern: "/scenes", element: <SceneLibraryView /> },
    {
      page: "new scene editor",
      url: "/scenes/new",
      pattern: "/scenes/new",
      element: (
        <AppDataProvider>
          <SceneEditorPage />
        </AppDataProvider>
      ),
    },
    {
      page: "scene editor",
      url: `/scenes/${GROUP_ID}`,
      pattern: "/scenes/:id",
      element: (
        <AppDataProvider>
          <SceneEditorPage />
        </AppDataProvider>
      ),
    },
  ])("renders the $page on its own for a cookie session without a request", ({ url, pattern, element }) => {
    const html = renderOnServer(url, pattern, element, createTestQueryClient(), SESSION);

    expect(html.length).toBeGreaterThan(0);
    expect(html).not.toContain("<iframe");
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    { page: "organization page", url: "/zielony-krag", pattern: "/:slug", element: ORGANIZATION_ROUTE, text: null },
    {
      page: "party profile",
      url: `/${PARTY_ID}`,
      pattern: "/:slug",
      element: PROFILE_ROUTE,
      text: null,
    },
    {
      page: "organizer item page",
      url: "/zielony-krag/product/it-1",
      pattern: "/:slug/product/:id",
      element: ORGANIZER_ITEM_ROUTE,
      text: null,
    },
    {
      page: "event page",
      url: `/zielony-krag/event/${EVENT_ID}`,
      pattern: "/:slug/event/:eventId",
      element: EVENT_ROUTE,
      text: "Piknik w parku",
    },
    {
      page: "term page",
      url: `/ania/group/${GROUP_ID}/term/${TERM_ID}`,
      pattern: "/:slug/group/:groupId/term/:termId",
      element: TERM_ROUTE,
      text: "Muzyczne Skrzaty",
    },
  ])("renders the $page in the logged-in chrome for a cookie session", ({ url, pattern, element, text }) => {
    const client = createTestQueryClient();
    client.setQueryData([EVENT_KEY, EVENT_ID], { data: EVENT, forToken: SESSION });
    client.setQueryData([GROUP_ACCESS_KEY, GROUP_ID, TERM_ID], { data: ACCESS, forToken: SESSION });

    const html = renderOnServer(url, pattern, <PublicLayout>{element}</PublicLayout>, client, SESSION);

    expect(html.length).toBeGreaterThan(0);
    if (text !== null) expect(html).toContain(text);
  });

  it("renders the organization page on its own subdomain for a cookie session with host-relative links", () => {
    const html = renderOnServer(
      "/zielony-krag",
      "/:slug",
      <PublicHostContext.Provider value={{ config: parsePublicHost("https://gooo.pl"), currentLabel: "zielony-krag" }}>
        <PublicLayout>{ORGANIZATION_ROUTE}</PublicLayout>
      </PublicHostContext.Provider>,
      createTestQueryClient(),
      SESSION,
    );

    expect(html).toContain('aria-label="Menu konta"');
    expect(html).toContain('href="https://gooo.pl/');
    expect(html).not.toContain('href="/zielony-krag');
    expect(fetch).not.toHaveBeenCalled();
  });

  it("renders the owner's welcome and address on their own subdomain right after founding", () => {
    const organization: PublicOrganizationResponse = {
      slug: "zielony-krag",
      name: "Fundacja Zielony Krąg",
      primary_color: null,
      accent_color: null,
      page_layout: "CLASSIC",
      palette_preset: null,
      description: null,
      logo: null,
      avatar: null,
      cover: null,
      gallery: [],
    };
    const owner: MyOrganizationResponse = {
      id: "org-1",
      party_id: "party-org-1",
      name: organization.name,
      slug: organization.slug,
      primary_color: null,
      accent_color: null,
      page_layout: "CLASSIC",
      palette_preset: null,
      description: null,
      created_at: "2026-12-09T10:00:00Z",
      updated_at: "2026-12-09T10:00:00Z",
      media: [],
    };
    const client = createTestQueryClient();
    client.setQueryData([PUBLIC_ORGANIZATION_KEY, "zielony-krag"], organization);
    // The server render stands in "server-session" for the cookie token it only has the claims of.
    client.setQueryData([MY_ORGANIZATION_KEY, "server-session"], owner);

    const html = renderOnServer(
      "/zielony-krag?welcome=1",
      "/:slug",
      <PublicHostContext.Provider value={{ config: parsePublicHost("https://gooo.pl"), currentLabel: "zielony-krag" }}>
        <PublicLayout>{ORGANIZATION_ROUTE}</PublicLayout>
      </PublicHostContext.Provider>,
      client,
      SESSION,
    );

    expect(html).toContain("Twoja organizacja jest gotowa");
    expect(html).toContain("Adres Twojej strony");
    expect(html).toContain("zielony-krag.gooo.pl");
    expect(html).not.toContain('href="/zielony-krag');
    expect(fetch).not.toHaveBeenCalled();
  });

  it("renders a loaded party profile with its owner's controls for a cookie session", () => {
    const client = createTestQueryClient();
    client.setQueryData([OWNER_ITEMS_KEY, "profile", PARTY_ID, "ania@example.com"], PARTY_PROFILE);
    // The server render stands in "server-session" for the cookie token it only has the claims of.
    client.setQueryData([MY_PROFILE_KEY, "server-session"], MY_PROFILE);

    const profile = renderOnServer(`/${PARTY_ID}`, "/:slug", <PublicLayout>{PROFILE_ROUTE}</PublicLayout>, client, SESSION);
    expect(profile).toContain("Oddaję ubranka po córce.");
    expect(profile).toContain("Zmień design");
    expect(profile).not.toContain("To Twoja strona");
  });

  it("renders a loaded item page with the owner's location card for a cookie session", async () => {
    const client = createTestQueryClient();
    client.setQueryData([ITEM_DETAILS_KEY, ITEM_ID], ITEM);
    client.setQueryData([ITEM_ACTIONS_KEY, ITEM_ID, "ania@example.com"], ITEM_ACTIONS);

    const html = renderOnServer(
      `/party-1/product/${ITEM_ID}`,
      "/:slug/product/:id",
      <PublicLayout>{await itemRouteElement(`/party-1/product/${ITEM_ID}`)}</PublicLayout>,
      client,
      SESSION,
    );

    expect(html).toContain("Lokalizacja przedmiotu");
    expect(html).toContain(ITEM_ADDRESS);
  });

  it("renders a POINTS item page for a logged-in buyer without touching browser globals", async () => {
    const client = createTestQueryClient();
    client.setQueryData([ITEM_DETAILS_KEY, ITEM_ID], { ...ITEM, is_owner: false });
    client.setQueryData([ITEM_ACTIONS_KEY, ITEM_ID, "ania@example.com"], {
      ...ITEM_ACTIONS,
      mode: "POINTS",
      points_price: 60,
      visibility: null,
      viewer: "OTHER",
    } satisfies ItemActionsResponse);

    const html = renderOnServer(
      `/party-1/product/${ITEM_ID}`,
      "/:slug/product/:id",
      <PublicLayout>{await itemRouteElement(`/party-1/product/${ITEM_ID}`)}</PublicLayout>,
      client,
      SESSION,
    );

    expect(html).toContain("Cena");
    expect(html).toContain("Biorę za 60 pkt");
    expect(html).toContain("Spalimy je dopiero, gdy potwierdzisz odbiór.");

    const seller = createTestQueryClient();
    seller.setQueryData([ITEM_DETAILS_KEY, ITEM_ID], {
      ...ITEM,
      status: { ...ITEM.status, code: "RESERVED", counterparty_label: "Ania", personal_pickup: true },
    } satisfies ItemDetailsResponse);
    seller.setQueryData([ITEM_ACTIONS_KEY, ITEM_ID, "ania@example.com"], {
      ...ITEM_ACTIONS,
      mode: "POINTS",
      points_price: 60,
      available: false,
      party_reservation: {
        role: "GIVER",
        reservation_id: "r-1",
        reservation_type: "POINTS",
        personal_pickup: true,
        can_confirm: false,
        can_cancel: true,
        held_points: 50,
      },
    } satisfies ItemActionsResponse);

    const sellerHtml = renderOnServer(
      `/party-1/product/${ITEM_ID}`,
      "/:slug/product/:id",
      <PublicLayout>{await itemRouteElement(`/party-1/product/${ITEM_ID}`)}</PublicLayout>,
      seller,
      SESSION,
    );

    expect(sellerHtml).toContain("Zarezerwowane przez Ania");
    expect(sellerHtml).toContain("50 pkt zablokowane");
    expect(sellerHtml).toContain("Potwierdza tylko kupujący. Możesz anulować — punkty wrócą do Ania.");
    expect(sellerHtml).toContain("Anuluj rezerwację");
    expect(sellerHtml).not.toContain("Potwierdź odbiór");
  });

  it("renders a featured item's „Wyróżnione” pill for a cookie session", async () => {
    const client = createTestQueryClient();
    client.setQueryData([ITEM_DETAILS_KEY, ITEM_ID], { ...ITEM, is_owner: false });
    client.setQueryData([ITEM_ACTIONS_KEY, ITEM_ID, "ania@example.com"], {
      ...ITEM_ACTIONS,
      is_featured: true,
      visibility: null,
      viewer: "OTHER",
    } satisfies ItemActionsResponse);

    const html = renderOnServer(
      `/party-1/product/${ITEM_ID}`,
      "/:slug/product/:id",
      <PublicLayout>{await itemRouteElement(`/party-1/product/${ITEM_ID}`)}</PublicLayout>,
      client,
      SESSION,
    );

    expect(html).toContain("Wyróżnione");
    expect(html).toContain("Chcę oddać");
  });

  it("renders the item page shell while its data is loading", async () => {
    const html = renderOnServer(
      "/ania/product/it-1",
      "/:slug/product/:id",
      await itemRouteElement("/ania/product/it-1"),
    );
    expect(html.length).toBeGreaterThan(0);
  });

  it("renders a loaded event page with an origin-less share link", () => {
    const client = createTestQueryClient();
    client.setQueryData([EVENT_KEY, EVENT_ID], { data: EVENT, forToken: null });
    const html = renderOnServer(
      `/zielony-krag/event/${EVENT_ID}`,
      "/:slug/event/:eventId",
      EVENT_ROUTE,
      client,
    );
    expect(html).toContain("Piknik w parku");
  });

  it("renders a loaded public term page without reading storage", () => {
    const client = createTestQueryClient();
    client.setQueryData([GROUP_ACCESS_KEY, GROUP_ID, TERM_ID], { data: ACCESS, forToken: null });
    const html = renderOnServer(
      `/ania/group/${GROUP_ID}/term/${TERM_ID}`,
      "/:slug/group/:groupId/term/:termId",
      TERM_ROUTE,
      client,
    );
    expect(html).toContain("Muzyczne Skrzaty");
  });

  it("renders a scene stage and scene avatars as centred covers without browser globals", () => {
    const html = renderToString(
      <QueryClientProvider client={createTestQueryClient()}>
        <SceneView
          scene={{
            id: "scene-1",
            name: "Ognisko",
            category: "BASIC",
            organizer_role: "prowadzący",
            layout: { total: 2, rest: 1, seat_size: 4, organizer: [80, 20], rest_point: [140, 180], seats: [[80, 100]] },
            background: { url: "/media/bg/w1600.webp", thumb_url: "/media/bg/w400.webp" },
            background_fit: { zoom: 1.5, x: 0.5, y: 0 },
            avatar: null,
            dark: true,
            is_published: true,
            is_user_scene: false,
          }}
          families={[
            { familyId: "1", name: "Rodzina Nowak" },
            { familyId: "2", name: "Rodzina Moja", isViewer: true },
          ]}
          organizerName="Ania Kowalska"
          activeFamilyId={null}
          onSelectFamily={() => {}}
          onShowAll={() => {}}
        />
        <SceneAvatar
          avatar={{ url: "/media/av/w1600.webp", thumb_url: "/media/av/w400.webp", fit: null }}
          fallbackInitial="O"
        />
        <SceneAvatar avatar={null} fallbackInitial="S" />
      </QueryClientProvider>,
    );
    expect(html).toContain('src="/media/bg/w1600.webp"');
    expect(html).toContain('src="/media/av/w400.webp"');
    expect(html).toContain("object-cover");
    expect(html).toContain('aria-label="Pokaż 1 kolejnych osób"');
    expect(html).toContain(">S<");
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("getQueryClient", () => {
  afterEach(() => {
    vi.resetModules();
  });

  it("returns a new client per server render and one singleton in the browser, keeping the retry policy", async () => {
    const server = await import("../api/queryClient");
    expect(server.getQueryClient()).not.toBe(server.getQueryClient());

    vi.resetModules();
    vi.stubGlobal("window", {});
    const browser = await import("../api/queryClient");
    const { ApiError } = await import("../api/client");
    const client = browser.getQueryClient();
    expect(browser.getQueryClient()).toBe(client);

    const retry = client.getDefaultOptions().queries?.retry;
    if (typeof retry !== "function") throw new Error("retry policy missing");
    expect(retry(0, new ApiError(404, "Not Found", null))).toBe(false);
    expect(retry(0, new Error("network"))).toBe(true);
    expect(retry(2, new Error("network"))).toBe(false);
  });
});
