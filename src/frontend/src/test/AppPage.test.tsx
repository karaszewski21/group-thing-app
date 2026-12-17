import { act, screen, waitFor, within } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import type { ReactNode } from "react";
import { Link, useAppNavigate, useAppPathname, useAppSearch } from "../routing/navigation";
import { getTestLocation, getTestRouter, renderWithRoute } from "./renderWithRoute";
import { PanelPageOutlet } from "./PanelPageOutlet";
import { panelRoutes } from "./panelPages";

import * as peopleApi from "../api/people";
import * as familiesApi from "../api/families";
import * as groupsApi from "../api/groups";
import * as inventoriesApi from "../api/inventories";
import * as productsApi from "../api/products";
import * as termsApi from "../api/terms";
import * as organizationsApi from "../api/organizations";
import * as pledgesApi from "../api/pledges";
import * as notificationsApi from "../api/notifications";
import * as categoriesApi from "../api/categories";
import * as reservationsApi from "../api/reservations";
import * as itemListingPreferencesApi from "../api/itemListingPreferences";
import * as localitiesApi from "../api/localities";
import * as searchApi from "../api/search";
import * as locationsApi from "../api/locations";
import * as eventsApi from "../api/events";
import * as wantsApi from "../api/wants";
import { AppPage } from "../features/panel/AppPage";
import { clearRecentlyViewed } from "../features/home/recentlyViewedStore";
import { emitPendingActionResolved } from "../components/layout/pending/pendingActionResolved";
import { ApiError } from "../api/client";
import { makeLocality, makeLocalitySearchResult, makeLocationRef, makeLocationResponse, makePublicLocation } from "./fixtures/locations";
import { makeWant } from "./fixtures/wants";
import { createQueryWrapper, createTestQueryClient } from "./queryClient";
import { MY_PLAN_KEY } from "../hooks/myPlanKey";
import { BottomNav } from "../components/layout/BottomNav";
import { approxAge, formatApproxAge } from "../utils/age";

vi.mock("../auth/AuthContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../auth/AuthContext")>();
  return {
    ...actual,
    useAuth: vi.fn(() => ({
      token: "test-token",
      username: "guest",
      displayName: "Jan Kowalski",
      permissions: [],
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    })),
  };
});

vi.mock("../api/people", () => ({
  getMyProfile: vi.fn(),
  getProfile: vi.fn(),
  getProfileByParty: vi.fn(),
  getLeadershipsForPerson: vi.fn(),
  updateMyProfile: vi.fn(),
}));

vi.mock("../api/families", () => ({
  getMyFamilies: vi.fn(),
  getMembershipsForFamily: vi.fn(),
  getGuardians: vi.fn(),
  createLightweightMembers: vi.fn(),
  createOwnFamily: vi.fn(),
  renameFamily: vi.fn(),
  removeFamilyMember: vi.fn(),
  updateChildBirthYear: vi.fn(),
}));

vi.mock("../api/groups", () => ({
  createAdditionalMyCircle: vi.fn(),
  deleteGroup: vi.fn(),
  getGroup: vi.fn(),
  getMyAttendances: vi.fn(),
  updateGroup: vi.fn(),
}));

vi.mock("../api/inventories", () => {
  const getMyInventoryItems = vi.fn();
  return {
  getInventories: vi.fn(),
  getInventoryItemBalance: vi.fn(),
  getMyInventoryItems,
  // A plain function, so it survives `vi.resetAllMocks()`: the server's
  // "Moje rzeczy" page over the latest list `getMyInventoryItems` resolved
  // with, read without calling it so call-count assertions and queued
  // `mock*Once` values hold. The panel re-reads the page after every list.
  getMyInventoryItemsPage: async (
    { mode, q }: { mode: string | null; q: string },
    page: number,
    size = 5,
  ) => {
    const settled = getMyInventoryItems.mock.settledResults.filter((r) => r.type === "fulfilled");
    const all: inventoriesApi.MyInventoryItemResponse[] = settled.at(-1)?.value ?? [];
    const matching = all.filter(
      (it) => (mode === null || it.listing_mode === mode) && it.product_name.toLowerCase().includes(q.toLowerCase()),
    );
    return {
      items: matching.slice((page - 1) * size, page * size),
      total: matching.length,
      page,
      size,
      counts: {
        ALL: all.length,
        GIFT: all.filter((it) => it.listing_mode === "GIFT").length,
        SWAP: all.filter((it) => it.listing_mode === "SWAP").length,
      },
    };
  },
  updateInventoryItem: vi.fn(),
  deleteInventoryItem: vi.fn(),
  // MyItemsView.tsx reads this constant directly (not through a function
  // call) to decide whether a tile's mode toggles are locked — the mock
  // factory below replaces the whole module, so the constant must be
  // re-exported here too, not just the mocked functions.
  ACTIVE_LOCK_BALANCE_STATUSES: ["RESERVED", "IN_TRANSIT"],
  };
});

vi.mock("../api/itemListingPreferences", () => ({
  setItemListingPreference: vi.fn(),
}));

vi.mock("../api/products", () => ({
  createProduct: vi.fn(),
  getProductsPage: vi.fn(),
  resolveProduct: vi.fn(),
}));

vi.mock("../api/terms", () => ({
  getMyTerms: vi.fn(),
  getTerm: vi.fn(),
  getNeededItemsForTerms: vi.fn(),
  createTerm: vi.fn(),
  createNeededItem: vi.fn(),
  updateTerm: vi.fn(),
  updateNeededItem: vi.fn(),
  deleteNeededItem: vi.fn(),
}));

// Every group/term form mounts a LocationPicker (`useMyLocations`).
vi.mock("../api/localities", () => ({ searchLocalities: vi.fn() }));
vi.mock("../api/locations", () => ({
  getMyLocations: vi.fn(),
  createLocation: vi.fn(),
  updateLocation: vi.fn(),
  deleteLocation: vi.fn(),
}));

// Plain functions, so they survive `vi.resetAllMocks()`: no published scenes.
vi.mock("../api/scenes", () => ({
  getSceneTemplates: () => Promise.resolve({ templates: [], default_template_id: null }),
  getMeetingAvatar: () => Promise.resolve(null),
  getMyScenes: () => Promise.resolve({ scenes: [], max_scenes: 10 }),
}));
vi.mock("../api/search", () => ({ searchPublic: vi.fn() }));
// A plain function, so it survives `vi.resetAllMocks()`: a USER plan under its group limit.
vi.mock("../api/plans", () => ({
  getMyPlan: () =>
    Promise.resolve({
      plan: "USER",
      name: "Użytkownik",
      limits: { groups: 3, featured: 3, scenes: 3 },
      usage: { groups: 1, featured: 0, scenes: 0 },
      upgrade: { plan: "ORGANIZATION_BASIC", name: "Organizacja Basic", limits: { groups: 10, featured: 5, scenes: 10 } },
    }),
}));

vi.mock("../api/events", () => ({
  createEvent: vi.fn(),
  getMyEvents: vi.fn(),
  getAttendingEvents: vi.fn(),
  getEvent: vi.fn(),
  updateEvent: vi.fn(),
  deleteEvent: vi.fn(),
  uploadEventBanner: vi.fn(),
}));

vi.mock("../api/wants", () => ({
  getMyWants: vi.fn(),
  createWant: vi.fn(),
  getWant: vi.fn(),
  updateWant: vi.fn(),
  extendWant: vi.fn(),
  closeWant: vi.fn(),
  resumeWant: vi.fn(),
  getWantMatches: vi.fn(),
  markWantMatchesSeen: vi.fn(),
  markWantMatchOpened: vi.fn(),
}));

vi.mock("../api/organizations", () => ({
  getMyOrganization: vi.fn(),
  createMyOrganization: vi.fn(),
  getMyOrganizationStats: vi.fn(),
  getAdminOrganizationStats: vi.fn(),
}));

vi.mock("../api/pledges", () => ({
  getMyPledges: vi.fn(),
  withdrawPledge: vi.fn(),
}));

vi.mock("../api/notifications", () => ({
  getMyNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
}));

vi.mock("../api/categories", () => ({
  getCategories: vi.fn(),
}));

// MyItemsView's swap-offer actions — mocked so no real network call happens.
vi.mock("../api/termItemListings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/termItemListings")>()),
  getMyTermItemListings: vi.fn(),
  getBrowseTermItemListings: vi.fn(),
  getMyTakenTermItemListings: vi.fn(),
  acceptSwapProposal: vi.fn(),
  rejectSwapProposal: vi.fn(),
}));

vi.mock("../api/reservations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/reservations")>()),
  getReservation: vi.fn(),
  getMyReservations: vi.fn(),
  confirmTransaction: vi.fn(),
  // Bug #4c: MyItemsView's "Anuluj wymianę" tile fallback button.
  cancelTransaction: vi.fn(),
}));
vi.mock("../api/recentlyViewed", () => ({ getItemsByIds: vi.fn() }));

// jsdom keeps cookies for the whole file: every test starts without viewed items.
beforeEach(() => {
  clearRecentlyViewed();
});

const mockProfile: peopleApi.MyProfileResponse = {
  id: "1",
  party_id: "1",
  account_user_id: "1",
  display_name: "Jan Kowalski",
  email: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  is_organizer: false,
  bio: null,
  page_layout: "BANNER",
  palette_preset: null,
  primary_color: null,
  accent_color: null,
  media: [],
  email_verified: null,
};

const mockOrganizerProfile: peopleApi.MyProfileResponse = {
  ...mockProfile,
  is_organizer: true,
};

const POZNAN = makeLocality({ id: "0969400", name: "Poznań", gmina: "Poznań", powiat: "Poznań", voivodeship: "wielkopolskie" });

/** The caller's saved place, required on every term and event. */
const PLACE = makeLocationResponse({ owner_party_id: "1" });
const PLACE_REF = makeLocationRef({ id: PLACE.id });

/** Fills „Nowy termin”: 1 February 2026 at 17:00 at PLACE (from the „Gdzie?” sheet). */
async function fillTermForm(page: HTMLElement) {
  fireEvent.click(within(page).getByRole("button", { name: /Inna\s*data/ }));
  fireEvent.change(within(page).getByLabelText("Data"), { target: { value: "2026-02-01" } });
  fireEvent.change(within(page).getByLabelText("Godzina"), { target: { value: "17:00" } });
  fireEvent.click(await within(page).findByRole("button", { name: "Wybierz miejsce" }));
  fireEvent.click(within(await screen.findByRole("dialog", { name: "Gdzie?" })).getByRole("button", { name: new RegExp(PLACE.label) }));
  await within(page).findByRole("button", { name: "Zmień miejsce" });
}

