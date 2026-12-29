import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import * as familiesApi from "../api/families";
import * as groupsApi from "../api/groups";
import * as inventoriesApi from "../api/inventories";
import * as locationsApi from "../api/locations";
import * as organizationsApi from "../api/organizations";
import * as peopleApi from "../api/people";
import * as pledgesApi from "../api/pledges";
import * as scenesApi from "../api/scenes";
import { AppDataProvider } from "../features/panel/AppDataContext";
import { GroupCreateView } from "../features/groups/GroupCreateView";
import { GroupEditView } from "../features/groups/GroupEditView";
import { makeScene, makeSceneList } from "./fixtures/scenes";
import { createQueryWrapper } from "./queryClient";
import { renderWithRoute } from "./renderWithRoute";

vi.mock("../auth/AuthContext", () => ({
  useAuth: () => ({ token: "tok", username: "anna", logout: vi.fn() }),
}));
vi.mock("../api/people", () => ({
  getMyProfile: vi.fn(),
  getLeadershipsForPerson: vi.fn(),
  updateMyProfile: vi.fn(),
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
vi.mock("../api/locations", () => ({
  getMyLocations: vi.fn(),
  createLocation: vi.fn(),
  updateLocation: vi.fn(),
  deleteLocation: vi.fn(),
}));
vi.mock("../api/scenes", () => ({
  getSceneTemplates: vi.fn(),
  getMeetingAvatar: vi.fn(),
  getMyScenes: vi.fn(),
}));
vi.mock("../api/organizations", () => ({
  getMyOrganization: vi.fn(),
  getMyOrganizationStats: vi.fn(),
  getAdminOrganizationStats: vi.fn(),
}));
vi.mock("../api/pledges", () => ({ getMyPledges: vi.fn(), withdrawPledge: vi.fn() }));
vi.mock("../api/itemListingPreferences", () => ({ setItemListingPreference: vi.fn() }));

const GROUP_ID = "6a1b2c3d-4e5f-4a6b-8c7d-0000000000a1";
const OGNISKO = makeScene({ id: "s-ognisko", name: "Ognisko", category: "NEIGHBOURS" });
const HINT = "Widoczny na stronie terminów grupy i w wyszukiwarce. Bez linków i danych kontaktowych.";
const TOO_LONG = "Opis może mieć najwyżej 500 znaków.";

const profile: peopleApi.MyProfileResponse = {
  id: "p1",
  party_id: "party-1",
  account_user_id: "u1",
  display_name: "Anna",
  email: null,
  bio: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  is_organizer: true,
  page_layout: "classic",
  palette_preset: null,
  primary_color: null,
  accent_color: null,
  media: [],
  email_verified: null,
};

const leadership: groupsApi.LeadershipResponse = {
  id: "l1",
  from_role_id: "r1",
  to_group_id: GROUP_ID,
  organizer_party_id: "party-1",
  valid_from: "2026-01-01T00:00:00Z",
  valid_to: null,
};

const group: groupsApi.GroupResponse = {
  id: GROUP_ID,
  party_id: "group-party-1",
  name: "Mamy z Ruczaju",
  description: "Wymieniamy się ubrankami.",
  organizer_slug: "anna",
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

function renderCreate(state?: unknown) {
  return renderWithRoute(
    <AppDataProvider>
      <GroupCreateView />
    </AppDataProvider>,
    { url: "/groups/new", pattern: "/groups/new", wrapper: createQueryWrapper(), state },
  );
}

function renderEdit() {
  return renderWithRoute(
    <AppDataProvider>
      <GroupEditView />
    </AppDataProvider>,
    { url: `/groups/${GROUP_ID}/edit`, pattern: "/groups/:groupId/edit", wrapper: createQueryWrapper() },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(peopleApi.getMyProfile).mockResolvedValue(profile);
  vi.mocked(peopleApi.getLeadershipsForPerson).mockResolvedValue([leadership]);
  vi.mocked(inventoriesApi.getMyInventoryItems).mockResolvedValue([]);
  vi.mocked(familiesApi.getMyFamilies).mockResolvedValue([]);
  vi.mocked(organizationsApi.getMyOrganization).mockRejectedValue(new ApiError(404, "Not Found", null));
  vi.mocked(groupsApi.getMyAttendances).mockResolvedValue([]);
  vi.mocked(groupsApi.getGroup).mockResolvedValue(group);
  vi.mocked(pledgesApi.getMyPledges).mockResolvedValue([]);
  vi.mocked(locationsApi.getMyLocations).mockResolvedValue([]);
  vi.mocked(scenesApi.getSceneTemplates).mockResolvedValue(makeSceneList([OGNISKO], OGNISKO.id));
  vi.mocked(scenesApi.getMeetingAvatar).mockResolvedValue(null);
  vi.mocked(scenesApi.getMyScenes).mockResolvedValue({ scenes: [], max_scenes: 10 });
});

describe("Group form — Scena spotkań", () => {
  it("create: the scene on top shows the default; „Zmień scenę” picks another, which the create request carries", async () => {
    vi.mocked(groupsApi.createAdditionalMyCircle).mockResolvedValue(group);
    const ZABAWA = makeScene({ id: "s-zabawa", name: "Zabawa", category: "NEIGHBOURS" });
    vi.mocked(scenesApi.getSceneTemplates).mockResolvedValue(makeSceneList([OGNISKO, ZABAWA], OGNISKO.id));
    renderCreate();
    const hero = await screen.findByRole("region", { name: "Scena spotkań" });
    expect(await within(hero).findByText(/^Ognisko ·/)).toBeInTheDocument();
    expect(within(hero).queryByRole("link", { name: /Edytuj scenę/ })).not.toBeInTheDocument();

    fireEvent.click(within(hero).getByRole("button", { name: "Zmień scenę" }));
    const sheet = screen.getByRole("dialog", { name: "Scena spotkań" });
    fireEvent.click(await within(sheet).findByRole("radio", { name: "Zabawa" }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Gotowe" }));
    expect(within(hero).getByText(/^Zabawa ·/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Nazwa grupy"), { target: { value: "Mamy z Ruczaju" } });
    fireEvent.click(screen.getByRole("button", { name: "Dodaj grupę" }));
    await waitFor(() =>
      expect(groupsApi.createAdditionalMyCircle).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Mamy z Ruczaju", scene_template_id: ZABAWA.id }),
      ),
    );
  });

  it("create: back from the scene editor the own scene is picked, with „Edytuj scenę” leading back to the editor", async () => {
    const own = { ...makeScene({ id: "s-own", name: "Sala Pomelody", category: "HOME" }), is_user_scene: true };
    vi.mocked(scenesApi.getMyScenes).mockResolvedValue({
      scenes: [{ ...own, blocked: false, avatar_uploaded: false, usage: { groups: 0, terms: 0 }, created_at: "", updated_at: "" }],
      max_scenes: 10,
    });
    renderCreate({ pickedScene: { picker: "new-group-scene", sceneId: own.id } });

    const hero = await screen.findByRole("region", { name: /^Scena spotkań/ });
    expect(await within(hero).findByText(/^Sala Pomelody ·/)).toBeInTheDocument();
    expect(within(hero).getByText("Scena spotkań · Twoja")).toBeInTheDocument();
    expect(within(hero).getByRole("link", { name: /Edytuj scenę/ })).toHaveAttribute(
      "href",
      `/scenes/${own.id}?returnTo=%2Fgroups%2Fnew`,
    );
  });

  it("edit: the PATCH carries the picked scene", async () => {
    vi.mocked(groupsApi.updateGroup).mockResolvedValue(group);
    renderEdit();
    expect(await screen.findByRole("radio", { name: "Domyślna" })).toHaveAttribute("aria-checked", "true");
    // Where the layout select was: after Opis, before Widoczność grupy.
    const picker = screen.getByRole("radiogroup", { name: "Scena spotkań" });
    const follows = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(screen.getByLabelText("Opis").compareDocumentPosition(picker) & follows).toBeTruthy();
    expect(picker.compareDocumentPosition(screen.getByLabelText("Widoczność grupy")) & follows).toBeTruthy();

    fireEvent.click(screen.getByRole("radio", { name: "Ognisko" }));
    fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));

    await waitFor(() =>
      expect(groupsApi.updateGroup).toHaveBeenCalledWith(
        GROUP_ID,
        expect.objectContaining({ name: "Mamy z Ruczaju", scene_template_id: OGNISKO.id }),
      ),
    );
  });
});

describe("Group form — Opis", () => {
  it("counts code points after trim: an emoji counts 1 and surrounding spaces 0", async () => {
    renderCreate();
    const textarea = await screen.findByLabelText("Opis");

    fireEvent.change(textarea, { target: { value: "  ab😀  " } });

    expect(screen.getByText("3 / 500")).toBeInTheDocument();
    expect(screen.getByText(HINT)).toBeInTheDocument();
    expect(textarea).toHaveAttribute("id", "new-group-description");
    expect(textarea).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByText(TOO_LONG)).not.toBeInTheDocument();
  });

  it("the create form places Opis between Nazwa grupy and „Kto może dołączyć?”", async () => {
    renderCreate();
    const description = await screen.findByLabelText("Opis");
    const follows = Node.DOCUMENT_POSITION_FOLLOWING;

    expect(screen.getByLabelText("Nazwa grupy").compareDocumentPosition(description) & follows).toBeTruthy();
    const who = screen.getByRole("heading", { name: "Kto może dołączyć?" });
    expect(description.compareDocumentPosition(who) & follows).toBeTruthy();
  });

  it("the edit form places Opis between Nazwa grupy and Widoczność grupy", async () => {
    renderEdit();
    const description = await screen.findByLabelText("Opis");
    const follows = Node.DOCUMENT_POSITION_FOLLOWING;

    expect(screen.getByLabelText("Nazwa grupy").compareDocumentPosition(description) & follows).toBeTruthy();
    expect(description.compareDocumentPosition(screen.getByLabelText("Widoczność grupy")) & follows).toBeTruthy();
  });

  it("over 500 characters shows the inline alert, marks the textarea invalid and blocks submit", async () => {
    renderCreate();
    fireEvent.change(await screen.findByLabelText("Nazwa grupy"), { target: { value: "Mamy z Ruczaju" } });
    const textarea = screen.getByLabelText("Opis");

    fireEvent.change(textarea, { target: { value: "a".repeat(500) } });
    expect(screen.getByRole("button", { name: "Dodaj grupę" })).not.toHaveAttribute("aria-disabled");

    fireEvent.change(textarea, { target: { value: "a".repeat(501) } });
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(TOO_LONG);
    expect(screen.getByText("501 / 500")).toBeInTheDocument();
    expect(textarea).toHaveAttribute("aria-invalid", "true");
    const describedBy = textarea.getAttribute("aria-describedby")?.split(" ") ?? [];
    expect(describedBy).toContain(alert.id);
    expect(describedBy).toContain(screen.getByText("501 / 500").id);
    expect(screen.getByRole("button", { name: "Dodaj grupę" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("Popraw: opis")).toBeInTheDocument();
  });

  it("the create request sends the trimmed description, and a blank one as null", async () => {
    vi.mocked(groupsApi.createAdditionalMyCircle).mockResolvedValue(group);
    renderCreate();
    fireEvent.change(await screen.findByLabelText("Nazwa grupy"), { target: { value: "Mamy z Ruczaju" } });
    fireEvent.change(screen.getByLabelText("Opis"), { target: { value: "   " } });

    fireEvent.click(screen.getByRole("button", { name: "Dodaj grupę" }));

    await waitFor(() =>
      expect(groupsApi.createAdditionalMyCircle).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Mamy z Ruczaju", description: null }),
      ),
    );
  });

  it("the create request sends a filled description trimmed", async () => {
    vi.mocked(groupsApi.createAdditionalMyCircle).mockResolvedValue(group);
    renderCreate();
    fireEvent.change(await screen.findByLabelText("Nazwa grupy"), { target: { value: "Mamy z Ruczaju" } });
    fireEvent.change(screen.getByLabelText("Opis"), { target: { value: "  Ubranka i zabawki.  " } });

    fireEvent.click(screen.getByRole("button", { name: "Dodaj grupę" }));

    await waitFor(() =>
      expect(groupsApi.createAdditionalMyCircle).toHaveBeenCalledWith(
        expect.objectContaining({ description: "Ubranka i zabawki." }),
      ),
    );
  });

  it("the edit form prefills the description and PATCHes the changed one", async () => {
    vi.mocked(groupsApi.updateGroup).mockResolvedValue(group);
    renderEdit();
    const textarea = await screen.findByLabelText("Opis");
    expect(textarea).toHaveValue("Wymieniamy się ubrankami.");
    expect(textarea).toHaveAttribute("id", "edit-group-description");

    fireEvent.change(textarea, { target: { value: "Nowy opis grupy." } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));

    await waitFor(() =>
      expect(groupsApi.updateGroup).toHaveBeenCalledWith(
        GROUP_ID,
        expect.objectContaining({ name: "Mamy z Ruczaju", description: "Nowy opis grupy." }),
      ),
    );
  });

  it("a server 400 message is shown verbatim in the banner", async () => {
    const message = "Opis grupy narusza zasady społeczności. Zmień go i spróbuj ponownie.";
    vi.mocked(groupsApi.updateGroup).mockRejectedValue(new ApiError(400, "Bad Request", { message }));
    renderEdit();
    await screen.findByLabelText("Opis");

    fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByText(/w moderacji/i)).not.toBeInTheDocument();
  });
});
