import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GroupDetailsPage } from "../features/groups/GroupDetailsPage";
import * as groupsApi from "../api/groups";
import * as locationsApi from "../api/locations";
import * as scenesApi from "../api/scenes";
import * as termsApi from "../api/terms";
import { ApiError } from "../api/client";
import type { GroupMemberResponse, GroupResponse } from "../api/groups";
import type { Page } from "../api/pagination";
import type { TermResponse } from "../api/terms";
import { termPublicPath } from "../utils/appHelpers";
import { makeLocality, makeLocationRef, makeLocationResponse } from "./fixtures/locations";
import { makeScene, makeSceneList } from "./fixtures/scenes";
import { createQueryWrapper } from "./queryClient";
import { getTestLocation, renderWithRoute } from "./renderWithRoute";
import type { AppDataContextValue } from "../features/panel/AppDataContext";
import { AppDataContext } from "../features/panel/appDataStore";

vi.mock("../api/groups", () => ({
  getGroup: vi.fn(),
  updateGroup: vi.fn(),
  deleteGroup: vi.fn(),
  getGroupMembers: vi.fn(),
  getJoinCode: vi.fn(),
  regenerateJoinCode: vi.fn(),
}));
vi.mock("../api/terms", () => ({ getGroupTerms: vi.fn() }));
vi.mock("../api/scenes", () => ({ getSceneTemplates: vi.fn(), getMeetingAvatar: vi.fn(), getMyScenes: vi.fn() }));
vi.mock("../api/locations", () => ({ getMyLocations: vi.fn() }));
vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ token: "tok" }) }));
const conversationHook = vi.hoisted(() => ({ openConversation: vi.fn() }));
vi.mock("../hooks/useOpenConversation", () => ({ useOpenConversation: () => conversationHook }));


// jsdom has no navigator.clipboard; call history is wiped by vi.resetAllMocks().
const clipboardWriteText = vi.fn();
Object.assign(navigator, { clipboard: { writeText: clipboardWriteText } });

const GROUP_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";

const group: GroupResponse = {
  id: GROUP_ID,
  party_id: "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e",
  name: "Krąg Maluchy",
  description: null,
  organizer_slug: "maluchy",
  scene_template_id: null,
  scene: null,
  visibility: "PRIVATE",
  created_at: "2026-09-01T10:00:00",
  updated_at: "2026-09-01T10:00:00",
  default_location: makeLocationRef({
    locality: makeLocality({ name: "Warszawa", gmina: "Warszawa", powiat: "Warszawa", voivodeship: "mazowieckie" }),
    label: "Warszawa — ul. Długa 1, Warszawa",
    formatted_address: "ul. Długa 1, Warszawa",
  }),
  default_capacity: 12,
  default_price: null,
  default_payment_url: null,
  default_payment_method: null,
};

const members: GroupMemberResponse[] = [
  {
    party_id: "11111111-1111-4111-8111-111111111111",
    display_name: "Anna Nowak",
    family_name: "Rodzina Nowak",
    terms_attended: 3,
    last_term_on: "2026-09-10T17:00:00",
  },
  {
    party_id: "22222222-2222-4222-8222-222222222222",
    display_name: "Marek Wiśniewski",
    family_name: null,
    terms_attended: 1,
    last_term_on: "2026-10-01T10:00:00",
  },
];

function termsPage(items: TermResponse[]): Page<TermResponse> {
  return { items, total: items.length, page: 1, size: 1 };
}

const BOISKO = makeScene({ id: "s-boisko", name: "Boisko" });
const OGNISKO = makeScene({ id: "s-ognisko", name: "Ognisko" });

// Only the fields GroupDetailsPage reads from the panel state.
const panel = {
  myGroups: [group],
  selectTermGroup: vi.fn(),
  discardGroupEdit: vi.fn(),
  load: vi.fn(),
  showToast: vi.fn(),
};

function renderPage({ leader = false, state }: { leader?: boolean; state?: unknown } = {}) {
  return renderWithRoute(
    leader ? (
      <AppDataContext.Provider value={panel as unknown as AppDataContextValue}>
        <GroupDetailsPage />
      </AppDataContext.Provider>
    ) : (
      <GroupDetailsPage />
    ),
    {
      url: `/groups/${GROUP_ID}`,
      pattern: "/groups/:groupId",
      routes: { "/messages/:id": <p>Wątek rozmowy</p>, "/groups": <p>Moje grupy</p> },
      state,
      wrapper: createQueryWrapper(),
    },
  );
}