const mockInventory: inventoriesApi.InventoryResponse = {
  id: "1",
  owner_user_id: "1",
  inventory_type: "PERSONAL",
  location: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

// Seeded category ids/names (migration 0025_category_reintroduction.py).
const mockCategories: categoriesApi.Category[] = [
  { id: "1", name: "Zabawka", description: null, parent_id: null, sort_order: 1, product_count: 0, size_class: null, created_at: "", updated_at: "" },
  { id: "2", name: "Książka", description: null, parent_id: null, sort_order: 2, product_count: 0, size_class: null, created_at: "", updated_at: "" },
  { id: "3", name: "Gra", description: null, parent_id: null, sort_order: 3, product_count: 0, size_class: null, created_at: "", updated_at: "" },
  { id: "4", name: "Ubranie", description: null, parent_id: null, sort_order: 4, product_count: 0, size_class: null, created_at: "", updated_at: "" },
  { id: "5", name: "Inne", description: null, parent_id: null, sort_order: 5, product_count: 0, size_class: null, created_at: "", updated_at: "" },
];

// Term/Group ids are UUID strings end to end (spec R29) — never coerced.
const GROUP_ID = "5f0c2a7e-3b1d-4e6a-9c8f-0000000000a5";
const OTHER_GROUP_ID = "6a1d3b8f-4c2e-4f7b-8d9a-0000000000a6";
const GROUP_PARTY_ID = "2b7e4c1a-9d3f-4a6b-8e5c-0000000000b2";
const TERM_ID = "1c2d3e4f-5a6b-4c7d-8e9f-0000000000c1";
const LATER_TERM_ID = "7d8e9fa0-b1c2-4d3e-8f4a-0000000000c7";
const ATTENDED_TERM_ID = "3e4f5a6b-7c8d-4e9f-8a0b-0000000000c3";
const OTHER_ATTENDED_TERM_ID = "8f9a0b1c-2d3e-4f4a-8b5c-0000000000c8";
const ENDED_TERM_ID = "9a0b1c2d-3e4f-4a5b-8c6d-0000000000c9";

const mockGroup: groupsApi.GroupResponse = {
  id: GROUP_ID,
  party_id: GROUP_PARTY_ID,
  name: "Nowa grupa",
  description: null,
  organizer_slug: "ania-kowalska",
  scene_template_id: null,
  scene: null,
  visibility: "PUBLIC",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  default_location: null,
  default_capacity: null,
  default_price: null,
  default_payment_url: null,
  default_payment_method: null,
};

// The same group with a default place, which prefills the required term place.
const mockGroupWithPlace: groupsApi.GroupResponse = { ...mockGroup, default_location: PLACE_REF };

// Organizer/circle whose organizer owns no Organization — the backend still
// returns a stable `k-<hash>` pseudo-slug so per-term links always work.
const mockGroupHashSlug: groupsApi.GroupResponse = {
  ...mockGroup,
  organizer_slug: "k-abc123def456",
};

// per-file clipboard stub (jsdom has no navigator.clipboard) — call history is
// wiped by vi.resetAllMocks() in each beforeEach.
const clipboardWriteText = vi.fn();
Object.assign(navigator, { clipboard: { writeText: clipboardWriteText } });

const mockFamily: familiesApi.FamilyOut = {
  id: "10",
  party_id: "99",
  name: "Kowalscy",
  child_count: 0,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const mockAttendances: groupsApi.MyAttendanceResponse[] = [
  {
    attendance_id: "1",
    term_id: ATTENDED_TERM_ID,
    occurs_on: "2026-02-15",
    description: null,
    child_count: 2,
    group_id: GROUP_ID,
    group_name: "Nutki dla starszaków",
    organizer_display_name: "Ania Kowalska",
    organizer_slug: "ania-kowalska",
    location: null,
    capacity: null,
    attendee_count: 1,
    price: null,
    payment_url: null,
    payment_method: null,
    payment_status: "UNPAID",
  },
  {
    attendance_id: "2",
    term_id: OTHER_ATTENDED_TERM_ID,
    occurs_on: "2026-03-01",
    description: null,
    child_count: 1,
    group_id: OTHER_GROUP_ID,
    group_name: "Rytmika",
    organizer_display_name: "Basia Nowak",
    organizer_slug: "basia-nowak",
    location: null,
    capacity: null,
    attendee_count: 1,
    price: null,
    payment_url: null,
    payment_method: null,
    payment_status: "UNPAID",
  },
];

const mockGuardians: familiesApi.GuardianResponse[] = [
  {
    family_membership_id: "1",
    party_id: "1", // matches mockProfile.party_id — "(Ty)"
    user_profile_id: "1",
    display_name: "Jan Kowalski",
    email: null,
    is_primary_contact: true,
    valid_from: "2026-01-01",
    valid_to: null,
    role_type: "GUARDIAN",
    birth_year: null,
  },
  {
    family_membership_id: "2",
    party_id: "2",
    user_profile_id: "2",
    display_name: "Marek Kowalski",
    email: null,
    is_primary_contact: false,
    valid_from: "2026-01-01",
    valid_to: null,
    role_type: "GUARDIAN",
    birth_year: null,
  },
  {
    family_membership_id: "3",
    party_id: "3",
    user_profile_id: "3",
    display_name: "Zosia Kowalska",
    email: null,
    is_primary_contact: false,
    valid_from: "2026-01-01",
    valid_to: null,
    role_type: "CHILD",
    birth_year: 2018,
  },
];

/** Stands in for the public event page: shows where navigation landed,
 * query included (the create flow's `?saved=1`). */
function EventRouteStub() {
  const pathname = useAppPathname();
  const search = useAppSearch();
  return (
    <div>
      <p>Strona wydarzenia</p>
      <p>Adres: {pathname}</p>
      {search && <p>Zapytanie: {search}</p>}
    </div>
  );
}

// The global top bar's Spotkania link (PublicLayout), mirrored next to the
// panel the way BottomNav is.
const HEADER_SPOTKANIA = <Link to="/meetings" aria-label="Spotkania" />;

/** The panel frame with the section page the URL selects, as the panel
 * layout renders it. */
const PANEL = (
  <AppPage>
    <PanelPageOutlet />
  </AppPage>
);

/** The panel's routes (one shared tree) plus the event page, each rendered by `page`. */
function appRoutes(page: (element: ReactNode) => ReactNode): Record<string, ReactNode> {
  return {
    ...panelRoutes(page(PANEL)),
    "/:slug/event/:eventId": page(<EventRouteStub />),
  };
}

function renderPanel(initialEntry = "/", client = createTestQueryClient()) {
  const page = (element: ReactNode) => (
    <>
      {element}
      {HEADER_SPOTKANIA}
      <BottomNav />
    </>
  );
  return renderWithRoute(page(PANEL), {
    url: initialEntry,
    pattern: "/",
    routes: appRoutes(page),
    wrapper: createQueryWrapper(client),
  });
}

// Bug #3 (cache refresh): a bare navigation harness rendered alongside the
// panel routes so a test can drive real router navigation (away from and
// back to the panel) without unmounting the router itself.
function NavigationHarness() {
  const navigate = useAppNavigate();
  return (
    <div>
      <button type="button" onClick={() => navigate("/other")}>
        Wyjdź z panelu
      </button>
      <button type="button" onClick={() => navigate("/")}>
        Wróć do panelu
      </button>
    </div>
  );
}

function renderPanelWithNavigation() {
  const page = (element: ReactNode) => (
    <>
      <NavigationHarness />
      {element}
      {HEADER_SPOTKANIA}
      <BottomNav />
    </>
  );
  return renderWithRoute(page(PANEL), {
    url: "/",
    pattern: "/",
    routes: { ...appRoutes(page), "/other": page(<div>Poza panelem</div>) },
    wrapper: createQueryWrapper(),
  });
}

/** `term` of `group` as a `GET /groups/mine/terms` row. */
function myTermOf(term: termsApi.TermResponse, group: groupsApi.GroupResponse): termsApi.MyTermResponse {
  return {
    id: term.id,
    group_id: term.group_id,
    occurs_on: term.occurs_on,
    description: term.description,
    attendee_count: term.attendee_count,
    child_count: term.child_count,
    price: term.price,
    payment_url: term.payment_url,
    payment_method: term.payment_method,
    location: term.location ?? null,
    capacity: term.capacity ?? null,
    group_name: group.name,
    organizer_slug: group.organizer_slug ?? "krag",
  };
}

/** Serves `led` as the caller's led terms and `member` as their family
 * circles' terms (of `memberGroup`), latest date first like the backend, plus
 * each of them by id. */
function mockTerms(
  led: termsApi.TermResponse[],
  member: termsApi.TermResponse[] = [],
  memberGroup: groupsApi.GroupResponse = mockGroup,
) {
  vi.mocked(termsApi.getMyTerms).mockImplementation(async (role) => {
    const items = (role === "led" ? led.map((t) => myTermOf(t, mockGroup)) : member.map((t) => myTermOf(t, memberGroup))).sort(
      (a, b) => b.occurs_on.localeCompare(a.occurs_on),
    );
    return { items, total: items.length, page: 1, size: 20 };
  });
  vi.mocked(termsApi.getTerm).mockImplementation(async (id) => {
    const found = [...led, ...member].find((t) => t.id === id);
    if (!found) throw new ApiError(404, "Not Found", null);
    return found;
  });
}

function mockGuestDefaults() {
  vi.mocked(categoriesApi.getCategories).mockResolvedValue(mockCategories);
  // Start's HomeFeed browses the search.
  vi.mocked(searchApi.searchPublic).mockResolvedValue({ items: [], total: 0, page: 1, size: 6, other_mode_count: 0 });
  vi.mocked(peopleApi.getMyProfile).mockResolvedValue(mockProfile);
  vi.mocked(peopleApi.getLeadershipsForPerson).mockResolvedValue([]);
  vi.mocked(inventoriesApi.getInventories).mockResolvedValue([mockInventory]);
  vi.mocked(inventoriesApi.getMyInventoryItems).mockResolvedValue([]);
  vi.mocked(familiesApi.getMyFamilies).mockResolvedValue([]);
  vi.mocked(familiesApi.getMembershipsForFamily).mockResolvedValue([]);
  vi.mocked(familiesApi.getGuardians).mockResolvedValue([]);
  mockTerms([]);
  vi.mocked(groupsApi.getMyAttendances).mockResolvedValue([]);
  vi.mocked(organizationsApi.getMyOrganization).mockRejectedValue(new Error("404"));
  vi.mocked(pledgesApi.getMyPledges).mockResolvedValue([]);
  vi.mocked(eventsApi.getMyEvents).mockResolvedValue([]);
  vi.mocked(eventsApi.getAttendingEvents).mockResolvedValue([]);
  vi.mocked(notificationsApi.getMyNotifications).mockResolvedValue([]);
  vi.mocked(locationsApi.getMyLocations).mockResolvedValue([]);
  vi.mocked(wantsApi.getMyWants).mockResolvedValue([]);
}

function mockOrganizerDefaults() {
  vi.mocked(categoriesApi.getCategories).mockResolvedValue(mockCategories);
  // Start's HomeFeed browses the search.
  vi.mocked(searchApi.searchPublic).mockResolvedValue({ items: [], total: 0, page: 1, size: 6, other_mode_count: 0 });
  vi.mocked(peopleApi.getMyProfile).mockResolvedValue(mockOrganizerProfile);
  vi.mocked(peopleApi.getLeadershipsForPerson).mockResolvedValue([
    { id: "1", from_role_id: "1", to_group_id: GROUP_ID, organizer_party_id: "1", valid_from: "2026-01-01", valid_to: null },
  ]);
  vi.mocked(inventoriesApi.getInventories).mockResolvedValue([mockInventory]);
  vi.mocked(inventoriesApi.getMyInventoryItems).mockResolvedValue([]);
  vi.mocked(groupsApi.getGroup).mockResolvedValue(mockGroup);
  mockTerms([]);
  vi.mocked(termsApi.getNeededItemsForTerms).mockResolvedValue([]);
  vi.mocked(familiesApi.getMyFamilies).mockResolvedValue([]);
  vi.mocked(familiesApi.getMembershipsForFamily).mockResolvedValue([]);
  vi.mocked(familiesApi.getGuardians).mockResolvedValue([]);
  vi.mocked(groupsApi.getMyAttendances).mockResolvedValue([]);
  vi.mocked(organizationsApi.getMyOrganization).mockRejectedValue(new Error("404"));
  vi.mocked(pledgesApi.getMyPledges).mockResolvedValue([]);
  vi.mocked(eventsApi.getMyEvents).mockResolvedValue([]);
  vi.mocked(eventsApi.getAttendingEvents).mockResolvedValue([]);
  vi.mocked(notificationsApi.getMyNotifications).mockResolvedValue([]);
  vi.mocked(locationsApi.getMyLocations).mockResolvedValue([]);
  vi.mocked(wantsApi.getMyWants).mockResolvedValue([]);
  vi.mocked(reservationsApi.getMyReservations).mockResolvedValue([]);
}

const TERM_FIXTURE: termsApi.TermResponse = {
  id: TERM_ID, group_id: GROUP_ID, occurs_on: "2026-02-01", description: null, created_at: "", updated_at: "",
  attendee_count: null, child_count: null, price: null, payment_url: null, payment_method: null, scene_template_id: null, scene: null, location: null, capacity: null,
};

/** Follows the Home "Załóż grupę" hint to /groups/new and saves a first group "Nutki". */
async function createFirstGroupFromHint() {
  fireEvent.click(await screen.findByRole("link", { name: "Zacznijmy →" }));
  const page = await screen.findByRole("region", { name: "Nowa grupa" });
  fireEvent.change(within(page).getByLabelText("Nazwa grupy"), { target: { value: "Nutki" } });
  await within(page).findByRole("combobox", { name: "Stałe miejsce spotkań (opcjonalnie)" });

  // The save reloads the panel: from now on the caller leads the new group.
  vi.mocked(peopleApi.getLeadershipsForPerson).mockResolvedValue([
    { id: "1", from_role_id: "1", to_group_id: GROUP_ID, organizer_party_id: "1", valid_from: "2026-01-01", valid_to: null },
  ]);
  vi.mocked(groupsApi.getGroup).mockResolvedValue(mockGroup);
  mockTerms([]);

  fireEvent.click(within(page).getByRole("button", { name: "Dodaj grupę" }));
  await waitFor(() =>
    expect(groupsApi.createAdditionalMyCircle).toHaveBeenCalledWith({
      name: "Nutki",
      visibility: "PRIVATE",
      description: null,
      default_location_id: null,
      default_capacity: null,
      default_price: null,
      default_payment_url: null,
    }),
  );
  expect(await screen.findByText("Dodano grupę")).toBeInTheDocument();
}

describe("AppPage — Załóż grupę (first group)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
  });

  it("the home hint leads to /groups/new; saving a PRIVATE first group lands on Moje grupy with it", async () => {
    mockGuestDefaults();
    vi.mocked(groupsApi.createAdditionalMyCircle).mockResolvedValue(mockGroup);
    renderPanel();

    await createFirstGroupFromHint();

    expect(await screen.findByRole("link", { name: "+ Dodaj grupę" }, { timeout: 3000 })).toBeInTheDocument();
    expect(await screen.findByText("Nowa grupa", { selector: "h3" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows an inline error (not a silent failure) when creating the group rejects", async () => {
    mockGuestDefaults();
    vi.mocked(groupsApi.createAdditionalMyCircle).mockRejectedValue(new Error("network error"));
    renderPanel("/groups/new");

    const page = await screen.findByRole("region", { name: "Nowa grupa" });
    fireEvent.change(within(page).getByLabelText("Nazwa grupy"), { target: { value: "Nutki" } });
    fireEvent.click(within(page).getByRole("button", { name: "Dodaj grupę" }));

    expect(await within(page).findByRole("alert")).toHaveTextContent("Nie udało się dodać grupy");
    expect(within(page).getByLabelText("Nazwa grupy")).toHaveValue("Nutki");
  });

  it("re-reads the plan when creating the group hits the plan limit (409), so the limit hint is current", async () => {
    mockGuestDefaults();
    const limit = "Masz już 3 z 3 grup — to limit planu Użytkownik.";
    vi.mocked(groupsApi.createAdditionalMyCircle).mockRejectedValue(new ApiError(409, "Conflict", { message: limit }));
    const client = createTestQueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    renderPanel("/groups/new", client);

    const form = await screen.findByRole("region", { name: "Nowa grupa" });
    fireEvent.change(within(form).getByLabelText("Nazwa grupy"), { target: { value: "Nutki" } });
    invalidate.mockClear();
    fireEvent.click(within(form).getByRole("button", { name: "Dodaj grupę" }));

    expect(await within(form).findByRole("alert")).toHaveTextContent(limit);
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: [MY_PLAN_KEY] }));
  });

  it("does not re-read the plan when creating the group fails for another reason", async () => {
    mockGuestDefaults();
    vi.mocked(groupsApi.createAdditionalMyCircle).mockRejectedValue(new Error("network error"));
    const client = createTestQueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    renderPanel("/groups/new", client);

    const form = await screen.findByRole("region", { name: "Nowa grupa" });
    fireEvent.change(within(form).getByLabelText("Nazwa grupy"), { target: { value: "Nutki" } });
    invalidate.mockClear();
    fireEvent.click(within(form).getByRole("button", { name: "Dodaj grupę" }));

    expect(await within(form).findByRole("alert")).toHaveTextContent("Nie udało się dodać grupy");
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: [MY_PLAN_KEY] });
  });

  it("the leader-with-zero-terms home hint opens the 1-step FirstTermStepperOrganizer", async () => {
    mockOrganizerDefaults();
    renderPanel();

    fireEvent.click(await screen.findByRole("button", { name: "Dodaj termin →" }));

    const dialog = await screen.findByRole("dialog", { name: "Dodaj pierwszy termin" });
    // 1-step: term fields only, no group-name field
    expect(within(dialog).queryByLabelText("Nazwa grupy")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Dodaj termin" })).toBeInTheDocument();
  });

  it("the stepper's „Utwórz własną scenę” closes the sheet for /scenes/new and reopens it with the draft on coming back", async () => {
    mockOrganizerDefaults();
    const page = (element: ReactNode) => (
      <>
        {element}
        {HEADER_SPOTKANIA}
        <BottomNav />
      </>
    );
    renderWithRoute(page(PANEL), {
      url: "/",
      pattern: "/",
      routes: {
        ...appRoutes(page),
        "/scenes/new": page(
          <AppPage>
            <p>Kreator sceny</p>
          </AppPage>,
        ),
      },
      wrapper: createQueryWrapper(),
    });

    fireEvent.click(await screen.findByRole("button", { name: "Dodaj termin →" }));
    const dialog = await screen.findByRole("dialog", { name: "Dodaj pierwszy termin" });
    fireEvent.change(within(dialog).getByLabelText("Opis (opcjonalnie)"), { target: { value: "Park Sołacki" } });
    fireEvent.click(await within(dialog).findByRole("link", { name: "Utwórz własną scenę" }));

    await waitFor(() => expect(getTestLocation().pathname).toBe("/scenes/new"));
    expect(await screen.findByText("Kreator sceny")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    act(() => getTestRouter().navigate("/"));
    const reopened = await screen.findByRole("dialog", { name: "Dodaj pierwszy termin" });
    expect(within(reopened).getByLabelText("Opis (opcjonalnie)")).toHaveValue("Park Sołacki");
  });
});

describe("AppPage — item add entry point", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('"Moje rzeczy" has no floating "+ Dodaj rzecz" — adding goes through the bottom-nav "+"', async () => {
    mockGuestDefaults();
    renderPanel();

    fireEvent.click(await screen.findByRole("button", { name: "Moje rzeczy" }));
    await screen.findByRole("heading", { name: "Nie masz jeszcze żadnej rzeczy" });

    expect(screen.queryByRole("link", { name: "+ Dodaj rzecz" })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Dodaj rzecz" })).not.toBeInTheDocument();
  });
});

describe("AppPage — home without own items", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
  });

  it("leads with the newest items and nudges to add the first one below them, with reservations left to Konto", async () => {
    mockGuestDefaults();
    vi.mocked(reservationsApi.getMyReservations).mockResolvedValue([
      {
        item_id: "item-9",
        product_name: "Sanki",
        thumb_url: null,
        item_path: "/ola/product/item-9",
        owner_name: "Ola",
        mode: "GIFT",
        status: "PENDING",
        reservation_id: "res-9",
        proposal_id: null,
        context_kind: "PERSONAL",
        context_name: null,
        occurs_at: null,
        reserved_at: "2026-11-08T10:00:00",
        held_points: null,
      },
    ]);
    renderPanel();

    expect(await screen.findByRole("heading", { level: 2, name: "Ostatnio dodane" })).toBeInTheDocument();
    const nudge = await screen.findByRole("region", { name: "Masz coś do oddania?" });
    expect(within(nudge).getByRole("link", { name: "+ Dodaj rzecz" })).toHaveAttribute("href", "/add/product");
    expect(screen.queryByRole("link", { name: /^Zarezerwowane/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Witaj/ })).not.toBeInTheDocument();
  });
});

