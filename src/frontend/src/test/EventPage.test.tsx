import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import * as eventsApi from "../api/events";
import type { EventAttendanceResponse, EventDetailResponse, EventParticipant } from "../api/events";
import { pageFor } from "./appRoutes";
import { eventRouteElement } from "./eventRoute";
import { createQueryWrapper } from "./queryClient";
import { getTestLocation, getTestRouter, renderWithRoute } from "./renderWithRoute";

vi.mock("../api/server", () => ({ getEventOnServer: async () => null }));
vi.mock("../api/events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/events")>()),
  getEvent: vi.fn(),
  deleteEvent: vi.fn(),
  signUpForEvent: vi.fn(),
  withdrawFromEvent: vi.fn(),
}));
let mockAuth: { token: string | null };
vi.mock("../auth/AuthContext", () => ({ useAuth: () => mockAuth }));
const mockChat = { open: vi.fn(), busy: false, error: null };
vi.mock("../hooks/useOpenAndNavigate", () => ({ useOpenAndNavigate: () => mockChat }));

// jsdom has no navigator.clipboard; call history is wiped by vi.resetAllMocks().
const clipboardWriteText = vi.fn();
Object.assign(navigator, { clipboard: { writeText: clipboardWriteText } });

const EVENT_ID = "ev-1";
const PAGE_PATH = `/zielony-krag/event/${EVENT_ID}`;
const OTHER_EVENT_ID = "ev-2";
const NEUTRAL_EMPTY_COPY = "Na razie jest tylko organizator.";

const AUTHOR: EventParticipant = {
  party_id: "p-author",
  display_name: "Fundacja Zielony Krąg",
  is_author: true,
  is_me: false,
  items: [{ item_id: "it-1", product_name: "Pluszowy miś", mode: "GIFT", points_price: null, thumb_url: null, added_at: "2026-10-30T09:00:00", reservation: null, pending_proposals: 0, proposed_by_me: false, is_featured: false }],
  items_total: 1,
};
const ME: EventParticipant = {
  party_id: "p-me",
  display_name: "Kasia",
  is_author: false,
  is_me: true,
  items: [],
  items_total: 0,
};

function event(overrides: Partial<EventDetailResponse> = {}): EventDetailResponse {
  return {
    id: EVENT_ID,
    name: "Piknik w parku",
    description: "Kocyki i lemoniada",
    starts_at: "2026-11-02T14:00:00",
    ends_at: "2026-11-02T18:00:00",
    location: null,
    created_at: "",
    updated_at: "",
    author_slug: "zielony-krag",
    banner_url: "https://cdn.test/events/ev-1/b/w1600.webp",
    attendee_count: 0,
    is_author: false,
    author_display_name: "Fundacja Zielony Krąg",
    organization: null,
    participants: [AUTHOR],
    is_attending: false,
    has_ended: false,
    open_reservations: null,
    ...overrides,
  };
}

const ATTENDANCE: EventAttendanceResponse = {
  id: "att-1",
  event_id: EVENT_ID,
  user_profile_id: "prof-9",
};

const EVENT_PAGE = await eventRouteElement(PAGE_PATH);

function renderPage(url = PAGE_PATH) {
  return renderWithRoute(EVENT_PAGE, {
    url,
    pattern: "/:slug/event/:eventId",
    routes: { "/meetings": <p>Strona spotkań</p> },
    wrapper: createQueryWrapper(),
  });
}

/** `a` comes before `b` in document order. */
function expectBefore(a: Element, b: Element) {
  expect(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  mockAuth = { token: null };
});

afterEach(() => {
  vi.useRealTimers();
});

