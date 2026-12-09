import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as familiesApi from "../api/families";
import * as groupsApi from "../api/groups";
import type { GroupResponse } from "../api/groups";
import * as inventoriesApi from "../api/inventories";
import * as locationsApi from "../api/locations";
import * as organizationsApi from "../api/organizations";
import * as peopleApi from "../api/people";
import * as pledgesApi from "../api/pledges";
import * as pointsApi from "../api/points";
import * as termsApi from "../api/terms";
import { AppDataProvider } from "../features/panel/AppDataContext";
import { AddTermView } from "../features/terms/AddTermView";
import { makeLocationRef, makeLocationResponse } from "./fixtures/locations";
import { createQueryWrapper } from "./queryClient";
import { routeWrapper } from "./renderWithRoute";

vi.mock("../auth/AuthContext", () => ({
  useAuth: () => ({ token: "tok", username: "anna", logout: vi.fn() }),
}));
vi.mock("../api/people", () => ({
  getMyProfile: vi.fn(),
  getLeadershipsForPerson: vi.fn(),
  updateMyProfile: vi.fn(),
  uploadMyAvatar: vi.fn(),
  deleteMyAvatar: vi.fn(),
}));
vi.mock("../api/families", () => ({
  getMyFamilies: vi.fn(),
  getGuardians: vi.fn(),
  getMembershipsForFamily: vi.fn(),
  createLightweightMembers: vi.fn(),
  removeFamilyMember: vi.fn(),
  renameFamily: vi.fn(),
  updateChildBirthYear: vi.fn(),
}));
vi.mock("../api/groups", () => ({
  getGroup: vi.fn(),
  getMyAttendances: vi.fn(),
  createAdditionalMyCircle: vi.fn(),
  deleteGroup: vi.fn(),
  updateGroup: vi.fn(),
}));
vi.mock("../api/inventories", () => ({
  ACTIVE_LOCK_BALANCE_STATUSES: [],
  getMyInventoryItems: vi.fn(),
  getInventoryItemBalance: vi.fn(),
  deleteInventoryItem: vi.fn(),
}));
vi.mock("../api/organizations", () => ({
  getMyOrganization: vi.fn(),
  getMyOrganizationStats: vi.fn(),
  getAdminOrganizationStats: vi.fn(),
}));
vi.mock("../api/pledges", () => ({ getMyPledges: vi.fn(), withdrawPledge: vi.fn() }));
vi.mock("../api/itemListingPreferences", () => ({ setItemListingPreference: vi.fn() }));
vi.mock("../api/locations", () => ({
  getMyLocations: vi.fn(),
  createLocation: vi.fn(),
  updateLocation: vi.fn(),
  deleteLocation: vi.fn(),
}));
vi.mock("../api/points", () => ({ getAttendanceRules: vi.fn() }));
// Plain functions, so they survive `vi.resetAllMocks()`: no published scenes.
vi.mock("../api/scenes", () => ({
  getSceneTemplates: () => Promise.resolve({ templates: [], default_template_id: null }),
  getMeetingAvatar: () => Promise.resolve(null),
  getMyScenes: () => Promise.resolve({ scenes: [], max_scenes: 10 }),
}));
vi.mock("../api/terms", () => ({
  createTerm: vi.fn(),
  createNeededItem: vi.fn(),
  getTerms: vi.fn(),
  getNeededItemsForTerms: vi.fn(),
}));

const place = makeLocationResponse({ id: "loc-1" });
const park = makeLocationResponse({ id: "loc-2", label: "Park Miejski, Kęty" });

const group: GroupResponse = {
  id: "g1",
  party_id: "gp1",
  name: "Mamy z Mokotowa",
  description: null,
  organizer_slug: "mamy",
  scene_template_id: null,
  scene: null,
  visibility: "PUBLIC",
  created_at: "2026-11-01T10:00:00",
  updated_at: "2026-11-01T10:00:00",
  default_location: makeLocationRef({ id: "loc-1" }),
  default_capacity: null,
  default_price: null,
  default_payment_url: null,
  default_payment_method: null,
};

function renderAddTerm() {
  const RouteWrapper = routeWrapper({ url: "/add/term", wrapper: createQueryWrapper() });
  return render(
    <RouteWrapper>
      <AppDataProvider>
        <AddTermView />
      </AppDataProvider>
    </RouteWrapper>,
  );
}