describe("AppPage — dismissible home hints", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
  });

  it('"Załóż grupę" renders for a user without groups and its dismiss persists across a re-mount', async () => {
    mockGuestDefaults();
    const { unmount } = renderPanel();

    expect(await screen.findByText("Załóż grupę")).toBeInTheDocument();
    expect(
      screen.getByText("Zbierz znajomych lub rodziny i ustal pierwsze spotkanie — bez zakładania organizacji."),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Zamknij: Załóż grupę" }));
    expect(screen.queryByText("Załóż grupę")).not.toBeInTheDocument();
    expect(localStorage.getItem("hint_create_group_dismissed:guest")).toBe("1");

    unmount();
    mockGuestDefaults();
    renderPanel();
    await screen.findByRole("heading", { level: 2, name: "Ostatnio dodane" });
    expect(screen.queryByText("Załóż grupę")).not.toBeInTheDocument();
  });

  it("a hint dismissed by another account in the same browser is still shown to this account", async () => {
    localStorage.setItem("hint_create_group_dismissed:someone-else", "1");
    mockGuestDefaults();
    renderPanel();

    expect(await screen.findByText("Załóż grupę")).toBeInTheDocument();
  });

  it('a leader without an Organization and without terms sees "Stwórz wizytówkę" then "Dodaj swój pierwszy termin", dismissed on their own keys', async () => {
    mockOrganizerDefaults();
    renderPanel();

    await screen.findByText("Stwórz wizytówkę");
    expect(screen.getByText("Publiczna strona z własnym adresem dla Twoich grup.")).toBeInTheDocument();
    expect(screen.queryByText("Załóż grupę")).not.toBeInTheDocument();
    expect(screen.queryByText("Dopracuj stronę organizacji")).not.toBeInTheDocument();
    const html = document.body.innerHTML;
    expect(html.indexOf("Stwórz wizytówkę")).toBeLessThan(html.indexOf("Dodaj swój pierwszy termin"));
    expect(screen.getByRole("link", { name: "Przejdź →" })).toHaveAttribute("href", "/organization");

    fireEvent.click(screen.getByRole("button", { name: "Zamknij: Stwórz wizytówkę" }));
    expect(screen.queryByText("Stwórz wizytówkę")).not.toBeInTheDocument();
    expect(screen.getByText("Dodaj swój pierwszy termin")).toBeInTheDocument();
    expect(localStorage.getItem("hint_create_org_dismissed:guest")).toBe("1");
    expect(localStorage.getItem("hint_org_first_term_dismissed:guest")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Zamknij: Dodaj swój pierwszy termin" }));
    expect(screen.queryByText("Dodaj swój pierwszy termin")).not.toBeInTheDocument();
    expect(localStorage.getItem("hint_org_first_term_dismissed:guest")).toBe("1");
  });

  it("the first-term hint auto-hides once the leader has a term, with no manual dismiss needed", async () => {
    mockOrganizerDefaults();
    mockTerms([TERM_FIXTURE]);
    vi.mocked(groupsApi.getGroup).mockResolvedValue({ ...mockGroup, term_count: 1 });
    renderPanel();

    await screen.findByText("Stwórz wizytówkę");
    expect(screen.queryByText("Ustal pierwsze spotkanie w swojej grupie.")).not.toBeInTheDocument();
  });

  it("with an Organization the leader sees \"Dopracuj stronę organizacji\" linking to Wygląd strony instead", async () => {
    mockOrganizerDefaults();
    vi.mocked(organizationsApi.getMyOrganization).mockResolvedValue({
      id: "1",
      party_id: "1",
      name: "Muzyczne Skrzaty",
      slug: "muzyczne-skrzaty",
      primary_color: null,
      accent_color: null,
      page_layout: "CLASSIC",
      palette_preset: null,
      description: null,
      created_at: "",
      updated_at: "",
      media: [],
    });
    renderPanel();

    const link = await screen.findByRole("link", { name: "Przejdź →" });
    expect(link).toHaveAttribute("href", "/muzyczne-skrzaty?design=1");
    expect(
      screen.getByText("Wybierz układ i kolory swojej strony — zobaczą je odwiedzający."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Stwórz wizytówkę")).not.toBeInTheDocument();
  });

  it('"Załóż grupę" auto-disappears once a group exists (not a manual dismiss)', async () => {
    mockGuestDefaults();
    vi.mocked(groupsApi.createAdditionalMyCircle).mockResolvedValue(mockGroup);
    renderPanel();

    await createFirstGroupFromHint();
    await screen.findByRole("link", { name: "+ Dodaj grupę" }, { timeout: 3000 });
    const nav = screen.getByRole("navigation", { name: "Nawigacja główna" });
    fireEvent.click(within(nav).getByRole("button", { name: "Start" }));

    expect(await screen.findByText("Ustal pierwsze spotkanie w swojej grupie.")).toBeInTheDocument();
    expect(screen.queryByText("Zacznijmy →")).not.toBeInTheDocument();
    expect(localStorage.getItem("hint_create_group_dismissed:guest")).toBeNull();
  });

  it("the first-term hint auto-hides after a term is added via the real 1-step stepper (not just terms mocked directly)", async () => {
    mockOrganizerDefaults();
    vi.mocked(groupsApi.getGroup).mockResolvedValue(mockGroupWithPlace);
    vi.mocked(termsApi.createTerm).mockResolvedValue(TERM_FIXTURE);
    renderPanel();

    expect(await screen.findByText("Ustal pierwsze spotkanie w swojej grupie.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Dodaj termin →" }));

    const dialog = await screen.findByRole("dialog", { name: "Dodaj pierwszy termin" });
    const dateInput = await within(dialog).findByLabelText("Data i godzina");
    fireEvent.change(dateInput, { target: { value: "2026-02-01T17:00" } });

    mockTerms([TERM_FIXTURE]);
    vi.mocked(groupsApi.getGroup).mockResolvedValue({ ...mockGroupWithPlace, term_count: 1 });
    vi.mocked(termsApi.getNeededItemsForTerms).mockResolvedValue([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Dodaj termin" }));

    await waitFor(() => expect(termsApi.createTerm).toHaveBeenCalled());
    fireEvent.click(await within(dialog).findByRole("button", { name: "Gotowe" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await waitFor(() =>
      expect(screen.queryByText("Ustal pierwsze spotkanie w swojej grupie.")).not.toBeInTheDocument(),
    );
    // the "Stwórz wizytówkę" hint is a separate, still-undismissed card — unaffected.
    expect(screen.getByText("Stwórz wizytówkę")).toBeInTheDocument();
  });
});

describe("AppPage — Moje miejsca section", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("/places renders the saved-places view", async () => {
    mockGuestDefaults();
    vi.mocked(locationsApi.getMyLocations).mockResolvedValue([]);
    renderPanel("/places");

    expect(await screen.findByRole("heading", { level: 1, name: "Moje lokalizacje" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Skąd oddajesz rzeczy?" })).toBeInTheDocument();
  });
});

describe("AppPage — scene editor layout", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it.each([
    ["/scenes/new", false],
    ["/scenes/6a1f2e3d-4c5b-4a69-8877-665544332211", false],
    ["/scenes", true],
  ])("%s renders padded: %s", async (url, padded) => {
    mockGuestDefaults();
    renderWithRoute(
      <AppPage>
        <p>Sekcja</p>
      </AppPage>,
      { url, wrapper: createQueryWrapper() },
    );

    const section = await screen.findByText("Sekcja");
    const scroller = section.parentElement as HTMLElement;
    if (padded) {
      expect(scroller).toHaveClass("overflow-y-auto", "px-[18px]");
    } else {
      expect(scroller).not.toHaveClass("overflow-y-auto");
      expect(scroller).toHaveClass("flex", "min-h-0", "flex-1", "flex-col");
    }
  });
});

describe("AppPage — messages layout", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it.each([
    ["/messages/archive", true],
    ["/messages/blocked", true],
    ["/messages/6a1f2e3d-4c5b-4a69-8877-665544332211", false],
  ])("%s renders padded: %s", async (url, padded) => {
    mockGuestDefaults();
    renderWithRoute(
      <AppPage>
        <p>Sekcja</p>
      </AppPage>,
      { url, wrapper: createQueryWrapper() },
    );

    const section = await screen.findByText("Sekcja");
    const parent = section.parentElement as HTMLElement;
    if (padded) {
      expect(parent).toHaveClass("overflow-y-auto", "px-[18px]");
    } else {
      expect(parent).not.toHaveClass("overflow-y-auto");
    }
  });
});

describe("AppPage — Mój dom (family list and its pages)", () => {
  const RETURN_PATH = "/x/group/1/term/2";

  beforeEach(() => {
    vi.resetAllMocks();
  });

  async function openFamily(initialEntry = "/family") {
    mockGuestDefaults();
    vi.mocked(familiesApi.getMyFamilies).mockResolvedValue([mockFamily]);
    vi.mocked(familiesApi.getGuardians).mockResolvedValue(mockGuardians);
    renderPanel(initialEntry);
    await screen.findByRole("link", { name: "Zmień nazwę rodziny" });
  }

  it("/family renders the family in one card with role lines (Ty / Opiekun / Dziecko) and the two add links", async () => {
    await openFamily();

    expect(screen.getByRole("heading", { level: 1, name: "Mój dom" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Kowalscy" })).toBeInTheDocument();
    const members = within(screen.getByRole("list", { name: "Członkowie rodziny" })).getAllByRole("listitem");
    expect(members.map((member) => within(member).getByRole("heading", { level: 3 }).textContent)).toEqual([
      "Jan Kowalski",
      "Marek Kowalski",
      "Zosia Kowalska",
    ]);
    expect(members[0]).toHaveTextContent("Ty · opiekun");
    expect(members[1]).toHaveTextContent("Opiekun");
    expect(members[2]).toHaveTextContent(`Dziecko · rocznik 2018 · ${formatApproxAge(approxAge(2018))}`);
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    // only a child has something to edit (its birth year)
    expect(screen.getByRole("link", { name: "Edytuj członka rodziny Zosia Kowalska" })).toHaveAttribute(
      "href",
      "/family/members/3/edit",
    );
    expect(screen.queryByRole("link", { name: "Edytuj członka rodziny Marek Kowalski" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Usuń członka rodziny Jan Kowalski" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "+ Dziecko" })).toHaveAttribute("href", "/family/members/new?role=CHILD");
    expect(screen.getByRole("link", { name: "+ Opiekun" })).toHaveAttribute("href", "/family/members/new?role=GUARDIAN");
  });

  it("without a family, 'Załóż rodzinę' leads to /family/new, which creates it and returns to the list with returnTo kept", async () => {
    mockGuestDefaults();
    vi.mocked(familiesApi.createOwnFamily).mockResolvedValue(mockFamily);
    renderPanel(`/family?returnTo=${encodeURIComponent(RETURN_PATH)}`);

    expect(await screen.findByRole("heading", { name: "Nie masz jeszcze rodziny" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "‹ Wróć do terminu" })).toHaveAttribute("href", RETURN_PATH);
    fireEvent.click(screen.getByRole("link", { name: "Załóż rodzinę" }));

    const page = await screen.findByRole("region", { name: "Nowa rodzina" });
    const submit = within(page).getByRole("button", { name: "Załóż rodzinę" });
    expect(submit).toBeDisabled();
    fireEvent.change(within(page).getByLabelText("Nazwa rodziny"), { target: { value: "Kowalscy" } });

    vi.mocked(familiesApi.getMyFamilies).mockResolvedValue([mockFamily]);
    vi.mocked(familiesApi.getGuardians).mockResolvedValue(mockGuardians);
    fireEvent.click(submit);

    await waitFor(() => expect(familiesApi.createOwnFamily).toHaveBeenCalledWith("Kowalscy"));
    expect(await screen.findByRole("heading", { level: 2, name: "Kowalscy" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "‹ Wróć do terminu" })).toHaveAttribute("href", RETURN_PATH);
    expect(screen.getByRole("status")).toHaveTextContent("Rodzina utworzona");
  });

  it("the rename page saves the name and goes back; a rejected save stays with an inline alert", async () => {
    vi.mocked(familiesApi.renameFamily)
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValue({ ...mockFamily, name: "Nowakowie" });
    await openFamily();

    fireEvent.click(screen.getByRole("link", { name: "Zmień nazwę rodziny" }));
    const page = await screen.findByRole("region", { name: "Edytuj rodzinę" });
    const input = within(page).getByLabelText("Nazwa rodziny");
    expect(input).toHaveValue("Kowalscy");
    fireEvent.change(input, { target: { value: "Nowakowie" } });
    fireEvent.click(within(page).getByRole("button", { name: "Zapisz" }));

    expect(await within(page).findByRole("alert")).toHaveTextContent(/Nie udało się zmienić nazwy/);

    vi.mocked(familiesApi.getMyFamilies).mockResolvedValue([{ ...mockFamily, name: "Nowakowie" }]);
    fireEvent.click(within(page).getByRole("button", { name: "Zapisz" }));

    await waitFor(() => expect(familiesApi.renameFamily).toHaveBeenLastCalledWith("10", "Nowakowie"));
    expect(await screen.findByRole("heading", { level: 2, name: "Nowakowie" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Edytuj rodzinę" })).not.toBeInTheDocument();
  });

  it("the add-member page shows the birth year only for Dziecko, validates it and sends it only for a CHILD", async () => {
    vi.mocked(familiesApi.createLightweightMembers).mockResolvedValue({ family: mockFamily, guardians: mockGuardians });
    await openFamily();

    fireEvent.click(screen.getByRole("link", { name: "+ Opiekun" }));
    const page = await screen.findByRole("region", { name: "Nowy członek rodziny" });
    expect(within(page).queryByLabelText("Rok urodzenia")).not.toBeInTheDocument();

    fireEvent.change(within(page).getByLabelText("Imię i nazwisko"), { target: { value: "Ola Kowalska" } });
    fireEvent.click(within(page).getByRole("button", { name: "Dziecko" }));
    const year = within(page).getByLabelText("Rok urodzenia");
    fireEvent.change(year, { target: { value: "1890" } });
    expect(within(page).getByRole("alert")).toHaveTextContent(
      `Podaj rok urodzenia z zakresu 1900–${new Date().getFullYear()}`,
    );
    expect(year).toHaveAttribute("aria-invalid", "true");
    expect(within(page).getByRole("button", { name: "Dodaj" })).toBeDisabled();

    // switching to Opiekun hides and clears the year
    fireEvent.click(within(page).getByRole("button", { name: "Opiekun" }));
    expect(within(page).queryByLabelText("Rok urodzenia")).not.toBeInTheDocument();
    fireEvent.click(within(page).getByRole("button", { name: "Dziecko" }));
    expect(within(page).getByLabelText("Rok urodzenia")).toHaveValue("");

    fireEvent.change(within(page).getByLabelText("Rok urodzenia"), { target: { value: "2019" } });
    expect(within(page).getByText(formatApproxAge(approxAge(2019)))).toBeInTheDocument();
    fireEvent.click(within(page).getByRole("button", { name: "Dodaj" }));

    await waitFor(() =>
      expect(familiesApi.createLightweightMembers).toHaveBeenCalledWith([
        { name: "Ola Kowalska", role_type: "CHILD", birth_year: 2019 },
      ]),
    );
    expect(await screen.findByRole("link", { name: "Zmień nazwę rodziny" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Dodano członka rodziny");
  });

  it("„+ Dziecko” opens the add-member page with Dziecko picked and returns to /family without the role", async () => {
    vi.mocked(familiesApi.createLightweightMembers).mockResolvedValue({ family: mockFamily, guardians: mockGuardians });
    await openFamily();

    fireEvent.click(screen.getByRole("link", { name: "+ Dziecko" }));
    const page = await screen.findByRole("region", { name: "Nowy członek rodziny" });
    expect(within(page).getByRole("button", { name: "Dziecko" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(within(page).getByLabelText("Rok urodzenia"), { target: { value: "2020" } });
    fireEvent.change(within(page).getByLabelText("Imię i nazwisko"), { target: { value: "Ola Kowalska" } });
    fireEvent.click(within(page).getByRole("button", { name: "Dodaj" }));

    await waitFor(() =>
      expect(familiesApi.createLightweightMembers).toHaveBeenCalledWith([
        { name: "Ola Kowalska", role_type: "CHILD", birth_year: 2020 },
      ]),
    );
    expect(await screen.findByRole("link", { name: "Zmień nazwę rodziny" })).toBeInTheDocument();
    expect(getTestLocation().search).toBe("");
  });

  it("an add-member server error is shown verbatim and the page stays", async () => {
    vi.mocked(familiesApi.createLightweightMembers).mockRejectedValue(
      new ApiError(400, "Bad Request", { message: "Rok urodzenia można ustawić tylko dziecku" }),
    );
    await openFamily();

    fireEvent.click(screen.getByRole("link", { name: "+ Opiekun" }));
    const page = await screen.findByRole("region", { name: "Nowy członek rodziny" });
    fireEvent.change(within(page).getByLabelText("Imię i nazwisko"), { target: { value: "Ola Kowalska" } });
    fireEvent.click(within(page).getByRole("button", { name: "Dodaj" }));

    expect(await within(page).findByRole("alert")).toHaveTextContent("Rok urodzenia można ustawić tylko dziecku");
  });

  it("the member page edits a child's birth year, toasts and goes back to the list", async () => {
    vi.mocked(familiesApi.updateChildBirthYear).mockResolvedValue(undefined);
    await openFamily();

    fireEvent.click(screen.getByRole("link", { name: "Edytuj członka rodziny Zosia Kowalska" }));
    const page = await screen.findByRole("region", { name: "Edytuj członka rodziny" });
    const input = within(page).getByLabelText("Rok urodzenia");
    expect(input).toHaveValue("2018");
    fireEvent.change(input, { target: { value: String(new Date().getFullYear() + 1) } });
    expect(within(page).getByRole("button", { name: "Zapisz" })).toBeDisabled();
    fireEvent.change(input, { target: { value: "2017" } });
    fireEvent.click(within(page).getByRole("button", { name: "Zapisz" }));

    await waitFor(() => expect(familiesApi.updateChildBirthYear).toHaveBeenCalledWith("10", "3", 2017));
    expect(await screen.findByText("Zapisano rok urodzenia")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Edytuj członka rodziny" })).not.toBeInTheDocument(),
    );
  });

  it("removes a family member and refreshes the list; a rejected removal shows the server message inline", async () => {
    mockGuestDefaults();
    vi.mocked(familiesApi.getMyFamilies).mockResolvedValue([mockFamily]);
    vi.mocked(familiesApi.getGuardians).mockResolvedValueOnce(mockGuardians).mockResolvedValue([mockGuardians[0], mockGuardians[2]]);
    vi.mocked(familiesApi.removeFamilyMember)
      .mockRejectedValueOnce(new ApiError(409, "Conflict", { message: "Nie można usunąć jedynego opiekuna rodziny" }))
      .mockResolvedValue(undefined);
    renderPanel("/family");
    await screen.findByRole("link", { name: "Zmień nazwę rodziny" });

    fireEvent.click(screen.getByRole("button", { name: "Usuń członka rodziny Marek Kowalski" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie można usunąć jedynego opiekuna rodziny");

    fireEvent.click(screen.getByRole("button", { name: "Usuń członka rodziny Marek Kowalski" }));
    await waitFor(() => expect(familiesApi.removeFamilyMember).toHaveBeenLastCalledWith("10", "2"));
    await waitFor(() =>
      expect(screen.queryByText("Marek Kowalski", { selector: "h3" })).not.toBeInTheDocument(),
    );
  });

  it("an unsafe returnTo (//evil.com) renders no return link", async () => {
    await openFamily(`/family?returnTo=${encodeURIComponent("//evil.com")}`);
    expect(screen.queryByRole("link", { name: "‹ Wróć do terminu" })).not.toBeInTheDocument();
  });
});

describe("AppPage — term edit page", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  const term = {
    id: TERM_ID,
    group_id: GROUP_ID,
    occurs_on: "2026-02-01",
    description: "Pierwsze zajęcia",
    created_at: "",
    updated_at: "",
    attendee_count: null,
    child_count: null,
    price: null,
    payment_url: null,
    payment_method: null,
    scene_template_id: null,
    scene: null,
    location: PLACE_REF,
  };

  async function openEditDialog() {
    fireEvent.click(await screen.findByRole("link", { name: "Spotkania" }));
    await screen.findByRole("tabpanel", { name: "Organizujesz" });
    fireEvent.click((await screen.findAllByRole("button", { name: /^Więcej: / }))[0]);
    fireEvent.click(screen.getByRole("link", { name: "Edytuj termin" }));
    return screen.findByRole("region", { name: "Edytuj termin" });
  }

  it("calls updateTerm with only the changed occurs_on field", async () => {
    mockOrganizerDefaults();
    mockTerms([term]);
    vi.mocked(termsApi.getNeededItemsForTerms).mockResolvedValue([]);
    vi.mocked(termsApi.updateTerm).mockResolvedValue({ ...term, occurs_on: "2026-03-09T18:00:00" });
    renderPanel();
    const dialog = await openEditDialog();

    fireEvent.change(within(dialog).getByLabelText("Data i godzina"), { target: { value: "2026-03-09T18:00" } });
    mockTerms([{ ...term, occurs_on: "2026-03-09T18:00:00" }]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Zapisz" }));

    await waitFor(() =>
      expect(termsApi.updateTerm).toHaveBeenCalledWith(TERM_ID, { occurs_on: "2026-03-09T18:00" }),
    );
    // a silent reload runs after the successful save
    await waitFor(() => expect(vi.mocked(peopleApi.getLeadershipsForPerson).mock.calls.length).toBeGreaterThan(1));
  });

  it("shows an inline error and stays on the page when the save is rejected", async () => {
    mockOrganizerDefaults();
    mockTerms([term]);
    vi.mocked(termsApi.getNeededItemsForTerms).mockResolvedValue([]);
    vi.mocked(termsApi.updateTerm).mockRejectedValue(new Error("400"));
    renderPanel();
    const dialog = await openEditDialog();

    fireEvent.change(within(dialog).getByLabelText("Opis"), { target: { value: "Zmieniony opis" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Zapisz" }));

    expect(await within(dialog).findByText(/Nie udało się zapisać zmian terminu/)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Edytuj termin" })).toBeInTheDocument();
  });

  it("goes back to Spotkania without calling updateTerm when nothing changed", async () => {
    mockOrganizerDefaults();
    mockTerms([term]);
    vi.mocked(termsApi.getNeededItemsForTerms).mockResolvedValue([]);
    renderPanel();
    const dialog = await openEditDialog();

    fireEvent.click(within(dialog).getByRole("button", { name: "Zapisz" }));

    expect(termsApi.updateTerm).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Edytuj termin" })).not.toBeInTheDocument(),
    );
  });
});

describe("AppPage — Term/Group ids stay UUID strings (R29)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  const term: termsApi.TermResponse = {
    id: TERM_ID,
    group_id: GROUP_ID,
    occurs_on: "2026-02-01",
    description: null,
    created_at: "",
    updated_at: "",
    attendee_count: null,
    child_count: null,
    price: null,
    payment_url: null,
    payment_method: null,
    scene_template_id: null,
    scene: null,
  };

  it('"Nowy termin" group select keeps the selected group\'s UUID', async () => {
    mockOrganizerDefaults();
    const otherGroup: groupsApi.GroupResponse = { ...mockGroup, id: OTHER_GROUP_ID, name: "Rytmika" };
    vi.mocked(peopleApi.getLeadershipsForPerson).mockResolvedValue([
      { id: "1", from_role_id: "1", to_group_id: GROUP_ID, organizer_party_id: "1", valid_from: "2026-01-01", valid_to: null },
      { id: "2", from_role_id: "1", to_group_id: OTHER_GROUP_ID, organizer_party_id: "1", valid_from: "2026-01-01", valid_to: null },
    ]);
    vi.mocked(groupsApi.getGroup).mockImplementation(async (id) => (id === OTHER_GROUP_ID ? otherGroup : mockGroup));
    vi.mocked(termsApi.createTerm).mockResolvedValue({ ...term, group_id: OTHER_GROUP_ID });
    vi.mocked(locationsApi.getMyLocations).mockResolvedValue([PLACE]);
    renderPanel();

    fireEvent.click(await screen.findByRole("link", { name: "Spotkania" }));
    fireEvent.click(await screen.findByRole("link", { name: "+ Dodaj termin" }));
    const page = await screen.findByRole("region", { name: "Nowy termin" });

    fireEvent.click(await within(page).findByRole("button", { name: /zmień grupę/ }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Dla której grupy?" })).getByRole("button", { name: /Rytmika/ }));
    await fillTermForm(page);
    fireEvent.click(within(page).getByRole("button", { name: "Dodaj termin" }));

    await waitFor(() =>
      expect(termsApi.createTerm).toHaveBeenCalledWith(
        expect.objectContaining({ group_id: OTHER_GROUP_ID, occurs_on: "2026-02-01T17:00", location_id: PLACE.id }),
      ),
    );
  });

  it("getGroup is called with the group's UUID string", async () => {
    mockOrganizerDefaults();
    renderPanel();

    await waitFor(() => expect(groupsApi.getGroup).toHaveBeenCalledWith(GROUP_ID));
  });
});

describe("AppPage — edit group page (name/layout/visibility/default place and capacity)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  async function openEditDialog() {
    fireEvent.click(await screen.findByRole("link", { name: "Spotkania" }));
    fireEvent.click(await screen.findByRole("link", { name: "Moje grupy" }));
    await screen.findByRole("heading", { level: 1, name: "Moje grupy" });
    fireEvent.click(await screen.findByRole("button", { name: "Więcej: Nowa grupa" }));
    fireEvent.click(screen.getByRole("link", { name: "Edytuj grupę Nowa grupa" }));
    await screen.findByRole("region", { name: "Edytuj grupę" });
  }

  it("the tile's pencil opens /groups/:id/edit; no layout icon is left", async () => {
    mockOrganizerDefaults();
    renderPanel("/groups");

    fireEvent.click(await screen.findByRole("button", { name: "Więcej: Nowa grupa" }));
    const pencil = screen.getByRole("link", { name: "Edytuj grupę Nowa grupa" });
    expect(pencil).toHaveAttribute("href", `/groups/${GROUP_ID}/edit`);
    expect(screen.queryByRole("link", { name: /^Zmień układ grupy/ })).not.toBeInTheDocument();
    fireEvent.click(pencil);
    expect(await screen.findByRole("region", { name: "Edytuj grupę" })).toBeInTheDocument();
  });

  it("an id outside the led groups shows a not-found note instead of the form", async () => {
    mockOrganizerDefaults();
    renderPanel("/groups/not-mine/edit");

    expect(await screen.findByText("Nie znaleziono tej grupy wśród grup, które prowadzisz.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Nazwa grupy")).not.toBeInTheDocument();
  });

  it("pre-fills the form from the group's current name", async () => {
    mockOrganizerDefaults();
    renderPanel();
    await openEditDialog();

    expect(screen.getByLabelText("Nazwa grupy")).toHaveValue("Nowa grupa");
    expect(screen.queryByText("Lokalizacja")).not.toBeInTheDocument();
  });

  it("pre-fills the default place and capacity and sends null for both once cleared", async () => {
    const place = makeLocationResponse({
      owner_party_id: "1",
      locality: POZNAN,
      label: "Poznań — ul. Polna 12, Poznań",
      formatted_address: "ul. Polna 12, Poznań",
      source: "MANUAL",
    });
    mockOrganizerDefaults();
    vi.mocked(locationsApi.getMyLocations).mockResolvedValue([place]);
    vi.mocked(groupsApi.getGroup).mockResolvedValue({
      ...mockGroup,
      default_location: makeLocationRef({
        id: place.id,
        locality: place.locality,
        label: place.label,
        formatted_address: place.formatted_address,
      }),
      default_capacity: 12,
    });
    vi.mocked(groupsApi.updateGroup).mockResolvedValue(mockGroup);
    renderPanel();
    await openEditDialog();

    const dialog = screen.getByRole("region", { name: "Edytuj grupę" });
    const placeSelect = await within(dialog).findByRole("combobox", { name: "Stałe miejsce spotkań (opcjonalnie)" });
    expect(placeSelect).toHaveDisplayValue("Poznań — ul. Polna 12, Poznań");
    expect(within(dialog).getByLabelText("Ile miejsc (opcjonalnie)")).toHaveValue("12");

    fireEvent.change(placeSelect, { target: { value: "" } });
    expect(placeSelect).toHaveDisplayValue("Brak stałego miejsca");
    fireEvent.change(within(dialog).getByLabelText("Ile miejsc (opcjonalnie)"), { target: { value: "" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Zapisz" }));

    await waitFor(() =>
      expect(groupsApi.updateGroup).toHaveBeenCalledWith(GROUP_ID, {
        name: "Nowa grupa",
        description: null,
        visibility: "PUBLIC",
        default_location_id: null,
        default_capacity: null,
        default_price: null,
        default_payment_url: null,
        scene_template_id: null,
      }),
    );
  });

  it("saves every field in one updateGroup call and goes back to Moje grupy on success", async () => {
    mockOrganizerDefaults();
    vi.mocked(groupsApi.updateGroup).mockResolvedValue({
      ...mockGroup,
      name: "Nutki",
    });
    renderPanel();
    await openEditDialog();

    fireEvent.change(screen.getByLabelText("Nazwa grupy"), { target: { value: "Nutki" } });
    // The post-save `load({ silent: true })` re-fetches via `getGroup` — only
    // switch its resolved value to the updated name NOW, after the
    // dialog already opened against the original "Nowa grupa" fixture.
    vi.mocked(groupsApi.getGroup).mockResolvedValue({ ...mockGroup, name: "Nutki" });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));

    await waitFor(() =>
      expect(groupsApi.updateGroup).toHaveBeenCalledWith(GROUP_ID, {
        name: "Nutki",
        description: null,
        visibility: "PUBLIC",
        default_location_id: null,
        default_capacity: null,
        default_price: null,
        default_payment_url: null,
        scene_template_id: null,
      }),
    );
    expect(await screen.findByText("Nutki", { selector: "h3" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Edytuj grupę" })).not.toBeInTheDocument();
  });

  it("shows an inline error and stays on the page on a rejected save", async () => {
    mockOrganizerDefaults();
    vi.mocked(groupsApi.updateGroup).mockRejectedValue(new Error("500"));
    renderPanel();
    await openEditDialog();

    fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));

    expect(await screen.findByText(/Nie udało się zapisać zmian/)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Edytuj grupę" })).toBeInTheDocument();
  });
});

describe("AppPage — Spotkania › Biorę udział (attendances)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("renders one tile per attendance with a public-term link (GUEST)", async () => {
    mockGuestDefaults();
    vi.mocked(groupsApi.getMyAttendances).mockResolvedValue(mockAttendances);
    renderPanel("/meetings");
    fireEvent.click(await screen.findByRole("tab", { name: "Biorę udział" }));

    await screen.findByRole("tabpanel", { name: "Biorę udział" });
    const first = await screen.findByRole("link", { name: /Nutki dla starszaków/ });
    expect(first).toHaveAttribute("href", `/ania-kowalska/group/${GROUP_ID}/term/${ATTENDED_TERM_ID}`);
    const second = screen.getByRole("link", { name: /Rytmika/ });
    expect(second).toHaveAttribute("href", `/basia-nowak/group/${OTHER_GROUP_ID}/term/${OTHER_ATTENDED_TERM_ID}`);
  });

  it("renders a dashed empty state and no error when there are no attendances", async () => {
    mockGuestDefaults();
    renderPanel("/meetings");
    fireEvent.click(await screen.findByRole("tab", { name: "Biorę udział" }));

    await screen.findByRole("tabpanel", { name: "Biorę udział" });
    expect(screen.getByText("Nie masz jeszcze żadnych zapisów.")).toBeInTheDocument();
    expect(screen.queryByText(/Nie udało się/)).not.toBeInTheDocument();
  });

  it("renders the empty state and no error when getMyAttendances rejects (load() guard)", async () => {
    mockGuestDefaults();
    vi.mocked(groupsApi.getMyAttendances).mockRejectedValue(new Error("500"));
    renderPanel("/meetings");
    fireEvent.click(await screen.findByRole("tab", { name: "Biorę udział" }));

    expect(await screen.findByRole("tabpanel", { name: "Biorę udział" })).toBeInTheDocument();
    expect(screen.getByText("Nie masz jeszcze żadnych zapisów.")).toBeInTheDocument();
    expect(screen.queryByText(/Nie udało się/)).not.toBeInTheDocument();
  });

  it("the section is present for an ORGANIZER too", async () => {
    mockOrganizerDefaults();
    vi.mocked(groupsApi.getMyAttendances).mockResolvedValue(mockAttendances);
    renderPanel("/meetings");
    fireEvent.click(await screen.findByRole("tab", { name: "Biorę udział" }));

    await screen.findByRole("tabpanel", { name: "Biorę udział" });
    expect(await screen.findByRole("link", { name: /Nutki dla starszaków/ })).toBeInTheDocument();
  });
});

describe("AppPage — Spotkania list links to the public circle page", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("lists led terms and events latest date first and loads the next page when the list end scrolls into view", async () => {
    const observers: { callback: IntersectionObserverCallback; disconnected: boolean }[] = [];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        private readonly entry: { callback: IntersectionObserverCallback; disconnected: boolean };
        constructor(callback: IntersectionObserverCallback) {
          this.entry = { callback, disconnected: false };
          observers.push(this.entry);
        }
        observe() {}
        disconnect() {
          this.entry.disconnected = true;
        }
      },
    );
    const scrollToEnd = () => {
      const live = observers.filter((o) => !o.disconnected);
      act(() => {
        for (const o of live) o.callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
      });
    };
    try {
      mockOrganizerDefaults();
      const led = (id: string, occursOn: string): termsApi.MyTermResponse => ({
        ...myTermOf(TERM_FIXTURE, mockGroup),
        id,
        occurs_on: occursOn,
      });
      vi.mocked(termsApi.getMyTerms).mockImplementation(async (role, page) => {
        if (role !== "led") return { items: [], total: 0, page, size: 20 };
        return page === 1
          ? { items: [led("t-late", "2026-03-20T17:00:00")], total: 2, page: 1, size: 1 }
          : { items: [led("t-early", "2026-01-10T17:00:00")], total: 2, page: 2, size: 1 };
      });
      vi.mocked(eventsApi.getMyEvents).mockResolvedValue([
        {
          id: "ev-mid",
          name: "Piknik w lutym",
          description: null,
          starts_at: "2026-02-10T12:00:00",
          ends_at: null,
          location: null,
          created_at: "2026-01-01T10:00:00",
          updated_at: "2026-01-01T10:00:00",
          author_slug: "maluchy",
        },
      ]);
      vi.mocked(termsApi.getNeededItemsForTerms).mockResolvedValue([]);
      renderPanel("/meetings");

      const panel = await screen.findByRole("tabpanel", { name: "Organizujesz" });
      await waitFor(() => expect(within(panel).getAllByRole("link", { name: new RegExp(mockGroup.name) })).toHaveLength(1));
      expect(within(panel).queryByText("Piknik w lutym")).not.toBeInTheDocument();
      expect(within(panel).queryByText("Ten tydzień")).not.toBeInTheDocument();

      scrollToEnd();

      expect(await within(panel).findByText("Piknik w lutym")).toBeInTheDocument();
      await waitFor(() => expect(within(panel).getAllByRole("link", { name: new RegExp(mockGroup.name) })).toHaveLength(2));
      expect(termsApi.getMyTerms).toHaveBeenCalledWith("led", 2, expect.any(Number));
      const hrefs = within(panel)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href") ?? "")
        .filter((href) => href.includes("/term/") || href.includes("/event/"));
      expect(hrefs.map((href) => href.split("/").pop())).toEqual(["t-late", "ev-mid", "t-early"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("each term row in the Spotkania list is a link (the whole tile) to the per-term public page, not the authenticated one", async () => {
    mockOrganizerDefaults();
    mockTerms([
      { id: TERM_ID, group_id: GROUP_ID, occurs_on: "2026-02-01", description: null, created_at: "", updated_at: "", attendee_count: null, child_count: null, price: null, payment_url: null, payment_method: null, scene_template_id: null, scene: null },
    ]);
    vi.mocked(termsApi.getNeededItemsForTerms).mockResolvedValue([]);
    renderPanel();

    fireEvent.click(await screen.findByRole("link", { name: "Spotkania" }));

    const link = await screen.findByRole("link", { name: new RegExp(`^${mockGroup.name}$`) });
    expect(link).toHaveAttribute("href", `/${mockGroup.organizer_slug}/group/${mockGroup.id}/term/${TERM_ID}`);
  });

  it("GUEST who only RSVP'd (never joined the Circle as a family member) still sees that session in Spotkania", async () => {
    // Regression: an RSVP on the public term page never creates a
    // `Membership` row, so the Circle-membership-based fetch alone
    // (`getMembershipsForFamily` -> `[]` here) must not be the only source
    // — the attendance itself has to surface under "Biorę udział" too.
    mockGuestDefaults();
    vi.mocked(groupsApi.getMyAttendances).mockResolvedValue(mockAttendances);
    renderPanel();

    fireEvent.click(await screen.findByRole("link", { name: "Spotkania" }));
    fireEvent.click(await screen.findByRole("tab", { name: "Biorę udział" }));

    const first = await screen.findByRole("link", { name: /Nutki dla starszaków/ });
    expect(first).toHaveAttribute("href", `/ania-kowalska/group/${GROUP_ID}/term/${ATTENDED_TERM_ID}`);
    const second = screen.getByRole("link", { name: /Rytmika/ });
    expect(second).toHaveAttribute("href", `/basia-nowak/group/${OTHER_GROUP_ID}/term/${OTHER_ATTENDED_TERM_ID}`);
  });

  it("a leader's own RSVP to someone else's group shows under \"Zapisane\", not in the \"Prowadzę\"/\"Terminy\" lists", async () => {
    mockOrganizerDefaults();
    vi.mocked(groupsApi.getMyAttendances).mockResolvedValue(mockAttendances);
    mockTerms([]);
    renderPanel();

    fireEvent.click(await screen.findByRole("link", { name: "Spotkania" }));
    fireEvent.click(await screen.findByRole("link", { name: "Moje grupy" }));

    await screen.findByText("Nowa grupa", { selector: "h3" });
    // Moje grupy lists only the led groups' cards, one „⋯” each.
    expect(screen.getAllByRole("button", { name: /^Więcej: / })).toHaveLength(1);
    expect(screen.queryByText(/Nutki dla starszaków/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Spotkania" }));
    fireEvent.click(await screen.findByRole("tab", { name: "Biorę udział" }));
    const saved = await screen.findByRole("tabpanel", { name: "Biorę udział" });
    expect(within(saved).getAllByRole("link")).toHaveLength(2);
    expect(within(saved).getByRole("link", { name: /Nutki dla starszaków/ })).toHaveAttribute(
      "href",
      `/ania-kowalska/group/${GROUP_ID}/term/${ATTENDED_TERM_ID}`,
    );
  });

  it('a user without groups sees no "+ Dodaj termin" on Spotkania and "+ Załóż grupę" linking to /groups/new on Moje grupy', async () => {
    mockGuestDefaults();
    renderPanel("/meetings");

    expect(await screen.findByText("Brak zaplanowanych spotkań.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "+ Dodaj termin" })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole("tab", { name: "Biorę udział" }));
    expect(await screen.findByText("Nie masz jeszcze żadnych zapisów.")).toBeInTheDocument();

    fireEvent.click(await screen.findByRole("link", { name: "Moje grupy" }));
    expect(
      await screen.findByText("Nie masz jeszcze żadnej grupy. Załóż pierwszą, żeby dodać termin."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "+ Załóż grupę" })).toHaveAttribute("href", "/groups/new");
  });

  it("the attended card shows the place and \"8/10 miejsc\" inside its link, with no nested anchor", async () => {
    mockGuestDefaults();
    vi.mocked(groupsApi.getMyAttendances).mockResolvedValue([
      {
        ...mockAttendances[0],
        location: makePublicLocation({
          locality: POZNAN,
          label: "Poznań — ul. Długa 3, Poznań",
          formatted_address: "ul. Długa 3, Poznań",
          google_place_id: "place-1",
          lat: 52.4,
          lng: 16.9,
        }),
        capacity: 10,
        attendee_count: 8,
      },
    ]);
    renderPanel("/meetings");
    fireEvent.click(await screen.findByRole("tab", { name: "Biorę udział" }));

    const card = await screen.findByRole("link", { name: /Nutki dla starszaków/ });
    expect(within(card).getByText("Poznań")).toBeInTheDocument();
    expect(within(card).getByText("ul. Długa 3, Poznań")).toBeInTheDocument();
    expect(within(card).getByText("8/10 miejsc")).toBeInTheDocument();
    expect(card.querySelector("a")).toBeNull();
  });
});

describe("AppPage — family member circles (both contexts)", () => {
  const MEMBER_TERM_ID = "4f5a6b7c-8d9e-4f0a-8b1c-0000000000c4";
  const memberGroup: groupsApi.GroupResponse = { ...mockGroup, id: OTHER_GROUP_ID, name: "Rowerki", organizer_slug: "basia-nowak" };
  const membership = {
    id: "m-1",
    from_role_id: "1",
    to_group_id: OTHER_GROUP_ID,
    member_party_id: "99",
    valid_from: "2026-01-01",
    valid_to: null,
  };
  const memberTerm = (id: string, occursOn: string): termsApi.TermResponse => ({
    ...TERM_FIXTURE,
    id,
    group_id: OTHER_GROUP_ID,
    occurs_on: occursOn,
    capacity: 10,
  });

  // Home lists only upcoming terms: "today" is pinned before the fixtures.
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-15T08:00:00") });
    localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function mockMemberCircle(terms: termsApi.TermResponse[]) {
    vi.mocked(familiesApi.getMyFamilies).mockResolvedValue([mockFamily]);
    vi.mocked(familiesApi.getMembershipsForFamily).mockResolvedValue([membership]);
    vi.mocked(groupsApi.getGroup).mockImplementation(async (id) => (id === OTHER_GROUP_ID ? memberGroup : mockGroup));
    mockTerms([], terms, memberGroup);
    vi.mocked(termsApi.getNeededItemsForTerms).mockResolvedValue([]);
  }

  it("a membership-only term (no RSVP) shows under \"Zapisane\" with its \"10 miejsc\" pill", async () => {
    mockGuestDefaults();
    mockMemberCircle([memberTerm(MEMBER_TERM_ID, "2026-02-10T10:00:00")]);
    renderPanel("/meetings");
    fireEvent.click(await screen.findByRole("tab", { name: "Biorę udział" }));

    const saved = await screen.findByRole("tabpanel", { name: "Biorę udział" });
    const card = await within(saved).findByRole("link", { name: /Rowerki/ });
    expect(card).toHaveAttribute("href", `/basia-nowak/group/${OTHER_GROUP_ID}/term/${MEMBER_TERM_ID}`);
    expect(within(card).getByText("10 miejsc")).toBeInTheDocument();
    expect(within(saved).getAllByRole("link")).toHaveLength(1);
  });

  it("a term both RSVPed and membership-visible renders once, as the attended card", async () => {
    mockGuestDefaults();
    mockMemberCircle([memberTerm(MEMBER_TERM_ID, "2026-02-10T10:00:00")]);
    vi.mocked(groupsApi.getMyAttendances).mockResolvedValue([
      {
        ...mockAttendances[1],
        term_id: MEMBER_TERM_ID,
        occurs_on: "2026-02-10T10:00:00",
        group_name: "Rowerki",
        capacity: 10,
        attendee_count: 4,
      },
    ]);
    renderPanel("/meetings");
    fireEvent.click(await screen.findByRole("tab", { name: "Biorę udział" }));

    const saved = await screen.findByRole("tabpanel", { name: "Biorę udział" });
    await within(saved).findByText("4/10 miejsc");
    expect(within(saved).getAllByRole("link", { name: /Rowerki/ })).toHaveLength(1);
    expect(within(saved).queryByText("10 miejsc")).not.toBeInTheDocument();
  });

  it('a leader whose family also belongs to a circle sees both "Prowadzę" and that circle\'s term under "Zapisane"', async () => {
    mockOrganizerDefaults();
    mockMemberCircle([memberTerm(MEMBER_TERM_ID, "2026-02-10T10:00:00")]);
    renderPanel("/groups");

    expect(await screen.findByText("Nowa grupa", { selector: "h3" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Spotkania" }));
    await screen.findByRole("tabpanel", { name: "Organizujesz" });
    await waitFor(() => expect(termsApi.getMyTerms).toHaveBeenCalledWith("led", 1, expect.any(Number)));
    expect(termsApi.getMyTerms).not.toHaveBeenCalledWith("member", expect.anything(), expect.anything());
    fireEvent.click(await screen.findByRole("tab", { name: "Biorę udział" }));
    const saved = await screen.findByRole("tabpanel", { name: "Biorę udział" });
    expect(await within(saved).findByRole("link", { name: /Rowerki/ })).toBeInTheDocument();
    expect(termsApi.getMyTerms).toHaveBeenCalledWith("member", 1, expect.any(Number));
  });
});

describe("AppPage — organizer term card signup chip", () => {
  const chipName = /^Zapisani na termin:/;

  // Home lists only upcoming terms: "today" is pinned before the 2026-02-01
  // fixture. Only `Date` is faked; timers stay real.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-15T08:00:00") });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function mockOrganizerTerm(attendeeCount: number | null, childCount: number | null) {
    mockOrganizerDefaults();
    mockTerms([
      {
        id: TERM_ID, group_id: GROUP_ID, occurs_on: "2026-02-01", description: null, created_at: "", updated_at: "",
        attendee_count: attendeeCount, child_count: childCount, price: null, payment_url: null, payment_method: null, scene_template_id: null, scene: null,
      },
    ]);
    vi.mocked(termsApi.getNeededItemsForTerms).mockResolvedValue([]);
  }

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("organizer card shows signup chip linking to attendees page", async () => {
    mockOrganizerTerm(5, 8);
    renderPanel("/meetings");

    const chip = await screen.findByRole("link", { name: chipName });
    expect(chip).toHaveTextContent("5 zapisów · 8 dzieci");
    expect(chip).toHaveAccessibleName("Zapisani na termin: 5 zapisów, 8 dzieci");
    expect(chip).toHaveAttribute("href", `/terms/${TERM_ID}/attendees`);
  });

  it("organizer card chip uses Polish plural forms (2 zapisy · 1 dziecko)", async () => {
    mockOrganizerTerm(2, 1);
    renderPanel("/meetings");

    const chip = await screen.findByRole("link", { name: chipName });
    expect(chip).toHaveTextContent("2 zapisy · 1 dziecko");
  });

  it('organizer card shows "Brak zapisów" for zero attendees', async () => {
    mockOrganizerTerm(0, 0);
    renderPanel("/meetings");

    const chip = await screen.findByRole("link", { name: chipName });
    expect(chip).toHaveTextContent("Brak zapisów");
    expect(chip).not.toHaveTextContent("dzieci");
    expect(chip).toHaveAttribute("href", `/terms/${TERM_ID}/attendees`);
  });

  it("no chip when counts are null", async () => {
    mockOrganizerTerm(null, null);
    renderPanel();

    fireEvent.click(await screen.findByRole("link", { name: "Spotkania" }));
    await screen.findByRole("link", { name: new RegExp(`^${mockGroup.name}$`) });
    expect(screen.queryByRole("link", { name: chipName })).not.toBeInTheDocument();
    expect(screen.queryByText("Brak zapisów")).not.toBeInTheDocument();
  });
});

describe("AppPage — per-term public links & copy-link button", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("organizer with no Organization — 'Terminy' row still links to the per-term public page via the hash slug", async () => {
    mockOrganizerDefaults();
    vi.mocked(groupsApi.getGroup).mockResolvedValue(mockGroupHashSlug);
    const term: termsApi.TermResponse = {
      id: TERM_ID, group_id: GROUP_ID, occurs_on: "2026-02-01", description: null, created_at: "", updated_at: "", attendee_count: null, child_count: null, price: null, payment_url: null, payment_method: null, scene_template_id: null, scene: null,
    };
    mockTerms([term]);
    // The card's link takes the slug from the `/groups/mine/terms` row.
    vi.mocked(termsApi.getMyTerms).mockImplementation(async (role) => {
      const items = role === "led" ? [myTermOf(term, mockGroupHashSlug)] : [];
      return { items, total: items.length, page: 1, size: 20 };
    });
    vi.mocked(termsApi.getNeededItemsForTerms).mockResolvedValue([]);
    renderPanel();

    fireEvent.click(await screen.findByRole("link", { name: "Spotkania" }));

    const link = await screen.findByRole("link", { name: new RegExp(`^${mockGroup.name}$`) });
    expect(link).toHaveAttribute("href", `/${mockGroupHashSlug.organizer_slug}/group/${mockGroup.id}/term/${TERM_ID}`);
  });

  it("organizer term tile marks a claimed needed item with a checkmark", async () => {
    mockOrganizerDefaults();
    mockTerms([
      { id: TERM_ID, group_id: GROUP_ID, occurs_on: "2026-02-01", description: null, created_at: "", updated_at: "", attendee_count: null, child_count: null, price: null, payment_url: null, payment_method: null, scene_template_id: null, scene: null },
    ]);
    vi.mocked(termsApi.getNeededItemsForTerms).mockResolvedValue([
      {
        id: "1", term_id: TERM_ID, name: "Bębenek", description: null, claimed: true, created_at: "", updated_at: "",
      },
      {
        id: "2", term_id: TERM_ID, name: "Koc", description: null, claimed: false, created_at: "", updated_at: "",
      },
    ]);
    renderPanel();

    fireEvent.click(await screen.findByRole("link", { name: "Spotkania" }));

    expect(await screen.findByText("✓ Bębenek")).toBeInTheDocument();
    expect(screen.getByText("Koc")).toBeInTheDocument();
    expect(termsApi.getNeededItemsForTerms).toHaveBeenCalledTimes(1);
    expect(termsApi.getNeededItemsForTerms).toHaveBeenCalledWith([TERM_ID]);
  });

  it("copy-link button on an organizer 'Terminy' row writes the absolute per-term URL and toasts", async () => {
    mockOrganizerDefaults();
    mockTerms([
      { id: TERM_ID, group_id: GROUP_ID, occurs_on: "2026-02-01", description: null, created_at: "", updated_at: "", attendee_count: null, child_count: null, price: null, payment_url: null, payment_method: null, scene_template_id: null, scene: null },
    ]);
    vi.mocked(termsApi.getNeededItemsForTerms).mockResolvedValue([]);
    renderPanel();

    fireEvent.click(await screen.findByRole("link", { name: "Spotkania" }));

    fireEvent.click(await screen.findByRole("button", { name: /^Więcej: / }));
    const copyBtn = screen.getByRole("button", { name: "Kopiuj link do terminu" });
    expect(copyBtn).not.toBeDisabled();
    fireEvent.click(copyBtn);

    expect(clipboardWriteText).toHaveBeenCalledWith(
      `${window.location.origin}/${mockGroup.organizer_slug}/group/${mockGroup.id}/term/${TERM_ID}`,
    );
    expect(await screen.findByText("Skopiowano link")).toBeInTheDocument();
  });

  it("'Dodaj termin' adds things to bring inline, under „Na stronie terminu”", async () => {
    mockOrganizerDefaults();
    mockTerms([]);
    vi.mocked(termsApi.getNeededItemsForTerms).mockResolvedValue([]);
    renderPanel();

    fireEvent.click(await screen.findByRole("link", { name: "Spotkania" }));
    fireEvent.click(await screen.findByRole("link", { name: "+ Dodaj termin" }));

    const page = await screen.findByRole("region", { name: "Nowy termin" });
    const extras = within(page).getByRole("region", { name: "Na stronie terminu" });
    const input = within(extras).getByRole("textbox", { name: "Nowa rzecz do przyniesienia" });
    const add = within(extras).getByRole("button", { name: "Dodaj" });
    expect(add).toHaveAttribute("aria-disabled", "true");

    fireEvent.change(input, { target: { value: "Termos" } });
    expect(add).not.toHaveAttribute("aria-disabled");
    fireEvent.click(add);
    expect(within(extras).getByRole("list", { name: "Co trzeba przynieść?" })).toHaveTextContent("Termos");
    expect(input).toHaveValue("");
  });

  it("organizer first-term stepper done-screen CTA deep-links to the just-created term using the circle's slug", async () => {
    mockOrganizerDefaults();
    vi.mocked(groupsApi.getGroup).mockResolvedValue(mockGroupWithPlace);
    vi.mocked(termsApi.createTerm).mockResolvedValue({
      id: LATER_TERM_ID, group_id: GROUP_ID, occurs_on: "2026-02-01", description: null, created_at: "", updated_at: "",
      attendee_count: null, child_count: null, price: null, payment_url: null, payment_method: null, scene_template_id: null, scene: null,
    });
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Dodaj termin →" }));

    const dialog = await screen.findByRole("dialog", { name: "Dodaj pierwszy termin" });
    fireEvent.change(await within(dialog).findByLabelText("Data i godzina"), { target: { value: "2026-02-01T17:00" } });

    mockTerms([
      { id: LATER_TERM_ID, group_id: GROUP_ID, occurs_on: "2026-02-01", description: null, created_at: "", updated_at: "", attendee_count: null, child_count: null, price: null, payment_url: null, payment_method: null, scene_template_id: null, scene: null },
    ]);
    vi.mocked(termsApi.getNeededItemsForTerms).mockResolvedValue([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Dodaj termin" }));

    const publicLink = await within(dialog).findByRole("link", { name: /Przejdź do publicznej strony/ });
    expect(publicLink).toHaveAttribute("href", `/${mockGroup.organizer_slug}/group/${GROUP_ID}/term/${LATER_TERM_ID}`);
  });
});

describe("AppPage — needed item sub-CRUD (in the term dialog)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  const term = {
    id: TERM_ID,
    group_id: GROUP_ID,
    occurs_on: "2026-02-01",
    description: "Zajęcia",
    created_at: "",
    updated_at: "",
    attendee_count: null,
    child_count: null,
    price: null,
    payment_url: null,
    payment_method: null,
    scene_template_id: null,
    scene: null,
    location: PLACE_REF,
  };
  const neededItem = {
    id: "11",
    term_id: TERM_ID,
    name: "Bębenek",
    description: "mały",
    claimed: false,
    created_at: "",
    updated_at: "",
  };

  function mockTermWithNeeded() {
    mockOrganizerDefaults();
    mockTerms([term]);
    vi.mocked(termsApi.getNeededItemsForTerms).mockResolvedValue([neededItem]);
  }

  async function openEditDialog() {
    renderPanel();
    fireEvent.click(await screen.findByRole("link", { name: "Spotkania" }));
    fireEvent.click((await screen.findAllByRole("button", { name: /^Więcej: / }))[0]);
    fireEvent.click(screen.getByRole("link", { name: "Edytuj termin" }));
    return screen.findByRole("region", { name: "Edytuj termin" });
  }

  it("adds a needed item via the dialog add row by name only (no resolveProduct)", async () => {
    mockTermWithNeeded();
    vi.mocked(termsApi.createNeededItem).mockResolvedValue({
      id: "12", term_id: TERM_ID, name: "Mata", description: "Koc", claimed: false, created_at: "", updated_at: "",
    });
    const dialog = await openEditDialog();

    fireEvent.click(within(dialog).getByRole("button", { name: "Dodaj potrzebną rzecz" }));
    fireEvent.change(within(dialog).getByLabelText("Nazwa nowej rzeczy"), { target: { value: "Mata" } });
    fireEvent.change(within(dialog).getByLabelText("Doprecyzowanie nowej rzeczy"), { target: { value: "Koc" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Dodaj" }));

    await waitFor(() =>
      expect(termsApi.createNeededItem).toHaveBeenCalledWith({
        term_id: TERM_ID, name: "Mata", description: "Koc",
      }),
    );
    expect(productsApi.resolveProduct).not.toHaveBeenCalled();
  });

  it("edits a needed item's description only via the dialog (no resolveProduct)", async () => {
    mockTermWithNeeded();
    vi.mocked(termsApi.updateNeededItem).mockResolvedValue({ ...neededItem, description: "duży" });
    const dialog = await openEditDialog();

    fireEvent.click(within(dialog).getByRole("button", { name: "Edytuj potrzebną rzecz" }));
    fireEvent.change(within(dialog).getByLabelText("Doprecyzowanie rzeczy"), { target: { value: "duży" } });
    const row = within(dialog).getByRole("listitem");
    fireEvent.click(within(row).getByRole("button", { name: "Zapisz" }));

    await waitFor(() =>
      expect(termsApi.updateNeededItem).toHaveBeenCalledWith("11", { description: "duży" }),
    );
    expect(productsApi.resolveProduct).not.toHaveBeenCalled();
  });

  it("deletes a needed item via the dialog (await-then-refresh)", async () => {
    mockTermWithNeeded();
    vi.mocked(termsApi.deleteNeededItem).mockResolvedValue(undefined);
    const dialog = await openEditDialog();

    fireEvent.click(within(dialog).getByRole("button", { name: "Usuń potrzebną rzecz" }));

    await waitFor(() => expect(termsApi.deleteNeededItem).toHaveBeenCalledWith("11"));
  });

  it("keeps the row and shows an inline message when delete returns 409", async () => {
    mockTermWithNeeded();
    vi.mocked(termsApi.deleteNeededItem).mockRejectedValue(Object.assign(new Error("409"), { status: 409 }));
    const dialog = await openEditDialog();

    expect(within(dialog).getByText(/Bębenek/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Usuń potrzebną rzecz" }));

    expect(await within(dialog).findByText(/Nie udało się usunąć/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Bębenek/)).toBeInTheDocument();
  });
});

describe("AppPage — inventory item edit/delete", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  const invItem: inventoriesApi.MyInventoryItemResponse = {
    id: "21",
    inventory_id: "1",
    owner_inventory_id: "1",
    product_id: "7",
    product_name: "Rowerek",
    condition: "GOOD" as const,
    added_at: "",
    created_at: "",
    updated_at: "",
    listing_mode: null,
    listing_visibility: null,
    points_price: null,
    is_featured: false,
    listing_status: "DRAFT" as const,
    location_id: null,
    points_value: null,
    photos_moderation_pending: false,
    balance_status: "AVAILABLE",
    reservation_id: null,
    pending_proposals: 0,
  };

  function mockItems() {
    mockGuestDefaults();
    vi.mocked(inventoriesApi.getMyInventoryItems).mockResolvedValue([invItem]);
  }

  it("seeds each item's mode toggle from its listing_mode in 'Moje rzeczy'", async () => {
    mockGuestDefaults();
    vi.mocked(inventoriesApi.getMyInventoryItems).mockResolvedValue([
      { ...invItem, listing_mode: "GIFT", listing_status: "ACTIVE" },
    ]);
    renderPanel();

    fireEvent.click(await screen.findByRole("button", { name: "Moje rzeczy" }));
    fireEvent.click(await screen.findByRole("button", { name: "Ustawienia rzeczy Rowerek" }));

    expect(screen.getByRole("button", { name: "Oddam" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Zamienię" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("optimistically deletes an item and restores it on a 409", async () => {
    mockItems();
    vi.mocked(inventoriesApi.deleteInventoryItem).mockRejectedValue(
      Object.assign(new Error("409"), { status: 409 }),
    );
    renderPanel();

    fireEvent.click(await screen.findByRole("button", { name: "Moje rzeczy" }));
    expect(await screen.findByText("Rowerek")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ustawienia rzeczy Rowerek" }));
    fireEvent.click(screen.getByRole("button", { name: "Usuń rzecz" }));

    expect(screen.getByRole("status")).toHaveTextContent("Usunięto");
    expect(await screen.findByText(/Nie udało się usunąć/)).toBeInTheDocument();
    expect(screen.getByText("Rowerek")).toBeInTheDocument();
  });
});

describe("AppPage — mode toggle errors and photo-moderation poll", () => {
  const MODERATION_409 =
    "Nie można wystawić tej rzeczy — jej zdjęcia czekają na moderację. Tryb oddam/zamienię włączysz po ich zatwierdzeniu.";

  const modItem: inventoriesApi.MyInventoryItemResponse = {
    id: "70",
    inventory_id: "1",
    owner_inventory_id: "1",
    product_id: "11",
    product_name: "Namiot",
    condition: "GOOD" as const,
    added_at: "",
    created_at: "",
    updated_at: "",
    listing_mode: null,
    listing_visibility: null,
    points_price: null,
    is_featured: false,
    listing_status: "DRAFT" as const,
    location_id: null,
    points_value: null,
    photos_moderation_pending: false,
    balance_status: "AVAILABLE",
    reservation_id: null,
    pending_proposals: 0,
  };

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(inventoriesApi.getInventoryItemBalance).mockResolvedValue({
      id: "1",
      item_id: modItem.id,
      status: "AVAILABLE",
      reserved_at: null,
      due_date: null,
      reservation_id: null,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    // Drop the per-test `visibilityState` override (falls back to jsdom's).
    Reflect.deleteProperty(document, "visibilityState");
  });

  it("409 on setItemMode → toast shows server message verbatim and getMyInventoryItems re-fetched", async () => {
    mockGuestDefaults();
    vi.mocked(inventoriesApi.getMyInventoryItems).mockResolvedValue([modItem]);
    vi.mocked(itemListingPreferencesApi.setItemListingPreference).mockRejectedValue(
      new ApiError(409, "Conflict", { message: MODERATION_409 }),
    );
    renderPanel("/items");

    fireEvent.click(await screen.findByRole("button", { name: "Ustawienia rzeczy Namiot" }));
    fireEvent.click(screen.getByRole("button", { name: "Oddam" }));

    expect(await screen.findByRole("status")).toHaveTextContent(MODERATION_409);
    await waitFor(() => expect(inventoriesApi.getMyInventoryItems).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("button", { name: "Oddam" })).toHaveAttribute("aria-pressed", "false");
  });

  it("network error → fallback toast text", async () => {
    mockGuestDefaults();
    vi.mocked(inventoriesApi.getMyInventoryItems).mockResolvedValue([modItem]);
    vi.mocked(itemListingPreferencesApi.setItemListingPreference).mockRejectedValue(
      new TypeError("Failed to fetch"),
    );
    renderPanel("/items");

    fireEvent.click(await screen.findByRole("button", { name: "Ustawienia rzeczy Namiot" }));
    fireEvent.click(screen.getByRole("button", { name: "Oddam" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Nie udało się zapisać trybu — spróbuj ponownie",
    );
  });

  it("toast timeout scales with the message: the long 409 text outlives the 2.2 s default, then hides", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockGuestDefaults();
    vi.mocked(inventoriesApi.getMyInventoryItems).mockResolvedValue([modItem]);
    vi.mocked(itemListingPreferencesApi.setItemListingPreference).mockRejectedValue(
      new ApiError(409, "Conflict", { message: MODERATION_409 }),
    );
    renderPanel("/items");

    fireEvent.click(await screen.findByRole("button", { name: "Ustawienia rzeczy Namiot" }));
    fireEvent.click(screen.getByRole("button", { name: "Oddam" }));
    const toast = await screen.findByRole("status");
    expect(toast).toHaveTextContent(MODERATION_409);
    // Long text gets the multi-line box, not the one-line pill.
    expect(toast).toHaveClass("rounded-2xl");

    // Math.max(2200, length * 45) ≈ 5.7 s for this message.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });
    expect(screen.getByRole("status")).toHaveTextContent(MODERATION_409);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_500);
    });
    expect(screen.queryByText(MODERATION_409)).not.toBeInTheDocument();
  });

  it("poll: getMyInventoryItems called every 10 s while pending and stops once the flag clears", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockGuestDefaults();
    vi.mocked(inventoriesApi.getMyInventoryItems)
      .mockResolvedValueOnce([{ ...modItem, photos_moderation_pending: true }])
      .mockResolvedValueOnce([{ ...modItem, photos_moderation_pending: true }])
      .mockResolvedValue([modItem]);
    renderPanel("/items");

    expect(await screen.findByText("Zdjęcia w moderacji")).toBeInTheDocument();
    expect(inventoriesApi.getMyInventoryItems).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(inventoriesApi.getMyInventoryItems).toHaveBeenCalledTimes(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(inventoriesApi.getMyInventoryItems).toHaveBeenCalledTimes(3);
    await waitFor(() => expect(screen.queryByText("Zdjęcia w moderacji")).not.toBeInTheDocument());

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(inventoriesApi.getMyInventoryItems).toHaveBeenCalledTimes(3);
  });

  it("poll: not running while document is hidden", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let visibility: DocumentVisibilityState = "hidden";
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => visibility,
    });
    mockGuestDefaults();
    vi.mocked(inventoriesApi.getMyInventoryItems).mockResolvedValue([
      { ...modItem, photos_moderation_pending: true },
    ]);
    renderPanel("/items");

    expect(await screen.findByText("Zdjęcia w moderacji")).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(inventoriesApi.getMyInventoryItems).toHaveBeenCalledTimes(1);

    // Back to visible: the poll re-arms on `visibilitychange`.
    visibility = "visible";
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(inventoriesApi.getMyInventoryItems).toHaveBeenCalledTimes(2);
  });

  it("poll: a stale poll response landing after a successful mode save does not flip the toggle back", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockGuestDefaults();
    // A second item with photos in moderation keeps the poll running; the
    // first one (no mode yet) is the one toggled.
    const pendingItem = {
      ...modItem,
      id: "71",
      product_id: "12",
      product_name: "Śpiwór",
      photos_moderation_pending: true,
    };
    let resolvePoll: (value: (typeof modItem)[]) => void = () => {};
    vi.mocked(inventoriesApi.getMyInventoryItems)
      .mockResolvedValueOnce([modItem, pendingItem])
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolvePoll = resolve;
          }),
      )
      .mockResolvedValue([{ ...modItem, listing_mode: "GIFT", listing_status: "ACTIVE" }, pendingItem]);
    vi.mocked(itemListingPreferencesApi.setItemListingPreference).mockResolvedValue(null);
    renderPanel("/items");

    fireEvent.click(await screen.findByRole("button", { name: "Ustawienia rzeczy Namiot" }));
    const oddam = screen.getByRole("button", { name: "Oddam" });
    expect(oddam).toHaveAttribute("aria-pressed", "false");

    // The poll GET starts (still unresolved) before the mode is saved.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(inventoriesApi.getMyInventoryItems).toHaveBeenCalledTimes(2);

    fireEvent.click(oddam);
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "Oddam" })[0]).toHaveAttribute("aria-pressed", "true"),
    );

    // The poll response carries the pre-save mode (none) and lands late.
    await act(async () => {
      resolvePoll([modItem, pendingItem]);
      await Promise.resolve();
    });
    expect(screen.getAllByRole("button", { name: "Oddam" })[0]).toHaveAttribute("aria-pressed", "true");
  });
});

describe("AppPage — needed item edit error path", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  const term = {
    id: TERM_ID,
    group_id: GROUP_ID,
    occurs_on: "2026-02-01",
    description: "Zajęcia",
    created_at: "",
    updated_at: "",
    attendee_count: null,
    child_count: null,
    price: null,
    payment_url: null,
    payment_method: null,
    scene_template_id: null,
    scene: null,
    location: PLACE_REF,
  };
  const neededItem = {
    id: "11",
    term_id: TERM_ID,
    name: "Bębenek",
    description: "mały",
    claimed: false,
    created_at: "",
    updated_at: "",
  };

  it("shows an inline error and keeps the row editor open with the typed values when the edit is rejected", async () => {
    mockOrganizerDefaults();
    mockTerms([term]);
    vi.mocked(termsApi.getNeededItemsForTerms).mockResolvedValue([neededItem]);
    vi.mocked(termsApi.updateNeededItem).mockRejectedValue(new Error("500"));
    renderPanel();

    fireEvent.click(await screen.findByRole("link", { name: "Spotkania" }));
    fireEvent.click((await screen.findAllByRole("button", { name: /^Więcej: / }))[0]);
    fireEvent.click(screen.getByRole("link", { name: "Edytuj termin" }));
    const dialog = await screen.findByRole("region", { name: "Edytuj termin" });

    fireEvent.click(within(dialog).getByRole("button", { name: "Edytuj potrzebną rzecz" }));
    fireEvent.change(within(dialog).getByLabelText("Doprecyzowanie rzeczy"), {
      target: { value: "Coś innego" },
    });
    const row = within(dialog).getByRole("listitem");
    fireEvent.click(within(row).getByRole("button", { name: "Zapisz" }));

    // A non-problem error falls back to the generic message, shown as an alert.
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent(/Nie udało się zapisać zmiany/);
    // The editor stays open and keeps what the user typed, so they can retry.
    expect(within(dialog).getByLabelText("Nazwa rzeczy")).toHaveValue("Bębenek");
    expect(within(dialog).getByLabelText("Doprecyzowanie rzeczy")).toHaveValue("Coś innego");
    expect(within(row).getByRole("button", { name: "Zapisz" })).toBeInTheDocument();
  });
});

describe("AppPage — Spotkania: pledges on term tiles, events next to group terms", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  const myPledge: pledgesApi.MyPledgeResponse = {
    pledge_id: "7",
    status: "CLAIMED",
    item_name: "Bębenek",
    item_description: "mały",
    term_id: "3",
    group_id: "5",
    group_name: "Nutki",
    occurs_on: "2026-03-12T17:30:00",
    organizer_slug: "ania",
  };

  it("a pledge shows on its attended term's tile, a term without one gets no tile; 'Rezygnuję' calls withdrawPledge", async () => {
    mockGuestDefaults();
    vi.mocked(groupsApi.getMyAttendances).mockResolvedValue(mockAttendances);
    vi.mocked(pledgesApi.getMyPledges)
      .mockResolvedValueOnce([
        { ...myPledge, term_id: ATTENDED_TERM_ID },
        { ...myPledge, pledge_id: "9", item_name: "Koc", item_description: null },
      ])
      .mockResolvedValue([]);
    vi.mocked(pledgesApi.withdrawPledge).mockResolvedValue({
      id: "7",
      needed_item_id: "1",
      pledged_by_party_id: "1",
      status: "WITHDRAWN",
      created_at: "",
      updated_at: "",
    });
    renderPanel("/meetings");
    fireEvent.click(await screen.findByRole("tab", { name: "Biorę udział" }));

    const panel = await screen.findByRole("tabpanel", { name: "Biorę udział" });
    expect(await within(panel).findByText("Bębenek — mały")).toBeInTheDocument();
    expect(within(panel).queryByText("Koc")).not.toBeInTheDocument();
    const hrefs = within(panel).getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(hrefs).not.toContain("/ania/group/5/term/3");

    fireEvent.click(within(panel).getByRole("button", { name: "Rezygnuję z przyniesienia: Bębenek" }));
    await waitFor(() => expect(pledgesApi.withdrawPledge).toHaveBeenCalledWith("7"));
  });

  it("a pledge for an attended term shows on that term's tile, not on a second one", async () => {
    mockGuestDefaults();
    vi.mocked(groupsApi.getMyAttendances).mockResolvedValue(mockAttendances);
    vi.mocked(pledgesApi.getMyPledges).mockResolvedValue([
      { ...myPledge, term_id: ATTENDED_TERM_ID, group_name: "Nutki dla starszaków" },
      { ...myPledge, pledge_id: "8", item_name: "Grzechotka", status: "WITHDRAWN", term_id: ATTENDED_TERM_ID },
    ]);
    renderPanel("/meetings");
    fireEvent.click(await screen.findByRole("tab", { name: "Biorę udział" }));

    const panel = await screen.findByRole("tabpanel", { name: "Biorę udział" });
    await within(panel).findByText("Bębenek — mały");
    expect(within(panel).getAllByRole("link", { name: /Nutki dla starszaków/ })).toHaveLength(1);
    expect(within(panel).getAllByRole("link")).toHaveLength(2);
    expect(within(panel).queryByText(/Grzechotka/)).not.toBeInTheDocument();
  });

  it("still offers 'Rezygnuję' on a pledge left FULFILLED by the old registration flow", async () => {
    mockGuestDefaults();
    vi.mocked(groupsApi.getMyAttendances).mockResolvedValue(mockAttendances);
    vi.mocked(pledgesApi.getMyPledges).mockResolvedValue([{ ...myPledge, status: "FULFILLED", term_id: ATTENDED_TERM_ID }]);
    renderPanel("/meetings");
    fireEvent.click(await screen.findByRole("tab", { name: "Biorę udział" }));

    expect(await screen.findByText(/Bębenek/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rezygnuję z przyniesienia: Bębenek" })).toBeInTheDocument();
  });

  it("Organizujesz lists own events and group terms together as an agenda, soonest first, each tile badged with its kind", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-15T08:00:00") });
    try {
      mockOrganizerDefaults();
      mockTerms([
        { id: TERM_ID, group_id: GROUP_ID, occurs_on: "2026-02-01T17:00:00", description: null, created_at: "", updated_at: "", attendee_count: null, child_count: null, price: null, payment_url: null, payment_method: null, scene_template_id: null, scene: null },
      ]);
      vi.mocked(eventsApi.getMyEvents).mockResolvedValue([
        {
          id: "ev-1",
          name: "Piknik w parku",
          description: null,
          starts_at: "2026-01-20T14:00:00",
          ends_at: "2026-01-20T18:00:00",
          location: null,
          created_at: "",
          updated_at: "",
          author_slug: "zielony-krag",
        },
      ]);
      renderPanel("/meetings");

      const panel = await screen.findByRole("tabpanel", { name: "Organizujesz" });
      const event = await within(panel).findByRole("heading", { name: "Piknik w parku" });
      const term = await within(panel).findByRole("link", { name: new RegExp(`^${mockGroup.name}$`) });
      // The event (in five days) under „Ten tydzień”, the term (in two weeks) under „Później”.
      expect(event.compareDocumentPosition(term) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(within(panel).getByRole("region", { name: "Ten tydzień" })).toContainElement(event);
      expect(within(panel).getByRole("region", { name: "Później" })).toContainElement(term);
      expect(within(panel).getByText("Wydarzenie")).toBeInTheDocument();
      expect(within(panel).getByText("Spotkanie w grupie")).toBeInTheDocument();
      expect(within(panel).getByText("(do 18:00)")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("AppPage — event tile links and the event edit page", () => {
  const EVENT: eventsApi.EventDetailResponse = {
    id: "ev-1",
    name: "Piknik w parku",
    description: null,
    starts_at: "2027-01-20T14:00:00",
    ends_at: null,
    location: PLACE_REF,
    created_at: "",
    updated_at: "",
    author_slug: "zielony-krag",
    banner_url: null,
    attendee_count: 0,
    is_author: true,
    author_display_name: "Fundacja Zielony Krąg",
    organization: null,
    participants: [],
    is_attending: false,
    has_ended: false,
    open_reservations: null,
  };

  beforeEach(() => {
    vi.resetAllMocks();
    mockGuestDefaults();
  });

  it("the event tile links its name to the event page and its pencil to the edit page", async () => {
    vi.mocked(eventsApi.getMyEvents).mockResolvedValue([EVENT]);
    renderPanel("/meetings");

    const panel = await screen.findByRole("tabpanel", { name: "Organizujesz" });
    expect(await within(panel).findByRole("link", { name: "Piknik w parku" })).toHaveAttribute(
      "href",
      "/zielony-krag/event/ev-1",
    );
    fireEvent.click(within(panel).getByRole("button", { name: "Więcej: Piknik w parku" }));
    expect(within(panel).getByRole("link", { name: "Edytuj wydarzenie Piknik w parku" })).toHaveAttribute(
      "href",
      "/events/ev-1/edit",
    );
  });

  it("the edit page is prefilled, sends the whole event and goes back to the event page", async () => {
    vi.mocked(eventsApi.getEvent).mockResolvedValue(EVENT);
    vi.mocked(eventsApi.updateEvent).mockResolvedValue(EVENT);
    renderPanel("/events/ev-1/edit");

    const page = await screen.findByRole("region", { name: "Edytuj wydarzenie" });
    const name = await within(page).findByLabelText("Nazwa");
    expect(name).toHaveValue("Piknik w parku");
    expect(within(page).getByLabelText("Godzina początku")).toHaveValue("14:00");
    expect(within(page).queryByRole("heading", { name: /Baner/ })).not.toBeInTheDocument();
    fireEvent.change(name, { target: { value: "Piknik nad rzeką" } });
    fireEvent.click(within(page).getByRole("button", { name: "Zapisz zmiany" }));

    await waitFor(() =>
      expect(eventsApi.updateEvent).toHaveBeenCalledWith("ev-1", {
        name: "Piknik nad rzeką",
        description: null,
        starts_at: "2027-01-20T14:00:00",
        ends_at: null,
        location_id: PLACE.id,
      }),
    );
    expect(await screen.findByText("Adres: /zielony-krag/event/ev-1")).toBeInTheDocument();
  });

  it("Biorę udział lists attended events linking to their page, with no edit pencil", async () => {
    vi.mocked(eventsApi.getAttendingEvents).mockResolvedValue([{ ...EVENT, author_slug: "basia-nowak" }]);
    renderPanel("/meetings");
    fireEvent.click(await screen.findByRole("tab", { name: "Biorę udział" }));

    const panel = await screen.findByRole("tabpanel", { name: "Biorę udział" });
    expect(await within(panel).findByRole("link", { name: "Piknik w parku" })).toHaveAttribute(
      "href",
      "/basia-nowak/event/ev-1",
    );
    expect(within(panel).queryByRole("link", { name: /Edytuj wydarzenie/ })).not.toBeInTheDocument();
    expect(within(panel).queryByText("Nie masz jeszcze żadnych zapisów.")).not.toBeInTheDocument();
  });

  it("someone else's event shows a note instead of the form", async () => {
    vi.mocked(eventsApi.getEvent).mockResolvedValue({ ...EVENT, is_author: false });
    renderPanel("/events/ev-1/edit");

    expect(await screen.findByText("Nie znaleziono tego wydarzenia wśród Twoich wydarzeń.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Zapisz zmiany" })).not.toBeInTheDocument();
  });
});

describe("AppPage — silent reloads", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  // Bug #3 (cache refresh): leaving the panel unmounts its layout, so a
  // confirmation made from the term page (TermPage) is reflected once the
  // user navigates back — the panel data is read again on re-entry.
  it("reads the panel data again on re-entry after navigating away and back", async () => {
    mockGuestDefaults();
    renderPanelWithNavigation();

    await waitFor(() => expect(peopleApi.getMyProfile).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: "Wyjdź z panelu" }));
    expect(await screen.findByText("Poza panelem")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Wróć do panelu" }));

    await waitFor(() =>
      expect(vi.mocked(peopleApi.getMyProfile).mock.calls.length).toBeGreaterThan(1),
    );
  });

  it("silently reloads panel data when the app-wide host signals a resolved pending action", async () => {
    mockGuestDefaults();
    renderPanel();

    await waitFor(() => expect(inventoriesApi.getMyInventoryItems).toHaveBeenCalledTimes(1));
    act(() => emitPendingActionResolved());

    await waitFor(() => expect(inventoriesApi.getMyInventoryItems).toHaveBeenCalledTimes(2));
    expect(screen.queryByText("Wczytywanie…")).not.toBeInTheDocument();
  });
});

describe("AppPage — MyItemsView post-term-end fallback buttons (Bug #4c, full flow)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  const lockedItem: inventoriesApi.MyInventoryItemResponse = {
    id: "30",
    inventory_id: "1",
    owner_inventory_id: "1",
    product_id: "8",
    product_name: "Wiertarka",
    condition: "GOOD" as const,
    added_at: "",
    created_at: "",
    updated_at: "",
    listing_mode: null,
    listing_visibility: null,
    points_price: null,
    is_featured: false,
    listing_status: "DRAFT" as const,
    location_id: null,
    points_value: null,
    photos_moderation_pending: false,
    balance_status: "AVAILABLE",
    reservation_id: null,
    pending_proposals: 0,
  };

  it("the tile's own 'Odebrał' fallback confirms the transaction and silently refreshes the panel", async () => {
    mockGuestDefaults();
    vi.mocked(inventoriesApi.getMyInventoryItems).mockResolvedValue([
      { ...lockedItem, balance_status: "IN_TRANSIT", reservation_id: "88" },
    ]);
    vi.mocked(reservationsApi.getReservation).mockResolvedValue({
      id: "88",
      item_id: lockedItem.id,
      reservation_type: "SWAP",
      reserved_by_user_id: "1",
      term_id: ENDED_TERM_ID,
      paired_reservation_id: "89", // a paired SWAP leg — an unpaired one is never settled
      reserved_at: "",
      expires_at: null,
      status: "CONFIRMED",
      notes: null,
      term_occurs_on: "2020-01-01T10:00:00", // long past — term has ended
      personal_pickup: false,
    });
    vi.mocked(reservationsApi.confirmTransaction).mockResolvedValue({
      reservation_id: "88",
      status: "FULFILLED",
      already_resolved: false,
    });
    renderPanel();

    fireEvent.click(await screen.findByRole("button", { name: "Moje rzeczy" }));
    await waitFor(() => expect(inventoriesApi.getMyInventoryItems).toHaveBeenCalledTimes(1));

    fireEvent.click(await screen.findByRole("button", { name: "Ustawienia rzeczy Wiertarka" }));
    const odebral = await screen.findByRole("button", { name: "Odebrał" });
    fireEvent.click(odebral);

    await waitFor(() =>
      expect(reservationsApi.confirmTransaction).toHaveBeenCalledWith("88"),
    );
    // A second `getMyInventoryItems` call is the signal that `load({ silent:
    // true })` re-ran after the confirm (same convention as Bug #3's own
    // TERM_CONFIRMATION_NEEDED refresh test above).
    await waitFor(() => expect(inventoriesApi.getMyInventoryItems).toHaveBeenCalledTimes(2));
  });
});

describe("AppPage — MyItemsView \"Masz N propozycji\" tile pill", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  const swapItem: inventoriesApi.MyInventoryItemResponse = {
    id: "40",
    inventory_id: "1",
    owner_inventory_id: "1",
    product_id: "9",
    product_name: "Kask",
    condition: "GOOD" as const,
    added_at: "",
    created_at: "",
    updated_at: "",
    listing_mode: "SWAP" as const,
    listing_visibility: "PUBLIC" as const,
    points_price: null,
    is_featured: false,
    listing_status: "ACTIVE" as const,
    location_id: null,
    points_value: null,
    photos_moderation_pending: false,
    balance_status: "AVAILABLE",
    reservation_id: null,
    pending_proposals: 0,
  };

  it.each([
    [1, "Masz 1 propozycję", "masz 1 propozycję zamiany"],
    [3, "Masz 3 propozycje", "masz 3 propozycje zamiany"],
    [5, "Masz 5 propozycji", "masz 5 propozycji zamiany"],
  ])("a tile with %i pending proposals shows the pill and names them in the tile link", async (n, pill, label) => {
    mockGuestDefaults();
    vi.mocked(inventoriesApi.getMyInventoryItems).mockResolvedValue([{ ...swapItem, pending_proposals: n }]);
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Moje rzeczy" }));

    const tileLink = await screen.findByRole("link", { name: `Zobacz rzecz Kask, ${label}` });
    const pillLink = screen.getByRole("link", { name: pill });
    expect(pillLink).toHaveAttribute("href", tileLink.getAttribute("href"));
    expect(tileLink.getAttribute("href")).toMatch(/\/product\/40$/);
    expect(screen.queryByRole("button", { name: "Wybierz" })).not.toBeInTheDocument();
  });

  it("a tile without pending proposals shows no pill and the plain tile link", async () => {
    mockGuestDefaults();
    vi.mocked(inventoriesApi.getMyInventoryItems).mockResolvedValue([swapItem]);
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Moje rzeczy" }));

    expect(await screen.findByRole("link", { name: "Zobacz rzecz Kask" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Masz \d/ })).not.toBeInTheDocument();
  });
});

describe("AppPage — moderation errors inline in the add-group page and add-term / edit-group forms", () => {
  const GROUP_NAME_REJECTED = "Nazwa grupy narusza zasady społeczności. Zmień ją i spróbuj ponownie.";
  const PRODUCT_NAME_REJECTED = "Nazwa rzeczy narusza zasady społeczności. Zmień ją i spróbuj ponownie.";

  beforeEach(() => {
    vi.resetAllMocks();
    mockOrganizerDefaults();
    vi.mocked(locationsApi.getMyLocations).mockResolvedValue([PLACE]);
  });

  async function openAddGroupPage() {
    fireEvent.click(await screen.findByRole("link", { name: "Spotkania" }));
    fireEvent.click(await screen.findByRole("link", { name: "Moje grupy" }));
    fireEvent.click(await screen.findByRole("link", { name: "+ Dodaj grupę" }));
    return screen.findByRole("region", { name: "Nowa grupa" });
  }

  async function openAddTermDialogWithDraftItem(itemName: string) {
    fireEvent.click(await screen.findByRole("link", { name: "Spotkania" }));
    fireEvent.click(await screen.findByRole("link", { name: "+ Dodaj termin" }));
    const page = await screen.findByRole("region", { name: "Nowy termin" });
    await fillTermForm(page);
    fireEvent.change(within(page).getByRole("textbox", { name: "Nowa rzecz do przyniesienia" }), { target: { value: itemName } });
    fireEvent.click(within(page).getByRole("button", { name: "Dodaj" }));
    return page;
  }

  it("add group: a server-rejected name shows an inline alert, no toast, and keeps the page with its input", async () => {
    vi.mocked(groupsApi.createAdditionalMyCircle).mockRejectedValue(
      new ApiError(400, "Bad Request", { message: GROUP_NAME_REJECTED }),
    );
    renderPanel();
    const dialog = await openAddGroupPage();

    expect(within(dialog).getByText("Stałe miejsce spotkań (opcjonalnie)")).toBeInTheDocument();
    expect(within(dialog).queryByText("Lokalizacja")).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByPlaceholderText("np. Nutki dla starszaków"), { target: { value: "Zła nazwa" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Dodaj grupę" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(GROUP_NAME_REJECTED);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Nowa grupa" })).toBeInTheDocument();
    expect(within(dialog).getByPlaceholderText("np. Nutki dla starszaków")).toHaveValue("Zła nazwa");
  });

  it("add group: a saved group goes back to Moje grupy with a toast", async () => {
    vi.mocked(groupsApi.createAdditionalMyCircle).mockResolvedValue(
      {} as Awaited<ReturnType<typeof groupsApi.createAdditionalMyCircle>>,
    );
    renderPanel();
    const page = await openAddGroupPage();
    fireEvent.change(within(page).getByPlaceholderText("np. Nutki dla starszaków"), { target: { value: "Rytmika" } });
    fireEvent.click(within(page).getByRole("button", { name: "Dodaj grupę" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Dodano grupę");
    // The non-silent reload shows the skeleton for a moment before the page.
    expect(await screen.findByRole("link", { name: "+ Dodaj grupę" }, { timeout: 3000 })).toBeInTheDocument();
    expect(groupsApi.createAdditionalMyCircle).toHaveBeenCalledWith(expect.objectContaining({ name: "Rytmika" }));
  });

  it("add group: the place picker's + goes to /places/new and comes back with the new place selected and the name kept", async () => {
    const created = makeLocationResponse({ id: "loc-new", owner_party_id: "1", source: "MANUAL" });
    vi.mocked(localitiesApi.searchLocalities).mockResolvedValue({
      results: [makeLocalitySearchResult()],
      total: 1,
    });
    let saved = false;
    vi.mocked(locationsApi.getMyLocations).mockImplementation(async () => (saved ? [created] : []));
    vi.mocked(locationsApi.createLocation).mockImplementation(async () => {
      saved = true;
      return created;
    });
    renderPanel();
    let page = await openAddGroupPage();
    fireEvent.change(within(page).getByPlaceholderText("np. Nutki dla starszaków"), { target: { value: "Rytmika" } });

    fireEvent.click(await within(page).findByRole("link", { name: "Dodaj nowe miejsce" }));
    const placePage = await screen.findByRole("region", { name: "Nowe miejsce" });
    fireEvent.change(within(placePage).getByRole("combobox", { name: "Miejscowość" }), { target: { value: "Kę" } });
    fireEvent.click(await within(placePage).findByRole("option", { name: /Kęty/ }));
    fireEvent.click(within(placePage).getByRole("button", { name: "Zapisz miejsce" }));

    page = await screen.findByRole("region", { name: "Nowa grupa" });
    expect(within(page).getByPlaceholderText("np. Nutki dla starszaków")).toHaveValue("Rytmika");
    await waitFor(() =>
      expect(within(page).getByRole("combobox", { name: "Stałe miejsce spotkań (opcjonalnie)" })).toHaveValue("loc-new"),
    );
  });

  it("add group: coming back to the page clears the previous inline error", async () => {
    vi.mocked(groupsApi.createAdditionalMyCircle).mockRejectedValue(
      new ApiError(400, "Bad Request", { message: GROUP_NAME_REJECTED }),
    );
    renderPanel();
    let dialog = await openAddGroupPage();
    fireEvent.change(within(dialog).getByPlaceholderText("np. Nutki dla starszaków"), { target: { value: "Zła nazwa" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Dodaj grupę" }));
    await within(dialog).findByRole("alert");

    fireEvent.click(screen.getByRole("link", { name: "Spotkania" }));
    fireEvent.click(await screen.findByRole("link", { name: /Moje grupy/ }));
    fireEvent.click(await screen.findByRole("link", { name: "+ Dodaj grupę" }));
    dialog = await screen.findByRole("region", { name: "Nowa grupa" });

    expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
  });

  function mockCreatedTerm() {
    return {
      id: TERM_ID, group_id: GROUP_ID, occurs_on: "2026-02-01", description: null,
      created_at: "", updated_at: "", attendee_count: null, child_count: null, price: null, payment_url: null, payment_method: null, scene_template_id: null, scene: null,
    };
  }

  it("add term: a rejected needed-item name does not block the term — one toast, the page goes to Spotkania", async () => {
    vi.mocked(termsApi.createTerm).mockResolvedValue(mockCreatedTerm());
    vi.mocked(termsApi.createNeededItem).mockRejectedValue(
      new ApiError(400, "Bad Request", { message: PRODUCT_NAME_REJECTED }),
    );
    renderPanel();
    const dialog = await openAddTermDialogWithDraftItem("Zła rzecz");

    fireEvent.click(within(dialog).getByRole("button", { name: "Dodaj termin" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      `Termin dodany, ale nie dodano rzeczy: Zła rzecz — ${PRODUCT_NAME_REJECTED}`,
    );
    expect(termsApi.createTerm).toHaveBeenCalledTimes(1);
    expect(termsApi.createNeededItem).toHaveBeenCalledWith({ term_id: TERM_ID, name: "Zła rzecz", description: undefined });
    await waitFor(() => expect(screen.queryByRole("region", { name: "Nowy termin" })).not.toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("add term: a rejected createTerm shows an inline alert, creates no needed items and stays on the page", async () => {
    const TERM_REJECTED = "Opis terminu narusza zasady społeczności. Zmień go i spróbuj ponownie.";
    vi.mocked(termsApi.createTerm).mockRejectedValue(new ApiError(400, "Bad Request", { message: TERM_REJECTED }));
    renderPanel();
    const dialog = await openAddTermDialogWithDraftItem("Mata");

    fireEvent.click(within(dialog).getByRole("button", { name: "Dodaj termin" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(TERM_REJECTED);
    expect(termsApi.createNeededItem).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Nowy termin" })).toBeInTheDocument();
  });

  it("add term: creates the term first, then the needed items by name (no resolveProduct)", async () => {
    const calls: string[] = [];
    vi.mocked(termsApi.createTerm).mockImplementation(async () => {
      calls.push("createTerm");
      return mockCreatedTerm();
    });
    vi.mocked(termsApi.createNeededItem).mockImplementation(async () => {
      calls.push("createNeededItem");
      return {} as Awaited<ReturnType<typeof termsApi.createNeededItem>>;
    });
    renderPanel();
    const dialog = await openAddTermDialogWithDraftItem("Mata");

    fireEvent.click(within(dialog).getByRole("button", { name: "Dodaj termin" }));

    await waitFor(() => expect(calls).toEqual(["createTerm", "createNeededItem"]));
    expect(termsApi.createNeededItem).toHaveBeenCalledWith({ term_id: TERM_ID, name: "Mata", description: undefined });
    expect(productsApi.resolveProduct).not.toHaveBeenCalled();
  });

  it("edit group: a server-rejected name shows the server message in an alert", async () => {
    vi.mocked(groupsApi.updateGroup).mockRejectedValue(
      new ApiError(400, "Bad Request", { message: GROUP_NAME_REJECTED }),
    );
    renderPanel();
    fireEvent.click(await screen.findByRole("link", { name: "Spotkania" }));
    fireEvent.click(await screen.findByRole("link", { name: "Moje grupy" }));
    fireEvent.click(await screen.findByRole("button", { name: "Więcej: Nowa grupa" }));
    fireEvent.click(screen.getByRole("link", { name: "Edytuj grupę Nowa grupa" }));
    const dialog = await screen.findByRole("region", { name: "Edytuj grupę" });

    fireEvent.click(within(dialog).getByRole("button", { name: "Zapisz" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(GROUP_NAME_REJECTED);
  });
});

describe("AppPage — profil", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("/profile sends the caller to their public profile, where its settings live", async () => {
    mockGuestDefaults();
    renderPanel("/profile");

    await waitFor(() => expect(getTestLocation().pathname).toBe(`/${mockProfile.party_id}`));
    expect(getTestRouter().calls.at(-1)).toMatchObject({ method: "replace", url: `/${mockProfile.party_id}` });
  });
});

describe("AppPage — delete group (soft delete)", () => {
  const otherGroup: groupsApi.GroupResponse = { ...mockGroup, id: OTHER_GROUP_ID, name: "Rytmika" };
  const leadership = (id: string, groupId: string): groupsApi.LeadershipResponse => ({
    id,
    from_role_id: "1",
    to_group_id: groupId,
    organizer_party_id: "1",
    valid_from: "2026-01-01",
    valid_to: null,
  });
  const RSVP_BLOCK = "Grupy nie można usunąć — na termin 21.10 są zapisy.";

  beforeEach(() => {
    vi.resetAllMocks();
    mockOrganizerDefaults();
    vi.mocked(peopleApi.getLeadershipsForPerson).mockResolvedValue([
      leadership("1", GROUP_ID),
      leadership("2", OTHER_GROUP_ID),
    ]);
    vi.mocked(groupsApi.getGroup).mockImplementation(async (id) => (id === OTHER_GROUP_ID ? otherGroup : mockGroup));
  });

  async function openDeleteDialog() {
    renderPanel();
    fireEvent.click(await screen.findByRole("link", { name: "Spotkania" }));
    fireEvent.click(await screen.findByRole("link", { name: "Moje grupy" }));
    const more = await screen.findByRole("button", { name: "Więcej: Rytmika" });
    fireEvent.click(more);
    const trash = screen.getByRole("button", { name: "Usuń grupę Rytmika" });
    expect(trash).toHaveAttribute("aria-haspopup", "dialog");
    fireEvent.click(trash);
    const dialog = await screen.findByRole("alertdialog", { name: "Usunąć grupę „Rytmika”?" });
    // The trash lives in the „⋯” sheet, which closes: the focus comes back to „⋯”.
    return { trash: more, dialog };
  }

  it("trash opens the delete dialog", async () => {
    const { trash } = await openDeleteDialog();

    expect(trash).toHaveAttribute("aria-haspopup", "dialog");
    expect(screen.queryByRole("dialog", { name: "Rytmika" })).not.toBeInTheDocument();
    expect(groupsApi.deleteGroup).not.toHaveBeenCalled();
  });

  it("confirm calls deleteGroup and shows Usunięto grupę", async () => {
    vi.mocked(groupsApi.deleteGroup).mockResolvedValue(undefined);
    const { dialog } = await openDeleteDialog();
    vi.mocked(peopleApi.getLeadershipsForPerson).mockResolvedValue([leadership("1", GROUP_ID)]);

    fireEvent.click(within(dialog).getByRole("button", { name: "Usuń grupę" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Usunięto grupę");
    expect(groupsApi.deleteGroup).toHaveBeenCalledWith(OTHER_GROUP_ID);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.queryByRole("button", { name: "Usuń grupę Rytmika" })).not.toBeInTheDocument());
    expect(screen.getAllByRole("button", { name: /^Więcej: / })).toHaveLength(1);
  });

  it("confirm refreshes silently, keeping the busy dialog mounted until the reload settles", async () => {
    vi.mocked(groupsApi.deleteGroup).mockResolvedValue(undefined);
    const { dialog } = await openDeleteDialog();
    let finishReload: (value: Awaited<ReturnType<typeof peopleApi.getLeadershipsForPerson>>) => void = () => {};
    vi.mocked(peopleApi.getLeadershipsForPerson).mockReturnValue(
      new Promise((resolve) => {
        finishReload = resolve;
      }),
    );

    fireEvent.click(within(dialog).getByRole("button", { name: "Usuń grupę" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Usunięto grupę");
    expect(screen.queryByText("Wczytywanie…")).not.toBeInTheDocument();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    finishReload([leadership("1", GROUP_ID)]);

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.queryByText("Wczytywanie…")).not.toBeInTheDocument();
  });

  it("cancel calls nothing", async () => {
    const { trash, dialog } = await openDeleteDialog();
    const loadsBefore = vi.mocked(peopleApi.getLeadershipsForPerson).mock.calls.length;

    fireEvent.click(within(dialog).getByRole("button", { name: "Anuluj" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(groupsApi.deleteGroup).not.toHaveBeenCalled();
    expect(peopleApi.getLeadershipsForPerson).toHaveBeenCalledTimes(loadsBefore);
    expect(trash).toHaveFocus();
  });

  it("409 message is shown inline in the dialog", async () => {
    vi.mocked(groupsApi.deleteGroup).mockRejectedValue(new ApiError(409, "Conflict", { message: RSVP_BLOCK }));
    const { trash, dialog } = await openDeleteDialog();

    fireEvent.click(within(dialog).getByRole("button", { name: "Usuń grupę" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(RSVP_BLOCK);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    const loadsBefore = vi.mocked(peopleApi.getLeadershipsForPerson).mock.calls.length;
    fireEvent.click(within(dialog).getByRole("button", { name: "Anuluj" }));
    await waitFor(() => expect(peopleApi.getLeadershipsForPerson).toHaveBeenCalledTimes(loadsBefore + 1));
    // The re-read is silent: no skeleton, so the trash button survives and gets focus back.
    expect(screen.queryByText("Wczytywanie…")).not.toBeInTheDocument();
    await waitFor(() => expect(trash).toHaveFocus());
  });

  it("load survives a 404 from getGroup for one group, and a failed needed-items read", async () => {
    const THIRD_GROUP_ID = "7b2e4d9a-5d3f-4a8c-9e0b-0000000000a7";
    const gone = () => new ApiError(404, "Not Found", { message: "Group not found" });
    vi.mocked(peopleApi.getLeadershipsForPerson).mockResolvedValue([
      leadership("1", GROUP_ID),
      leadership("2", OTHER_GROUP_ID),
      leadership("3", THIRD_GROUP_ID),
    ]);
    vi.mocked(groupsApi.getGroup).mockImplementation(async (id) => {
      if (id === THIRD_GROUP_ID) throw gone();
      return id === OTHER_GROUP_ID ? otherGroup : { ...mockGroup, term_count: 2 };
    });
    mockTerms([
      { id: TERM_ID, group_id: GROUP_ID, occurs_on: "2026-02-01", description: null, created_at: "", updated_at: "", attendee_count: null, child_count: null, price: null, payment_url: null, payment_method: null, scene_template_id: null, scene: null },
      { id: LATER_TERM_ID, group_id: GROUP_ID, occurs_on: "2026-02-08", description: null, created_at: "", updated_at: "", attendee_count: null, child_count: null, price: null, payment_url: null, payment_method: null, scene_template_id: null, scene: null },
    ]);
    vi.mocked(termsApi.getNeededItemsForTerms).mockRejectedValue(gone());
    renderPanel();

    fireEvent.click(await screen.findByRole("link", { name: "Spotkania" }));
    fireEvent.click(await screen.findByRole("link", { name: "Moje grupy" }));

    expect(await screen.findByRole("button", { name: "Więcej: Nowa grupa" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Więcej: / })).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Więcej: Rytmika" })).toBeInTheDocument();
    expect(groupsApi.getGroup).toHaveBeenCalledWith(THIRD_GROUP_ID);
  });
});

describe("AppPage — redesigned navigation and pages", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
  });

  it("Start leads with the newest items and shows the five-slot tab bar", async () => {
    mockGuestDefaults();
    renderPanel();

    expect(await screen.findByRole("heading", { level: 2, name: "Ostatnio dodane" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 }).map((heading) => heading.textContent)).toEqual(["Start"]);
    expect(screen.getByRole("group", { name: "Filtry" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Spotkania" })).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Nawigacja główna" });
    expect(within(nav).getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual([
      "Start",
      "Czat",
      "Dodaj nowe",
      "Moje rzeczy",
      "Konto",
    ]);
    expect(within(nav).getByRole("button", { name: "Start" })).toHaveAttribute("aria-current", "true");
  });

  it("Konto without an organization links the own profile on top, then the own items and reservations, then founding one", async () => {
    mockGuestDefaults();
    vi.mocked(reservationsApi.getMyReservations).mockResolvedValue([
      {
        item_id: "item-9",
        product_name: "Sanki",
        thumb_url: null,
        item_path: "/ola/product/item-9",
        owner_name: "Ola",
        mode: "GIFT",
        status: "PENDING",
        reservation_id: "res-9",
        proposal_id: null,
        context_kind: "PERSONAL",
        context_name: null,
        occurs_at: null,
        reserved_at: "2026-11-08T10:00:00",
        held_points: null,
      },
    ]);
    renderPanel("/account");

    const invite = await screen.findByRole("region", { name: "Prowadzisz zajęcia, klub albo grupę?" });
    expect(within(invite).getByRole("link", { name: "Załóż organizację" })).toHaveAttribute("href", "/organization");
    expect(await screen.findByRole("link", { name: /^Zarezerwowane\s*1/ })).toHaveAttribute("href", "/items/reserved");
    expect(screen.getByRole("link", { name: "Mój profil: Jan Kowalski" })).toHaveAttribute("href", "/1");
    const rows = screen
      .getAllByRole("list")
      .flatMap((list) => within(list).queryAllByRole("link"))
      .map((link) => [link.textContent, link.getAttribute("href")]);
    expect(rows).toEqual([
      [expect.stringMatching(/^\d+Oddam$/), "/items"],
      [expect.stringMatching(/^\d+Zamienię$/), "/items"],
      [expect.stringMatching(/^\d+Za punkty$/), "/items"],
      ["Zarezerwowane1", "/items/reserved"],
      ["Szukambrak", "/wanted"],
      ["💬 Wiadomości", "/messages"],
      ["🗄️ Archiwum", "/messages/archive"],
      [expect.stringMatching(/^🚫 Zablokowane osoby/), "/messages/blocked"],
      [expect.stringMatching(/^Mój plan/), "/plan"],
      ["Moje lokalizacje", "/places"],
      ["Mój dom", "/family"],
      ["Moje grupybrak", "/groups"],
      ["Moje terminy", "/meetings"],
      ["Moje sceny", "/scenes"],
      ["Powiadomienia e-mail", "/settings"],
      ["❓ Pomoc", "/pomoc"],
      ["📄 Regulamin", "/regulamin"],
      ["🔒 Polityka prywatności", "/privacy"],
      ["🍪 Polityka cookies", "/cookies"],
    ]);
    expect(screen.queryByRole("link", { name: /Prywatność/ })).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Ustawienia" })).getByRole("button", { name: "Wyloguj się" })).toBeInTheDocument();
  });

  it("Konto with an organization shows its card with both names under Profil, Moje grupy and Moje terminy outside", async () => {
    mockOrganizerDefaults();
    vi.mocked(organizationsApi.getMyOrganization).mockResolvedValue({
      id: "1",
      party_id: "1",
      name: "Muzyczne Skrzaty",
      slug: "muzyczne-skrzaty",
      primary_color: null,
      accent_color: null,
      page_layout: "CLASSIC",
      palette_preset: null,
      description: null,
      created_at: "",
      updated_at: "",
      media: [],
    });
    renderPanel("/account");

    expect(await screen.findByRole("link", { name: /^Moje grupy/ })).toHaveAttribute("href", "/groups");
    expect(screen.getByRole("link", { name: /^Moje grupy/ })).toHaveTextContent("1");
    expect(screen.getByRole("link", { name: "Moje terminy" })).toHaveAttribute("href", "/meetings");
    const organization = screen.getByRole("region", { name: "Profil" });
    // The Organization's name arrives with its own read, after the panel.
    await within(organization).findByRole("button", { name: /^Nazwa organizacji/ });
    expect(within(organization).getAllByRole("link").map((link) => link.textContent)).toEqual([
      "MSMuzyczne SkrzatyMoja organizacja · zobacz stronę",
      "Statystyki organizacjiUczestnicy i rzeczy z Twoich spotkań",
    ]);
    expect(within(organization).getByRole("button", { name: /^Nazwa organizacji/ })).toBeInTheDocument();
    expect(within(organization).getByRole("button", { name: /^Twoje imię i nazwisko/ })).toBeInTheDocument();
    expect(within(organization).queryByText("Zmień design")).not.toBeInTheDocument();
  });

  it.each([
    { wants: [makeWant({ status: "EXPIRED" }), makeWant({ id: "want-2", status: "FULFILLED" })], meta: "brak" },
    { wants: [makeWant()], meta: "1 rzecz" },
    {
      wants: [
        makeWant({ match_count: 3, new_match_count: 1 }),
        makeWant({ id: "want-2", match_count: 1, new_match_count: 1 }),
        makeWant({ id: "want-3", status: "EXPIRED" }),
      ],
      meta: "2 rzeczy · 2 nowe dopasowania",
    },
    {
      wants: [makeWant({ match_count: 6, new_match_count: 5 })],
      meta: "1 rzecz · 5 nowych dopasowań",
    },
  ])("Konto counts the active wants and their new matches in the Szukam row: $meta", async ({ wants, meta }) => {
    mockGuestDefaults();
    vi.mocked(wantsApi.getMyWants).mockResolvedValue(wants);
    renderPanel("/account");

    const row = await screen.findByRole("link", { name: /^Szukam/ });
    await waitFor(() => expect(row).toHaveTextContent(`Szukam${meta}`));
    expect(row).toHaveAttribute("href", "/wanted");
  });

  it("Konto shows no meta in the Szukam row when loading the wants fails", async () => {
    mockGuestDefaults();
    vi.mocked(wantsApi.getMyWants).mockRejectedValue(new ApiError(500, "Internal Server Error", null));
    renderPanel("/account");

    const row = await screen.findByRole("link", { name: /^Szukam/ });
    await waitFor(() => expect(wantsApi.getMyWants).toHaveBeenCalled());
    for (let tick = 0; tick < 5; tick += 1) await act(async () => {});
    expect(row).toHaveTextContent(/^Szukam$/);
    expect(row).toHaveAttribute("href", "/wanted");
  });

  it("a Konto sub-page has no 'Wróć' link and keeps the tab bar on Konto", async () => {
    mockGuestDefaults();
    renderPanel("/wanted");

    expect(await screen.findByText(/Zapisz, czego potrzebujesz/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Wróć/ })).not.toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Nawigacja główna" });
    expect(within(nav).getByRole("button", { name: "Konto" })).toHaveAttribute("aria-current", "true");
  });

  it("/wanted lists the caller's wants, each leading to its matches, and adds on /add/wanted", async () => {
    mockGuestDefaults();
    vi.mocked(wantsApi.getMyWants).mockResolvedValue([
      makeWant({ id: "want-7", name: "Kask rowerowy", match_count: 2, new_match_count: 1 }),
    ]);
    renderPanel("/wanted");

    expect(await screen.findByRole("heading", { name: "Kask rowerowy" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Szukam", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "+ Dodaj" })).toHaveAttribute("href", "/add/wanted");
    expect(screen.getByRole("link", { name: "Kask rowerowy" })).toHaveAttribute("href", "/wanted/want-7");
    expect(screen.getByText("2 pasujące rzeczy")).toBeInTheDocument();
    expect(screen.queryByLabelText("Czego szukasz?")).not.toBeInTheDocument();
  });

  it("Dodaj links every tile to its /add page", async () => {
    mockOrganizerDefaults();
    renderPanel("/add");

    expect(await screen.findByRole("link", { name: /^Dodaj rzecz/ })).toHaveAttribute("href", "/add/product");
    const wanted = screen.getByRole("link", { name: /Szukam rzeczy/ });
    expect(wanted).toHaveAttribute("href", "/add/wanted");
    expect(wanted).toHaveTextContent("Damy znać, gdy ktoś doda pasującą");
    expect(wanted).not.toHaveTextContent(/now/);
    expect(screen.getByRole("link", { name: /Termin spotkania/ })).toHaveAttribute("href", "/add/term");
    expect(screen.getByRole("link", { name: /Wydarzenie/ })).toHaveAttribute("href", "/add/event");
  });

  it("the Szukam rzeczy tile shows the new matches of the active wants", async () => {
    mockGuestDefaults();
    vi.mocked(wantsApi.getMyWants).mockResolvedValue([
      makeWant({ match_count: 2, new_match_count: 1 }),
      makeWant({ id: "want-2", match_count: 1, new_match_count: 1 }),
    ]);
    renderPanel("/add");

    const wanted = await screen.findByRole("link", { name: /Szukam rzeczy/ });
    await waitFor(() => expect(wanted).toHaveTextContent("2 nowe"));
    expect(wanted).toHaveAttribute("href", "/add/wanted");
  });

  it("/add/term opened by URL starts on the first group and saves into Spotkania", async () => {
    mockOrganizerDefaults();
    vi.mocked(termsApi.createTerm).mockResolvedValue(TERM_FIXTURE);
    vi.mocked(locationsApi.getMyLocations).mockResolvedValue([PLACE]);
    renderPanel("/add/term");

    const page = await screen.findByRole("region", { name: "Nowy termin" });
    expect(await within(page).findByText("Grupa")).toBeInTheDocument();
    fireEvent.click(within(page).getByRole("button", { name: /Inna\s*data/ }));
    fireEvent.change(within(page).getByLabelText("Data"), { target: { value: "2026-02-01" } });
    fireEvent.change(within(page).getByLabelText("Godzina"), { target: { value: "17:00" } });
    const submit = within(page).getByRole("button", { name: "Dodaj termin" });
    expect(submit).toHaveAttribute("aria-disabled", "true");
    expect(submit).toHaveAccessibleDescription("Brakuje: miejsca");
    fireEvent.click(await within(page).findByRole("button", { name: "Wybierz miejsce" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Gdzie?" })).getByRole("button", { name: new RegExp(PLACE.label) }));
    fireEvent.click(submit);

    await waitFor(() => expect(termsApi.createTerm).toHaveBeenCalledWith(expect.objectContaining({ location_id: PLACE.id })));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Nowy termin" })).not.toBeInTheDocument());
    expect(await screen.findByRole("status")).toHaveTextContent("Dodano termin");
  });

  it("/add/wanted is a panel view with the want form", async () => {
    mockGuestDefaults();
    renderPanel("/add/wanted?name=Kask%20rowerowy");

    expect(await screen.findByRole("heading", { name: "Szukam rzeczy", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Czego szukasz?" })).toHaveValue("Kask rowerowy");
  });

  it("/add/product is a full-screen form with the item form", async () => {
    mockGuestDefaults();
    renderPanel("/add/product");

    const page = await screen.findByRole("region", { name: "Dodaj rzecz" });
    expect(within(page).getByRole("button", { name: "Zapisz jako wersję roboczą" })).toBeInTheDocument();
  });

  it("Dodaj links to the item form and, without groups, sends a term to the new-group page", async () => {
    mockGuestDefaults();
    renderPanel("/add");

    expect(await screen.findByRole("link", { name: /^Dodaj rzecz/ })).toHaveAttribute("href", "/add/product");
    expect(screen.getByRole("link", { name: /Termin spotkania/ })).toHaveAttribute("href", "/groups/new");
  });
});

describe("AppPage — Dodaj › Wydarzenie", () => {
  const EVENT_FIXTURE: eventsApi.EventResponse = {
    id: "ev-1",
    name: "Piknik w parku",
    description: null,
    starts_at: "2026-11-02T17:00:00",
    ends_at: "2026-11-02T19:00:00",
    location: null,
    created_at: "2026-10-29T10:00:00",
    updated_at: "2026-10-29T10:00:00",
    author_slug: "zielony-krag",
  };

  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 29, 12, 0));
    // jsdom has no object URLs; the banner preview needs one.
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:banner"), revokeObjectURL: vi.fn() });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function fillRequired() {
    const page = await screen.findByRole("region", { name: "Nowe wydarzenie" });
    fireEvent.change(within(page).getByLabelText("Nazwa"), { target: { value: "  Piknik w parku  " } });
    fireEvent.click(within(page).getByRole("button", { name: "Pon, 2 listopada" }));
    fireEvent.change(within(page).getByLabelText("Godzina początku"), { target: { value: "17:00" } });
    fireEvent.click(await within(page).findByRole("button", { name: "Wybierz miejsce" }));
    const places = await screen.findByRole("dialog", { name: "Gdzie?" });
    fireEvent.click(within(places).getByRole("button", { name: new RegExp(PLACE.label) }));
    return page;
  }

  it("Dodaj links the Wydarzenie tile to /add/event", async () => {
    mockGuestDefaults();
    renderPanel("/add");

    expect(await screen.findByRole("link", { name: /Wydarzenie/ })).toHaveAttribute("href", "/add/event");
  });

  it("day tiles cover the next five days, and „Inna data” opens the date field", async () => {
    mockGuestDefaults();
    renderPanel("/add/event");

    const page = await screen.findByRole("region", { name: "Nowe wydarzenie" });
    const days = within(page).getByRole("group", { name: "Dzień" });
    expect(within(days).getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual([
      "Dziś, 29 października",
      "Jutro, 30 października",
      "Sob, 31 października",
      "Ndz, 1 listopada",
      "Pon, 2 listopada",
      "Innadata",
    ]);
    fireEvent.click(within(days).getByRole("button", { name: "Jutro, 30 października" }));
    expect(within(days).getByRole("button", { name: "Jutro, 30 października" })).toHaveAttribute("aria-pressed", "true");
    expect(within(page).queryByLabelText("Data")).not.toBeInTheDocument();

    fireEvent.click(within(days).getByRole("button", { name: /Inna\s*data/ }));
    expect(within(page).getByLabelText("Data")).toHaveValue("2026-10-30");
  });

  it("an empty submit shows the field errors and sends nothing", async () => {
    mockGuestDefaults();
    renderPanel("/add/event");

    const page = await screen.findByRole("region", { name: "Nowe wydarzenie" });
    const submit = within(page).getByRole("button", { name: "Dodaj wydarzenie" });
    expect(submit).toHaveAttribute("aria-disabled", "true");
    expect(submit).toHaveAccessibleDescription("Brakuje: nazwy, dnia, godziny i miejsca");
    fireEvent.click(submit);

    expect(await within(page).findByText("Podaj nazwę wydarzenia.")).toBeInTheDocument();
    expect(within(page).getByText("Podaj datę i godzinę początku.")).toBeInTheDocument();
    expect(within(page).getByText("Wybierz miejsce wydarzenia.")).toBeInTheDocument();
    expect(within(page).getByLabelText("Nazwa")).toHaveAttribute("aria-invalid", "true");
    expect(eventsApi.createEvent).not.toHaveBeenCalled();
  });

  it("saves the event and lands on its page with ?saved=1", async () => {
    mockGuestDefaults();
    vi.mocked(locationsApi.getMyLocations).mockResolvedValue([PLACE]);
    vi.mocked(eventsApi.createEvent).mockResolvedValue(EVENT_FIXTURE);
    renderPanel("/add/event");

    const page = await fillRequired();
    fireEvent.click(within(page).getByRole("button", { name: "+ Godzina końca" }));
    fireEvent.change(within(page).getByLabelText("Godzina końca"), { target: { value: "19:00" } });
    expect(within(page).getByRole("button", { name: "Dodaj wydarzenie" })).toHaveAccessibleDescription(
      `Pon 2 lis · 17:00–19:00 · ${PLACE.label}`,
    );
    fireEvent.click(within(page).getByRole("button", { name: "Dodaj wydarzenie" }));

    await waitFor(() =>
      expect(eventsApi.createEvent).toHaveBeenCalledWith({
        name: "Piknik w parku",
        description: null,
        starts_at: "2026-11-02T17:00:00",
        ends_at: "2026-11-02T19:00:00",
        location_id: PLACE.id,
      }),
    );
    expect(await screen.findByText("Adres: /zielony-krag/event/ev-1")).toBeInTheDocument();
    expect(screen.getByText("Zapytanie: ?saved=1")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Nowe wydarzenie" })).not.toBeInTheDocument();
    expect(eventsApi.uploadEventBanner).not.toHaveBeenCalled();
  });

  it("shows the server's message when the save is refused", async () => {
    mockGuestDefaults();
    vi.mocked(locationsApi.getMyLocations).mockResolvedValue([PLACE]);
    vi.mocked(eventsApi.createEvent).mockRejectedValue(
      new ApiError(400, "Bad Request", { message: "Początek nie może być w przeszłości." }),
    );
    renderPanel("/add/event");

    const page = await fillRequired();
    fireEvent.click(within(page).getByRole("button", { name: "Dodaj wydarzenie" }));

    expect(await within(page).findByText("Początek nie może być w przeszłości.")).toBeInTheDocument();
    expect(within(page).getByRole("button", { name: "Dodaj wydarzenie" })).not.toBeDisabled();
  });

  it("a failed banner upload keeps the saved event and offers a retry", async () => {
    mockGuestDefaults();
    vi.mocked(locationsApi.getMyLocations).mockResolvedValue([PLACE]);
    vi.mocked(eventsApi.createEvent).mockResolvedValue(EVENT_FIXTURE);
    vi.mocked(eventsApi.uploadEventBanner)
      .mockRejectedValueOnce(new ApiError(500, "Internal Server Error", {}))
      .mockResolvedValueOnce({ url: "https://cdn.example/banner.webp", status: "PENDING" });
    renderPanel("/add/event");

    const page = await fillRequired();
    const banner = new File(["x"], "baner.png", { type: "image/png" });
    fireEvent.change(within(page).getByLabelText(/Dodaj baner/), { target: { files: [banner] } });
    expect(within(page).getByText("baner.png")).toBeInTheDocument();
    fireEvent.click(within(page).getByRole("button", { name: "Dodaj wydarzenie" }));

    expect(
      await screen.findByText("Nie udało się wysłać banera. Wydarzenie jest zapisane bez banera."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));

    expect(await screen.findByText("Zapytanie: ?saved=1")).toBeInTheDocument();
    expect(screen.getByText("Adres: /zielony-krag/event/ev-1")).toBeInTheDocument();
    expect(eventsApi.uploadEventBanner).toHaveBeenNthCalledWith(2, "ev-1", banner);
    expect(eventsApi.createEvent).toHaveBeenCalledTimes(1);
  });
});