describe("EventPage", () => {
  it("shows the shared place card under the date card: locality, address and a Maps link with the place id", async () => {
    vi.mocked(eventsApi.getEvent).mockResolvedValue(
      event({
        location: {
          id: "loc-1",
          locality: { id: "0986283", name: "Kęty", kind: "TOWN", gmina: "Kęty", powiat: "oświęcimski", voivodeship: "małopolskie" },
          label: "Kęty — ul. Sobieskiego 1",
          formatted_address: "ul. Sobieskiego 1",
          google_place_id: "ChIJ-kety",
          deleted_at: null,
        },
      }),
    );
    renderPage();

    const when = await screen.findByRole("region", { name: "Termin wydarzenia" });
    const place = screen.getByRole("region", { name: "Gdzie?" });
    expectBefore(when, place);
    expect(place).toHaveTextContent("Kętyul. Sobieskiego 1gm. Kęty, pow. oświęcimski, małopolskie");
    expect(within(place).getByRole("link", { name: "Otwórz w Mapach (nowa karta)" })).toHaveAttribute(
      "href",
      expect.stringContaining("query_place_id=ChIJ-kety"),
    );
  });

  it("shows an anonymous visitor the page in order (banner first), the empty copy and the sign-up footer, without chat", async () => {
    vi.mocked(eventsApi.getEvent).mockResolvedValue(event());
    renderPage();

    const heading = await screen.findByRole("heading", { name: "Piknik w parku", level: 1 });
    const banner = screen.getByRole("img", { name: "Baner wydarzenia Piknik w parku" });
    const when = screen.getByRole("region", { name: "Termin wydarzenia" });
    const description = screen.getByText("Kocyki i lemoniada");
    const list = screen.getByRole("region", { name: "Zapisani i ich rzeczy" });
    const footer = screen.getByRole("button", { name: "＋ Zapisz się" });
    [banner, heading, when, footer, description, list].reduce((prev, next) => {
      expectBefore(prev, next);
      return next;
    });
    expect(within(list).getByText("Organizator")).toBeInTheDocument();
    expect(
      screen.getByText("Na razie jest tylko organizator. Zapisz się jako pierwsza osoba i pokaż, co przyniesiesz do wymiany."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Czat wydarzenia/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Edytuj/ })).not.toBeInTheDocument();
  });

  it("shows the description in the O wydarzeniu section, and neither section without them", async () => {
    vi.mocked(eventsApi.getEvent).mockResolvedValueOnce(event());
    const { unmount } = renderPage();
    const opis = await screen.findByRole("region", { name: "O wydarzeniu" });
    expect(within(opis).getByText("Kocyki i lemoniada")).toBeInTheDocument();
    unmount();

    vi.mocked(eventsApi.getEvent).mockResolvedValueOnce(event({ description: null, location: null }));
    renderPage();
    await screen.findByRole("heading", { name: "Piknik w parku", level: 1 });
    expect(screen.queryByRole("region", { name: "O wydarzeniu" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Gdzie?" })).not.toBeInTheDocument();
  });

  it("a 404 shows the route's not-found page", async () => {
    vi.mocked(eventsApi.getEvent).mockRejectedValue(new ApiError(404, "Not Found", null));
    renderPage();

    expect(await screen.findByText("Nie znaleziono wydarzenia.")).toBeInTheDocument();
  });

  it("a failed first load shows the route's error, whose retry reads the event again", async () => {
    vi.mocked(eventsApi.getEvent)
      .mockRejectedValueOnce(new ApiError(500, "Server Error", null))
      .mockResolvedValueOnce(event());
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się wczytać wydarzenia");
    fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));

    expect(await screen.findByRole("heading", { name: "Piknik w parku", level: 1 })).toBeInTheDocument();
  });

  it("shows each participant's newest items with plain product links and Pokaż więcej to their items page", async () => {
    const bartek: EventParticipant = {
      party_id: "p-bartek",
      display_name: "Bartek K.",
      is_author: false,
      is_me: false,
      items: [
        { item_id: "it-7", product_name: "Kurtka", mode: "GIFT", points_price: null, thumb_url: null, added_at: "2026-10-30T09:00:00", reservation: null, pending_proposals: 0, proposed_by_me: false, is_featured: false },
        { item_id: "it-6", product_name: "Rowerek", mode: "SWAP", points_price: null, thumb_url: null, added_at: "2026-10-28T09:00:00", reservation: null, pending_proposals: 0, proposed_by_me: false, is_featured: false },
        { item_id: "it-5", product_name: "Carcassonne", mode: "GIFT", points_price: null, thumb_url: null, added_at: "2026-10-24T09:00:00", reservation: null, pending_proposals: 0, proposed_by_me: false, is_featured: false },
      ],
      items_total: 12,
    };
    vi.mocked(eventsApi.getEvent).mockResolvedValue(event({ attendee_count: 1, participants: [AUTHOR, bartek] }));
    renderPage();

    const list = await screen.findByRole("region", { name: "Zapisani i ich rzeczy" });
    const [authorRow, bartekRow] = within(list).getAllByRole("listitem");
    expect(within(authorRow).getByRole("link", { name: /Pluszowy miś/ })).toHaveAttribute(
      "href",
      "/p-author/product/it-1",
    );
    expect(within(authorRow).queryByRole("link", { name: /Pokaż więcej/ })).not.toBeInTheDocument();
    expect(within(bartekRow).getByRole("link", { name: /Kurtka/ })).toHaveAttribute(
      "href",
      "/p-bartek/product/it-7",
    );
    expect(within(bartekRow).getByRole("link", { name: "Pokaż więcej (12)" })).toHaveAttribute(
      "href",
      "/p-bartek/items",
    );
    expect(within(list).queryByRole("button", { name: /Pokaż wszystkie/ })).not.toBeInTheDocument();
  });

  it("an anonymous visitor gets the login/register sheet instead of signing up, and stays on the page", async () => {
    vi.mocked(eventsApi.getEvent).mockResolvedValue(event());
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "＋ Zapisz się" }));
    const sheet = screen.getByRole("dialog", { name: "Zapisz się" });
    expect(within(sheet).getByText(/Zapisy na wydarzenie wymagają konta/)).toBeInTheDocument();
    expect(within(sheet).getByRole("tab", { name: "Zaloguj się" })).toHaveAttribute("aria-selected", "true");
    expect(within(sheet).getByLabelText("Hasło")).toBeInTheDocument();
    expect(within(sheet).queryByRole("link", { name: /Zaloguj/ })).not.toBeInTheDocument();
    expect(within(sheet).queryByLabelText("Twoje imię")).not.toBeInTheDocument();

    fireEvent.click(within(sheet).getByRole("tab", { name: "Załóż konto" }));
    expect(within(sheet).getByRole("tabpanel", { name: "Załóż konto" })).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "Załóż konto" })).toBeInTheDocument();
    expect(within(sheet).queryByRole("button", { name: "Organizator" })).not.toBeInTheDocument();
    expect(eventsApi.signUpForEvent).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Piknik w parku", level: 1 })).toBeInTheDocument();
  });

  it("?saved=1 shows the saved toast once the event loads and strips the param, keeping the scroll", async () => {
    vi.mocked(eventsApi.getEvent).mockResolvedValue(event());
    renderPage(`${PAGE_PATH}?saved=1`);

    expect(await screen.findByRole("status")).toHaveTextContent("Wydarzenie „Piknik w parku” zapisane");
    await waitFor(() => expect(getTestLocation()).toEqual({ pathname: PAGE_PATH, search: "" }));
    expect(getTestRouter().calls.at(-1)).toMatchObject({ method: "replace", url: PAGE_PATH, scroll: false });
  });

  it("an event of another author redirects to the author's slug, keeping the query", async () => {
    vi.mocked(eventsApi.getEvent).mockResolvedValue(event());
    renderPage(`/ania/event/${EVENT_ID}?saved=1`);

    await waitFor(() =>
      expect(getTestRouter().calls).toContainEqual(
        expect.objectContaining({ method: "replace", url: `${PAGE_PATH}?saved=1` }),
      ),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("Wydarzenie „Piknik w parku” zapisane");
  });

  it("links the header chip to the organization, else to the author's person profile", async () => {
    vi.mocked(eventsApi.getEvent).mockResolvedValueOnce(event());
    const { unmount } = renderPage();
    await screen.findByRole("heading", { name: "Piknik w parku", level: 1 });
    expect(screen.getAllByRole("link", { name: /Fundacja Zielony Krąg/ })[0]).toHaveAttribute("href", "/p-author");
    unmount();

    vi.mocked(eventsApi.getEvent).mockResolvedValueOnce(
      event({
        organization: { name: "Fundacja Zielony Krąg", primary_color: null, accent_color: null, palette_preset: null },
      }),
    );
    renderPage();
    expect(await screen.findByRole("link", { name: /Fundacja Zielony Krąg/ })).toHaveAttribute("href", "/zielony-krag");
  });

  it("an attendee sees the chat row and themself, and withdraws after confirming", async () => {
    mockAuth = { token: "t" };
    vi.mocked(eventsApi.getEvent).mockResolvedValue(
      event({ is_attending: true, attendee_count: 1, participants: [AUTHOR, ME] }),
    );
    vi.mocked(eventsApi.withdrawFromEvent).mockResolvedValue(undefined);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: /Czat wydarzenia/ }));
    expect(mockChat.open).toHaveBeenCalledWith({ kind: "EVENT", id: EVENT_ID });
    expect(screen.getByText("To Ty")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Wypisz się" }));
    const dialog = screen.getByRole("alertdialog", { name: "Wypisać się z wydarzenia?" });
    expect(dialog).toHaveAccessibleDescription("Znikniesz z listy zapisanych i stracisz dostęp do czatu wydarzenia.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Wypisz się" }));

    await waitFor(() => expect(eventsApi.withdrawFromEvent).toHaveBeenCalledWith(EVENT_ID));
    expect(await screen.findByRole("status")).toHaveTextContent("Wypisano z wydarzenia");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("the author gets their open reservations, the edit link and the chat instead of 'Zapisz się'", async () => {
    mockAuth = { token: "t" };
    vi.mocked(eventsApi.getEvent).mockResolvedValue(
      event({ is_author: true, open_reservations: { total: 3, swaps: 1 } }),
    );
    renderPage();

    const card = await screen.findByRole("region", { name: "Termin wydarzenia" });
    expect(within(card).getByText("To Twoje wydarzenie")).toBeInTheDocument();
    expect(within(card).getByText("Otwarte rezerwacje · 3")).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: /Edytuj wydarzenie/ })).toHaveAttribute(
      "href",
      `/events/${EVENT_ID}/edit`,
    );
    expect(within(card).getByRole("button", { name: /Czat wydarzenia/ })).toBeInTheDocument();
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Zapisz się/ })).not.toBeInTheDocument();
    expect(screen.getByText(NEUTRAL_EMPTY_COPY)).toBeInTheDocument();
  });

  it("once the event has ended, a visitor gets a notice and the organizer's page, without the calendar", async () => {
    vi.mocked(eventsApi.getEvent).mockResolvedValue(event({ has_ended: true }));
    renderPage();

    const card = await screen.findByRole("region", { name: "Termin wydarzenia" });
    expect(within(card).getByRole("status")).toHaveTextContent("Wydarzenie się zakończyło");
    expect(within(card).queryByRole("button", { name: /Dodaj do kalendarza/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "＋ Zapisz się" })).not.toBeInTheDocument();
    expect(screen.getByText(NEUTRAL_EMPTY_COPY)).toBeInTheDocument();
  });

  it("a logged-in visitor signs up with one click, without the account sheet, and gets a toast", async () => {
    mockAuth = { token: "t" };
    vi.mocked(eventsApi.getEvent).mockResolvedValue(event());
    vi.mocked(eventsApi.signUpForEvent).mockResolvedValue(ATTENDANCE);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "＋ Zapisz się" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Zapisano na wydarzenie");
    expect(eventsApi.signUpForEvent).toHaveBeenCalledWith(EVENT_ID);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Kopiuj link copies the slug URL of the event and confirms with a toast", async () => {
    vi.mocked(eventsApi.getEvent).mockResolvedValue(event());
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Kopiuj link" }));

    expect(clipboardWriteText).toHaveBeenCalledWith(`${window.location.origin}${PAGE_PATH}`);
    expect(await screen.findByRole("status")).toHaveTextContent("Skopiowano link");
  });

  it("the author's delete is blocked with a count hint while people are signed up", async () => {
    mockAuth = { token: "t" };
    const guest: EventParticipant = {
      party_id: "p-2",
      display_name: "Ola",
      is_author: false,
      is_me: false,
      items: [],
      items_total: 0,
    };
    vi.mocked(eventsApi.getEvent).mockResolvedValue(
      event({
        is_author: true,
        attendee_count: 2,
        participants: [AUTHOR, ME, guest],
        open_reservations: { total: 2, swaps: 0 },
      }),
    );
    renderPage();

    const remove = await screen.findByRole("button", { name: "Usuń" });
    expect(remove).toHaveAttribute("aria-disabled", "true");
    expect(remove).toHaveAccessibleDescription("Nie można usunąć — zapisały się już 2 osoby.");
    fireEvent.click(remove);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(eventsApi.deleteEvent).not.toHaveBeenCalled();
  });

  it("before the start, deleting an event with open reservations warns with the counts and cancels them", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 1, 12, 0));
    mockAuth = { token: "t" };
    vi.mocked(eventsApi.getEvent).mockResolvedValue(
      event({ is_author: true, open_reservations: { total: 3, swaps: 1 } }),
    );
    vi.mocked(eventsApi.deleteEvent).mockResolvedValue(undefined);
    renderPage();

    const remove = await screen.findByRole("button", { name: "Usuń" });
    expect(remove).not.toHaveAttribute("aria-disabled");
    fireEvent.click(remove);
    const dialog = await screen.findByRole("alertdialog", { name: "Usunąć wydarzenie?" });
    expect(dialog).toHaveAccessibleDescription(
      "Na tym wydarzeniu są 3 otwarte rezerwacje (w tym 1 zamiana). Usunięcie je anuluje — rzeczy wrócą do właścicieli, a obie strony dostaną powiadomienie.",
    );
    expect(within(dialog).getByRole("button", { name: "Anuluj" })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Usuń i anuluj rezerwacje" }));

    await waitFor(() => expect(eventsApi.deleteEvent).toHaveBeenCalledWith(EVENT_ID));
    expect(await screen.findByText("Strona spotkań")).toBeInTheDocument();
  });

  it("after the start, the author's delete is blocked while reservations are open", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 2, 15, 0));
    mockAuth = { token: "t" };
    vi.mocked(eventsApi.getEvent).mockResolvedValue(
      event({ is_author: true, open_reservations: { total: 1, swaps: 0 } }),
    );
    renderPage();

    const remove = await screen.findByRole("button", { name: "Usuń" });
    expect(remove).toHaveAttribute("aria-disabled", "true");
    expect(remove).toHaveAccessibleDescription(
      "Nie można usunąć — wydarzenie się rozpoczęło i ma otwarte rezerwacje",
    );
    fireEvent.click(remove);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(eventsApi.deleteEvent).not.toHaveBeenCalled();
  });

  it("after a logout the author's data stays read-only until the refetch, without chat or author card", async () => {
    mockAuth = { token: "t" };
    vi.mocked(eventsApi.getEvent).mockResolvedValueOnce(event({ is_author: true }));
    const { rerender } = renderPage();
    expect(await screen.findByRole("link", { name: /Edytuj/ })).toBeInTheDocument();

    vi.mocked(eventsApi.getEvent).mockReturnValueOnce(new Promise<EventDetailResponse>(() => {}));
    mockAuth = { token: null };
    rerender(await eventRouteElement(PAGE_PATH));

    await waitFor(() => expect(screen.queryByRole("link", { name: /Edytuj/ })).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "Piknik w parku", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Zapisani i ich rzeczy" })).toBeInTheDocument();
    expect(screen.queryByText("To Twoje wydarzenie")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Czat wydarzenia/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Zapisz się/ })).not.toBeInTheDocument();
    expect(eventsApi.getEvent).toHaveBeenCalledTimes(2);
  });

  it("navigating to another event drops the previous event's sheet state", async () => {
    vi.mocked(eventsApi.getEvent).mockImplementation(async (id) =>
      id === OTHER_EVENT_ID ? event({ id: OTHER_EVENT_ID, name: "Bazar zimowy" }) : event(),
    );
    const { rerender } = renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "＋ Zapisz się" }));
    expect(screen.getByRole("dialog", { name: "Zapisz się" })).toBeInTheDocument();

    rerender(await eventRouteElement(`/zielony-krag/event/${OTHER_EVENT_ID}`));

    expect(await screen.findByRole("heading", { name: "Bazar zimowy", level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "＋ Zapisz się" })).toBeInTheDocument();
  });

  it("is routed only at /:slug/event/:id; the old /events/:id page route is gone but edit stays", () => {
    expect(pageFor(PAGE_PATH)?.pattern).toBe("/:slug/event/:eventId");
    expect(pageFor(`/events/${EVENT_ID}`)).toBeNull();
    expect(pageFor(`/events/${EVENT_ID}/edit`)?.pattern).toBe("/events/:eventId/edit");
  });
});