const MY_PROFILE: peopleApi.MyProfileResponse = {
  id: "p1",
  party_id: "p1",
  account_user_id: "u1",
  display_name: "Anna",
  email: null,
  bio: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  is_organizer: false,
  page_layout: "BANNER",
  palette_preset: null,
  primary_color: null,
  accent_color: null,
  media: [],
  email_verified: null,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(peopleApi.getMyProfile).mockResolvedValue(MY_PROFILE);
  vi.mocked(peopleApi.getLeadershipsForPerson).mockResolvedValue([
    { id: "l1", from_role_id: "r1", to_group_id: "g1", organizer_party_id: "p1", valid_from: "2026-01-01", valid_to: null },
  ]);
  vi.mocked(groupsApi.getGroup).mockResolvedValue(group);
  vi.mocked(groupsApi.getMyAttendances).mockResolvedValue([]);
  vi.mocked(inventoriesApi.getMyInventoryItems).mockResolvedValue([]);
  vi.mocked(familiesApi.getMyFamilies).mockResolvedValue([]);
  vi.mocked(organizationsApi.getMyOrganization).mockRejectedValue(new Error("404"));
  vi.mocked(pledgesApi.getMyPledges).mockResolvedValue([]);
  vi.mocked(locationsApi.getMyLocations).mockResolvedValue([place, park]);
  vi.mocked(pointsApi.getAttendanceRules).mockResolvedValue({ levels: [5, 10, 20], min_present: 3, auto_close_days: 7 });
  vi.mocked(termsApi.createTerm).mockResolvedValue({ id: "t1", group_id: "g1", occurs_on: "2026-12-06T10:00:00" } as termsApi.TermResponse);
  vi.mocked(termsApi.createNeededItem).mockResolvedValue({} as Awaited<ReturnType<typeof termsApi.createNeededItem>>);
});

/** Opens a „Dla gości” row's sheet and returns the dialog. */
async function openSheet(row: RegExp) {
  fireEvent.click(await screen.findByRole("button", { name: row }));
  return screen.findByRole("dialog");
}

/** Picks 6 Dec 2026 through „Inna data” and 10:00. */
async function fillWhen() {
  fireEvent.click(await screen.findByRole("button", { name: /Inna\s*data/ }));
  fireEvent.change(screen.getByLabelText("Data"), { target: { value: "2026-12-06" } });
  fireEvent.change(screen.getByLabelText("Godzina"), { target: { value: "10:00" } });
}

/** Waits until the group's place shows in „Gdzie?”. */
async function placeReady() {
  await screen.findByRole("button", { name: "Zmień miejsce" });
}