describe("GroupDetailsPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(groupsApi.getGroup).mockResolvedValue(group);
    vi.mocked(groupsApi.getGroupMembers).mockResolvedValue(members);
    vi.mocked(groupsApi.getJoinCode).mockRejectedValue(new ApiError(403, "Forbidden", null));
    vi.mocked(termsApi.getGroupTerms).mockResolvedValue(termsPage([]));
    vi.mocked(scenesApi.getSceneTemplates).mockResolvedValue(makeSceneList([BOISKO, OGNISKO]));
    vi.mocked(scenesApi.getMyScenes).mockResolvedValue({ scenes: [], max_scenes: 3 });
    vi.mocked(scenesApi.getMeetingAvatar).mockResolvedValue(null);
    vi.mocked(locationsApi.getMyLocations).mockResolvedValue([]);
    clipboardWriteText.mockResolvedValue(undefined);
  });

  it("renders group details and the member list", async () => {
    renderPage();

    expect(await screen.findByText("2 uczestników · od 1 września 2026")).toBeInTheDocument();
    expect(screen.getByText("Prywatna")).toBeInTheDocument();
    expect(screen.queryByText("Układ")).not.toBeInTheDocument();
    expect(screen.getByText("Warszawa — ul. Długa 1, Warszawa")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Strona organizatora" })).toHaveAttribute(
      "href",
      "/maluchy",
    );

    expect(screen.getByText("Anna Nowak")).toBeInTheDocument();
    expect(screen.getByText("Rodzina Nowak · ostatnio 10 września 2026")).toBeInTheDocument();
    expect(screen.getByText("3 terminy")).toBeInTheDocument();
    expect(screen.getByText("Marek Wiśniewski")).toBeInTheDocument();
    expect(screen.getByText("1 termin")).toBeInTheDocument();
    expect(screen.getByText("ostatnio 1 października 2026")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);

    expect(groupsApi.getGroup).toHaveBeenCalledWith(GROUP_ID);
    expect(groupsApi.getGroupMembers).toHaveBeenCalledWith(GROUP_ID);
  });

  it("shows the fallbacks for a bare group and an empty member list", async () => {
    vi.mocked(groupsApi.getGroup).mockResolvedValue({
      ...group,
      organizer_slug: null,
      default_location: null,
      default_capacity: null,
    });
    vi.mocked(groupsApi.getGroupMembers).mockResolvedValue([]);
    renderPage();

    expect(await screen.findByText(/^Brak uczestników/)).toBeInTheDocument();
    expect(screen.getByText("Nie ustawiono")).toBeInTheDocument();
    expect(screen.getByText("Bez limitu")).toBeInTheDocument();
    expect(screen.getByText("Nikt jeszcze nie zapisał się na żaden termin tej grupy.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Strona organizatora" })).not.toBeInTheDocument();
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
  });

  it("members 403 shows denied", async () => {
    vi.mocked(groupsApi.getGroupMembers).mockRejectedValue(new ApiError(403, "Forbidden", null));
    renderPage();

    expect(await screen.findByText("Nie masz dostępu do tej grupy.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Spróbuj ponownie" })).not.toBeInTheDocument();
  });

  it("unknown group 404 shows notFound", async () => {
    vi.mocked(groupsApi.getGroup).mockRejectedValue(new ApiError(404, "Not Found", null));
    renderPage();

    expect(await screen.findByText("Nie znaleziono tej grupy.")).toBeInTheDocument();
  });

  it("generic error retry refetches", async () => {
    vi.mocked(groupsApi.getGroupMembers)
      .mockRejectedValueOnce(new ApiError(500, "Internal Server Error", null))
      .mockResolvedValue(members);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Spróbuj ponownie" }));

    await waitFor(() => expect(groupsApi.getGroupMembers).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Anna Nowak")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Spróbuj ponownie" })).not.toBeInTheDocument();
  });

  it("shows three members until all are asked for", async () => {
    vi.mocked(groupsApi.getGroupMembers).mockResolvedValue(
      [1, 2, 3, 4].map((n) => ({ ...members[1], party_id: `p-${n}`, display_name: `Osoba ${n}` })),
    );
    renderPage();

    expect(await screen.findAllByRole("listitem")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Pokaż wszystkich (4)" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
  });

  it("offers a member no scene change, settings, stats or delete", async () => {
    renderPage();
    await screen.findByText("Anna Nowak");

    expect(screen.queryByRole("button", { name: /scenę/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Ustawienia grupy" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Statystyki/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Usuń grupę" })).not.toBeInTheDocument();
  });

  describe("group chat", () => {
    it("opens the group chat for the organizer of a PRIVATE group", async () => {
      vi.mocked(groupsApi.getJoinCode).mockResolvedValue({ code: "482913" });
      conversationHook.openConversation.mockResolvedValue("conv-3");
      renderPage();

      fireEvent.click(await screen.findByRole("button", { name: "Czat grupy" }));

      expect(await screen.findByText("Wątek rozmowy")).toBeInTheDocument();
      expect(conversationHook.openConversation).toHaveBeenCalledWith({ kind: "GROUP", id: GROUP_ID });
    });

    it("stays shown when the join-code fetch fails with something other than 403", async () => {
      vi.mocked(groupsApi.getJoinCode).mockRejectedValue(new ApiError(500, "Server Error", null));
      renderPage();

      expect(await screen.findByRole("button", { name: "Czat grupy" })).toBeInTheDocument();
    });

    it("is absent for a member (code 403) and for a PUBLIC group", async () => {
      const { unmount } = renderPage();
      await screen.findByText("Anna Nowak");
      await waitFor(() => expect(groupsApi.getJoinCode).toHaveBeenCalled());
      expect(screen.queryByRole("button", { name: "Czat grupy" })).not.toBeInTheDocument();
      unmount();

      vi.mocked(groupsApi.getGroup).mockResolvedValue({ ...group, visibility: "PUBLIC" });
      renderPage();
      await screen.findByText("Anna Nowak");
      expect(screen.queryByRole("button", { name: "Czat grupy" })).not.toBeInTheDocument();
    });
  });

  describe("organizer settings", () => {
    beforeEach(() => {
      vi.mocked(groupsApi.getJoinCode).mockResolvedValue({ code: "482913" });
      vi.mocked(groupsApi.updateGroup).mockResolvedValue(group);
    });

    async function openRow(name: RegExp) {
      const settings = await screen.findByRole("region", { name: "Ustawienia grupy" });
      fireEvent.click(within(settings).getByRole("button", { name }));
      return screen.getByRole("dialog");
    }

    it("changes the scene in a sheet and takes it back with „Cofnij”", async () => {
      vi.mocked(groupsApi.getGroup).mockResolvedValue({ ...group, scene_template_id: BOISKO.id, scene: BOISKO });
      renderPage({ leader: true });

      fireEvent.click(await screen.findByRole("button", { name: "Zmień scenę" }));
      const sheet = screen.getByRole("dialog", { name: "Scena grupy" });
      fireEvent.click(await within(sheet).findByRole("radio", { name: "Ognisko" }));
      fireEvent.click(within(sheet).getByRole("button", { name: "Ustaw tę scenę" }));

      expect(await screen.findByText("Zmieniono scenę grupy")).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(groupsApi.updateGroup).toHaveBeenCalledWith(GROUP_ID, { name: group.name, scene_template_id: OGNISKO.id });
      expect(panel.discardGroupEdit).toHaveBeenCalled();
      expect(panel.load).toHaveBeenCalledWith({ silent: true });

      fireEvent.click(screen.getByRole("button", { name: "Cofnij" }));
      expect(await screen.findByText("Przywrócono poprzednią scenę")).toBeInTheDocument();
      expect(groupsApi.updateGroup).toHaveBeenLastCalledWith(GROUP_ID, {
        name: group.name,
        scene_template_id: BOISKO.id,
      });
    });

    it("edits the group's scene when it is the organizer's own, else only changes it", async () => {
      const own: scenesApi.MySceneResponse = {
        ...makeScene({ id: "s-own", name: "Mój krąg", is_user_scene: true }),
        blocked: false,
        avatar_uploaded: false,
        usage: { groups: 1, terms: 0 },
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-11-01T00:00:00Z",
      };
      vi.mocked(scenesApi.getMyScenes).mockResolvedValue({ scenes: [own], max_scenes: 3 });
      vi.mocked(groupsApi.getGroup).mockResolvedValue({ ...group, scene_template_id: own.id, scene: own });
      const { unmount } = renderPage({ leader: true });
      expect(await screen.findByRole("link", { name: "Edytuj scenę" })).toHaveAttribute(
        "href",
        `/scenes/s-own?returnTo=${encodeURIComponent(`/groups/${GROUP_ID}`)}`,
      );
      unmount();

      vi.mocked(groupsApi.getGroup).mockResolvedValue({ ...group, scene_template_id: BOISKO.id, scene: BOISKO });
      renderPage({ leader: true });
      expect(await screen.findByRole("button", { name: "Zmień scenę" })).toBeInTheDocument();
      await waitFor(() => expect(scenesApi.getMyScenes).toHaveBeenCalledTimes(2));
      expect(screen.queryByRole("link", { name: "Edytuj scenę" })).not.toBeInTheDocument();
    });

    it("opens the scene sheet with the scene just created in the editor", async () => {
      vi.mocked(scenesApi.getSceneTemplates).mockResolvedValue(makeSceneList([BOISKO, OGNISKO]));
      renderPage({ leader: true, state: { pickedScene: { picker: "group-page-scene", sceneId: OGNISKO.id } } });

      const sheet = await screen.findByRole("dialog", { name: "Scena grupy" });
      expect(await within(sheet).findByRole("radio", { name: "Ognisko" })).toHaveAttribute("aria-checked", "true");
    });

    it("opens the place sheet with the place just created and saves it", async () => {
      const place = makeLocationResponse({
        id: "loc-new",
        locality: makeLocality({ name: "Poznań" }),
        label: "Poznań — ul. Polna 12, Poznań",
      });
      vi.mocked(locationsApi.getMyLocations).mockResolvedValue([place]);
      renderPage({ leader: true, state: { pickedLocation: { picker: "group-page-place", locationId: "loc-new" } } });

      const sheet = await screen.findByRole("dialog", { name: "Gdzie się spotykacie?" });
      expect(await within(sheet).findByRole("button", { name: /Polna 12/ })).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(within(sheet).getByRole("button", { name: "Zapisz" }));
      await waitFor(() =>
        expect(groupsApi.updateGroup).toHaveBeenCalledWith(GROUP_ID, {
          name: group.name,
          default_location_id: "loc-new",
        }),
      );
    });

    it("blocks „Płatne” without a price, then sends the price", async () => {
      renderPage({ leader: true });
      const sheet = await openRow(/^Wstęp/);

      fireEvent.click(within(sheet).getByRole("button", { name: "Płatne" }));
      const save = within(sheet).getByRole("button", { name: "Zapisz" });
      expect(save).toHaveAttribute("aria-disabled", "true");
      expect(save).toHaveAccessibleDescription("Wpisz cenę albo wybierz „Za darmo”.");
      fireEvent.click(save);
      expect(groupsApi.updateGroup).not.toHaveBeenCalled();

      fireEvent.change(within(sheet).getByLabelText("Cena za osobę (zł)"), { target: { value: "65" } });
      fireEvent.click(save);
      await waitFor(() =>
        expect(groupsApi.updateGroup).toHaveBeenCalledWith(GROUP_ID, {
          name: group.name,
          default_price: "65.00",
          default_payment_url: null,
        }),
      );
    });

    it("clears the capacity and changes the visibility", async () => {
      renderPage({ leader: true });
      let sheet = await openRow(/^Ile osób/);
      fireEvent.click(within(sheet).getByRole("switch", { name: "Bez limitu" }));
      fireEvent.click(within(sheet).getByRole("button", { name: "Zapisz" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(groupsApi.updateGroup).toHaveBeenCalledWith(GROUP_ID, { name: group.name, default_capacity: null });

      sheet = await openRow(/^Kto może dołączyć/);
      fireEvent.click(within(sheet).getByRole("button", { name: /^Każdy/ }));
      fireEvent.click(within(sheet).getByRole("button", { name: "Zapisz" }));
      await waitFor(() =>
        expect(groupsApi.updateGroup).toHaveBeenLastCalledWith(GROUP_ID, { name: group.name, visibility: "PUBLIC" }),
      );
    });

    it("keeps the sheet open with the server message when the name is refused", async () => {
      vi.mocked(groupsApi.updateGroup).mockRejectedValue(
        new ApiError(400, "Bad Request", { message: "Nazwa zawiera niedozwolone słowa" }),
      );
      renderPage({ leader: true });
      const sheet = await openRow(/^Nazwa i opis/);
      fireEvent.change(within(sheet).getByLabelText("Nazwa grupy"), { target: { value: "Zła nazwa" } });
      fireEvent.click(within(sheet).getByRole("button", { name: "Zapisz" }));

      expect(await within(sheet).findByRole("alert")).toHaveTextContent("Nazwa zawiera niedozwolone słowa");
      expect(within(sheet).getByLabelText("Nazwa grupy")).toHaveValue("Zła nazwa");
    });

    it("links the stats and deletes the group after confirming", async () => {
      vi.mocked(groupsApi.deleteGroup).mockResolvedValue(undefined);
      renderPage({ leader: true });

      expect(await screen.findByRole("link", { name: "Statystyki grupy" })).toHaveAttribute(
        "href",
        `/groups/${GROUP_ID}/stats`,
      );
      fireEvent.click(screen.getByRole("button", { name: "Usuń grupę" }));
      fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Usuń grupę" }));

      await waitFor(() => expect(getTestLocation().pathname).toBe("/groups"));
      expect(groupsApi.deleteGroup).toHaveBeenCalledWith(GROUP_ID);
      expect(panel.showToast).toHaveBeenCalledWith("Usunięto grupę");
    });
  });

  describe("join code card", () => {
    function term(id: string, occursOn: string): TermResponse {
      return {
        id,
        group_id: GROUP_ID,
        occurs_on: occursOn,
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
    }

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-10-21T12:00:00"));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("shows the code to a PRIVATE organizer and nothing on 403", async () => {
      vi.mocked(groupsApi.getJoinCode).mockResolvedValue({ code: "482913" });
      const { unmount } = renderPage();

      const card = await screen.findByRole("region", { name: "Zaproś do grupy" });
      expect(await within(card).findByText("482 913")).toBeInTheDocument();
      expect(within(card).getByText("Nowe osoby wchodzą z tym kodem.")).toBeInTheDocument();
      expect(groupsApi.getJoinCode).toHaveBeenCalledWith(GROUP_ID);
      unmount();

      vi.mocked(groupsApi.getJoinCode).mockRejectedValue(new ApiError(403, "Forbidden", null));
      renderPage();
      await screen.findByText("Anna Nowak");
      await waitFor(() => expect(groupsApi.getJoinCode).toHaveBeenCalledTimes(2));
      expect(screen.queryByRole("region", { name: "Zaproś do grupy" })).not.toBeInTheDocument();
      expect(screen.queryByText("Zaproś do grupy")).not.toBeInTheDocument();
      expect(termsApi.getGroupTerms).toHaveBeenCalledTimes(1);
    });

    it("a PUBLIC group never asks for a code and shows no card", async () => {
      vi.mocked(groupsApi.getGroup).mockResolvedValue({ ...group, visibility: "PUBLIC" });
      vi.mocked(groupsApi.getJoinCode).mockResolvedValue({ code: "482913" });
      renderPage();

      await screen.findByText("Anna Nowak");
      expect(screen.queryByRole("region", { name: "Zaproś do grupy" })).not.toBeInTheDocument();
      expect(groupsApi.getJoinCode).not.toHaveBeenCalled();
      expect(termsApi.getGroupTerms).not.toHaveBeenCalled();
    });

    it("shows a skeleton while loading and an inline retry on a 500", async () => {
      let rejectFirst: (err: unknown) => void = () => {};
      vi.mocked(groupsApi.getJoinCode)
        .mockImplementationOnce(
          () =>
            new Promise((_resolve, reject) => {
              rejectFirst = reject;
            }),
        )
        .mockResolvedValue({ code: "482913" });
      renderPage({ leader: true });

      const skeleton = await screen.findByRole("region", { name: "Zaproś do grupy" });
      expect(skeleton).toHaveAttribute("aria-busy", "true");

      rejectFirst(new ApiError(500, "Internal Server Error", null));
      expect(await screen.findByText("Nie udało się wczytać kodu dostępu.")).toHaveAttribute("role", "alert");
      expect(screen.queryByText(/500/)).not.toBeInTheDocument();

      const card = screen.getByRole("region", { name: "Zaproś do grupy" });
      fireEvent.click(within(card).getByRole("button", { name: "Spróbuj ponownie" }));
      expect(await screen.findByText("482 913")).toBeInTheDocument();
      expect(groupsApi.getJoinCode).toHaveBeenCalledTimes(2);
    });

    it("copies the raw code and a link to the nearest upcoming term; no link without one", async () => {
      vi.mocked(groupsApi.getJoinCode).mockResolvedValue({ code: "482913" });
      vi.mocked(termsApi.getGroupTerms).mockResolvedValue(termsPage([term("t-today", "2026-10-21T08:00:00")]));
      const { unmount } = renderPage();

      fireEvent.click(await screen.findByRole("button", { name: "Kopiuj kod" }));
      await waitFor(() => expect(clipboardWriteText).toHaveBeenCalledWith("482913"));
      expect(await screen.findByText("Skopiowano kod")).toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent("Skopiowano kod");

      fireEvent.click(await screen.findByRole("button", { name: "Kopiuj link" }));
      await waitFor(() =>
        expect(clipboardWriteText).toHaveBeenLastCalledWith(
          `${window.location.origin}${termPublicPath(group, "t-today")}#code=482913`,
        ),
      );
      expect(await screen.findByText("Skopiowano link")).toBeInTheDocument();
      expect(termsApi.getGroupTerms).toHaveBeenCalledWith(GROUP_ID, "upcoming", 1, 1);
      unmount();

      vi.mocked(termsApi.getGroupTerms).mockResolvedValue(termsPage([]));
      renderPage();
      expect(await screen.findByRole("button", { name: "Kopiuj kod" })).toBeInTheDocument();
      await waitFor(() => expect(termsApi.getGroupTerms).toHaveBeenCalledTimes(2));
      expect(screen.queryByRole("button", { name: "Kopiuj link" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Wygeneruj nowy kod" })).toBeInTheDocument();
    });

    it("regenerates the code after confirming", async () => {
      vi.mocked(groupsApi.getJoinCode).mockResolvedValue({ code: "482913" });
      vi.mocked(groupsApi.regenerateJoinCode).mockResolvedValue({ code: "105377" });
      renderPage();

      fireEvent.click(await screen.findByRole("button", { name: "Wygeneruj nowy kod" }));
      const dialog = screen.getByRole("alertdialog", { name: "Wygenerować nowy kod?" });
      expect(dialog).toHaveAccessibleDescription(
        "Stary kod przestanie działać. Osoby, które już dołączyły, zostają w grupie.",
      );
      fireEvent.click(within(dialog).getByRole("button", { name: "Wygeneruj nowy kod" }));

      expect(await screen.findByText("105 377")).toBeInTheDocument();
      expect(groupsApi.regenerateJoinCode).toHaveBeenCalledWith(GROUP_ID);
      expect(groupsApi.getJoinCode).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
      expect(screen.getByRole("status")).toHaveTextContent("Wygenerowano nowy kod");
    });

    it("keeps the confirm open with the server message when regenerating fails", async () => {
      vi.mocked(groupsApi.getJoinCode).mockResolvedValue({ code: "482913" });
      vi.mocked(groupsApi.regenerateJoinCode).mockRejectedValue(
        new ApiError(409, "Conflict", { message: "Konflikt — spróbuj ponownie" }),
      );
      renderPage();

      fireEvent.click(await screen.findByRole("button", { name: "Wygeneruj nowy kod" }));
      const dialog = screen.getByRole("alertdialog", { name: "Wygenerować nowy kod?" });
      fireEvent.click(within(dialog).getByRole("button", { name: "Wygeneruj nowy kod" }));

      expect(await within(dialog).findByRole("alert")).toHaveTextContent("Konflikt — spróbuj ponownie");
      expect(screen.queryByText(/409 Conflict/)).not.toBeInTheDocument();
      expect(screen.getByRole("alertdialog")).toBeInTheDocument();
      expect(screen.getByText("482 913")).toBeInTheDocument();
    });
  });
});