describe("AddTermView — points for attendance", () => {
  it("defaultsToTheLowestLevel_andSendsIt", async () => {
    renderAddTerm();

    expect(await screen.findByRole("button", { name: /Punkty za obecność.*\+5 pkt/ })).toBeInTheDocument();
    const sheet = await openSheet(/Punkty za obecność/);
    const picker = within(sheet).getByRole("group", { name: "Punkty za obecność" });
    expect(within(picker).getByRole("button", { name: "5" })).toHaveAttribute("aria-pressed", "true");
    expect(within(picker).getAllByRole("button").map((b) => b.textContent)).toEqual(["5", "10", "20"]);
    expect(picker).toHaveAccessibleDescription(
      "Każda obecna osoba dostanie tyle punktów, jeśli przyjdą co najmniej 3 osoby. Możesz zmienić wybór do zatwierdzenia obecności.",
    );
    fireEvent.click(within(sheet).getByRole("button", { name: "Gotowe" }));

    await placeReady();
    await fillWhen();
    fireEvent.click(screen.getByRole("button", { name: "Dodaj termin" }));

    await waitFor(() => expect(termsApi.createTerm).toHaveBeenCalled());
    expect(termsApi.createTerm).toHaveBeenCalledWith(
      expect.objectContaining({
        group_id: "g1",
        occurs_on: "2026-12-06T10:00",
        location_id: "loc-1",
        attendance_points: 5,
        // Always sent on create: `null` = as in the group.
        scene_template_id: null,
      }),
    );
  });

  it("aPickedLevel_isSent", async () => {
    renderAddTerm();

    const sheet = await openSheet(/Punkty za obecność/);
    fireEvent.click(within(sheet).getByRole("button", { name: "20" }));
    expect(within(sheet).getByRole("button", { name: "20" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(sheet).getByRole("button", { name: "Gotowe" }));
    expect(screen.getByRole("button", { name: /Punkty za obecność.*\+20 pkt/ })).toBeInTheDocument();

    await placeReady();
    await fillWhen();
    fireEvent.click(screen.getByRole("button", { name: "Dodaj termin" }));

    await waitFor(() =>
      expect(termsApi.createTerm).toHaveBeenCalledWith(expect.objectContaining({ attendance_points: 20 })),
    );
  });
});

describe("AddTermView — one screen", () => {
  it("says what is missing and keeps „Dodaj termin” from saving until the day and the hour are picked", async () => {
    renderAddTerm();
    await placeReady();

    const submit = screen.getByRole("button", { name: "Dodaj termin" });
    expect(submit).toHaveAttribute("aria-disabled", "true");
    expect(submit).toHaveAccessibleDescription("Brakuje: dnia i godziny");
    fireEvent.click(submit);
    expect(termsApi.createTerm).not.toHaveBeenCalled();

    await fillWhen();
    expect(submit).not.toHaveAttribute("aria-disabled");
    expect(submit).toHaveAccessibleDescription("Ndz 6 gru · 10:00 · Kęty, małopolskie");
  });

  it("„Płatne” needs a price, and the price is sent", async () => {
    renderAddTerm();
    await placeReady();
    await fillWhen();

    const sheet = await openSheet(/Wstęp/);
    fireEvent.click(within(sheet).getByRole("button", { name: "Płatne" }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Gotowe" }));
    expect(screen.getByRole("button", { name: /Wstęp.*Podaj cenę/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dodaj termin" })).toHaveAccessibleDescription("Brakuje: ceny");

    const again = await openSheet(/Wstęp/);
    fireEvent.change(within(again).getByLabelText("Cena za osobę (zł)"), { target: { value: "25" } });
    fireEvent.click(within(again).getByRole("button", { name: "Gotowe" }));
    expect(screen.getByRole("button", { name: /Wstęp.*25,00 zł/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Dodaj termin" }));
    await waitFor(() =>
      expect(termsApi.createTerm).toHaveBeenCalledWith(expect.objectContaining({ price: "25.00", payment_url: null })),
    );
  });

  it("sets a limit of people with the stepper", async () => {
    renderAddTerm();
    await placeReady();
    await fillWhen();
    expect(screen.getByRole("button", { name: /Ile osób\?.*Bez limitu/ })).toBeInTheDocument();

    const sheet = await openSheet(/Ile osób\?/);
    fireEvent.click(within(sheet).getByRole("switch", { name: "Bez limitu" }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Więcej osób" }));
    expect(within(sheet).getByLabelText("Ile osób")).toHaveValue("11");
    fireEvent.click(within(sheet).getByRole("button", { name: "Gotowe" }));
    expect(screen.getByRole("button", { name: /Ile osób\?.*11 os\./ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Dodaj termin" }));
    await waitFor(() => expect(termsApi.createTerm).toHaveBeenCalledWith(expect.objectContaining({ capacity: 11 })));
  });

  it("changes the place in the „Gdzie?” sheet, with the group's place marked", async () => {
    renderAddTerm();
    await placeReady();
    await fillWhen();

    fireEvent.click(screen.getByRole("button", { name: "Zmień miejsce" }));
    const sheet = await screen.findByRole("dialog", { name: "Gdzie?" });
    expect(within(sheet).getByRole("button", { name: /Kęty, małopolskie.*Miejsce grupy/ })).toHaveAttribute("aria-pressed", "true");
    expect(within(sheet).getByRole("link", { name: "+ Nowe miejsce" })).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole("button", { name: /Park Miejski/ }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Park Miejski, Kęty")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Dodaj termin" }));
    await waitFor(() => expect(termsApi.createTerm).toHaveBeenCalledWith(expect.objectContaining({ location_id: "loc-2" })));
  });

  it("adds things to bring with Enter and removes them", async () => {
    renderAddTerm();
    await placeReady();
    await fillWhen();

    const input = screen.getByRole("textbox", { name: "Nowa rzecz do przyniesienia" });
    fireEvent.change(input, { target: { value: "Termos" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.change(input, { target: { value: "Koc" } });
    fireEvent.click(screen.getByRole("button", { name: "Dodaj" }));
    expect(screen.getByRole("list", { name: "Co trzeba przynieść?" })).toHaveTextContent(/Termos.*Koc/);
    fireEvent.click(screen.getByRole("button", { name: "Usuń: Koc" }));

    fireEvent.click(screen.getByRole("button", { name: "Dodaj termin" }));
    await waitFor(() => expect(termsApi.createNeededItem).toHaveBeenCalledTimes(1));
    expect(termsApi.createNeededItem).toHaveBeenCalledWith(expect.objectContaining({ term_id: "t1", name: "Termos" }));
  });
});
