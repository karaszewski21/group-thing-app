import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as categoriesApi from "../api/categories";
import { ApiError } from "../api/client";
import type { Category } from "../api/categories";
import * as localitiesApi from "../api/localities";
import * as searchApi from "../api/search";
import type { SearchPage, SearchQuery, SearchResult } from "../api/search";
import SearchRoutePage from "../app/(public)/search/page";
import { SearchPageError } from "../features/search/SearchRouteStates";
import { SearchView } from "../features/search/SearchView";
import { makeLocality, makeLocalitySearchResult } from "./fixtures/locations";
import { createQueryWrapper, createTestQueryClient } from "./queryClient";
import { getTestLocation, getTestRouter, renderWithRoute } from "./renderWithRoute";

vi.mock("../api/search", () => ({ searchPublic: vi.fn() }));
vi.mock("../api/categories", () => ({ getCategories: vi.fn() }));
vi.mock("../api/localities", () => ({ searchLocalities: vi.fn(), getLocality: vi.fn(), getMajorTowns: vi.fn() }));
vi.mock("../api/scenes", () => ({ getMeetingAvatar: vi.fn(), getSceneTemplates: vi.fn() }));

let mockAuth: { token: string | null; username: string | null } = { token: "test-token", username: "anna" };
vi.mock("../auth/AuthContext", () => ({ useAuth: () => mockAuth }));

const NO_FILTERS: SearchQuery["filters"] = {
  category: null,
  condition: null,
  offer_type: null,
  date_from: null,
  date_to: null,
  locality: null,
  radius: null,
};

function category(id: string, name: string, parent_id: string | null): Category {
  return {
    id,
    name,
    description: null,
    parent_id,
    sort_order: 0,
    product_count: 0,
    size_class: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

const CATEGORIES: Category[] = [category("kids", "Dzieci", null), category("toys", "Zabawki", "kids")];

function product(id: string, title: string, reserved = false, reservedUntil: string | null = null): SearchResult {
  return {
    kind: "product",
    id,
    title,
    subtitle: null,
    href: `/zielony-krag/product/${id}`,
    meta: { mode: "GIFT", points_price: null, condition: "GOOD", thumb_url: null, reserved, reserved_until: reservedUntil, pending_proposals: 0, proposed_by_me: false },
  };
}

function page(items: SearchResult[], otherModeCount = 0, total = items.length): SearchPage {
  return { items, total, page: 1, size: 20, other_mode_count: otherModeCount };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// A 503 is not retried, so the failure shows at once (`useSearch`'s `retry`).
const TIMEOUT_MESSAGE = "Wyszukiwanie trwa zbyt długo. Spróbuj zawęzić zapytanie.";

function timeout(): ApiError {
  return new ApiError(503, "Service Unavailable", { status: 503, error: "Service Unavailable", message: TIMEOUT_MESSAGE });
}

function renderSearch(url: string, client = createTestQueryClient()) {
  return renderWithRoute(<SearchView />, { url, pattern: "/search", wrapper: createQueryWrapper(client) });
}

beforeEach(() => {
  vi.resetAllMocks();
  mockAuth = { token: "test-token", username: "anna" };
  vi.mocked(categoriesApi.getCategories).mockResolvedValue(CATEGORIES);
  vi.mocked(searchApi.searchPublic).mockResolvedValue(page([]));
  vi.mocked(localitiesApi.getMajorTowns).mockResolvedValue([]);
  localStorage.clear();
});

describe("SearchView", () => {
  it("switching the mode keeps q and clears the filters", async () => {
    renderSearch("/search?q=klocki&condition=GOOD&offer_type=GIFT");

    fireEvent.click(await screen.findByRole("tab", { name: "Spotkania" }));

    expect(getTestLocation()).toEqual({ pathname: "/search", search: "?q=klocki&mode=events" });
  });

  it("hides the scope control from a guest and shows it, on Wszędzie, to a member", async () => {
    mockAuth = { token: null, username: null };
    const { unmount } = renderSearch("/search?q=klocki");
    expect(screen.queryByRole("radiogroup", { name: "Zakres" })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(searchApi.searchPublic).toHaveBeenCalledWith(
        { q: "klocki", mode: "items", scope: "all", filters: NO_FILTERS },
        1,
        20,
      ),
    );
    unmount();

    mockAuth = { token: "test-token", username: "anna" };
    renderSearch("/search?q=klocki");
    expect(screen.queryByRole("radiogroup", { name: "Zakres" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Filtry" }));
    const scope = screen.getByRole("radiogroup", { name: "Zakres" });
    expect(within(scope).getByRole("radio", { name: "Wszędzie" })).toHaveAttribute("aria-checked", "true");
    expect(within(scope).getByRole("radio", { name: "Moje grupy" })).toHaveAttribute("aria-checked", "false");

    fireEvent.click(within(scope).getByRole("radio", { name: "Moje grupy" }));
    expect(getTestLocation().search).toBe("?q=klocki&scope=mine");
  });

  it("meetings keep the scope and the dates in the „Filtry” sheet; „Wyczyść” resets them", async () => {
    renderSearch("/search?q=joga&mode=events&scope=mine&date_to=2026-11-21");

    expect(screen.queryByRole("radiogroup", { name: "Zakres" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Od:")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Filtry\s*2$/ }));
    const sheet = await screen.findByRole("dialog", { name: "Filtry" });
    expect(within(sheet).getByRole("radio", { name: "Moje grupy" })).toHaveAttribute("aria-checked", "true");
    expect(within(sheet).getByLabelText("Do:")).toHaveValue("2026-11-21");

    fireEvent.click(within(sheet).getByRole("button", { name: "Wyczyść" }));
    expect(getTestLocation().search).toBe("?q=joga&mode=events");
  });

  it("a picked locality starts at +10 km, takes another radius and survives the mode switch", async () => {
    vi.mocked(localitiesApi.searchLocalities).mockResolvedValue({ results: [makeLocalitySearchResult()], total: 1 });
    renderSearch("/search?q=klocki");

    fireEvent.click(screen.getByRole("button", { name: "Filtry" }));
    const sheet = await screen.findByRole("dialog", { name: "Filtry" });
    fireEvent.change(within(sheet).getByRole("combobox", { name: "Miejscowość" }), { target: { value: "Kę" } });
    fireEvent.click(await within(sheet).findByRole("option", { name: /^Kęty/ }));

    expect(getTestLocation().search).toBe("?q=klocki&locality=0937730&radius=10");
    expect(within(sheet).getByRole("group", { name: "Miejscowość" })).toHaveTextContent("Kęty");
    expect(within(sheet).getByRole("button", { name: "+10 km" })).toHaveAttribute("aria-pressed", "true");
    expect(localitiesApi.getLocality).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(searchApi.searchPublic).toHaveBeenLastCalledWith(
        { q: "klocki", mode: "items", scope: "all", filters: { ...NO_FILTERS, locality: "0937730", radius: 10 } },
        1,
        20,
      ),
    );

    fireEvent.click(within(sheet).getByRole("button", { name: "+25 km" }));
    expect(getTestLocation().search).toBe("?q=klocki&locality=0937730&radius=25");
    fireEvent.click(within(sheet).getByRole("button", { name: "Tylko tu" }));
    expect(getTestLocation().search).toBe("?q=klocki&locality=0937730");

    fireEvent.click(within(sheet).getByRole("button", { name: "Pokaż wyniki" }));
    expect(screen.getByRole("button", { name: /^Filtry\s*1$/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Spotkania" }));
    expect(getTestLocation().search).toBe("?q=klocki&locality=0937730&mode=events");
  });

  it("a locality from the URL is loaded by its id; „Wyczyść” removes it with its radius", async () => {
    vi.mocked(localitiesApi.getLocality).mockResolvedValue(makeLocality());
    renderSearch("/search?mode=events&locality=0937730&radius=25");

    fireEvent.click(screen.getByRole("button", { name: /^Filtry\s*1$/ }));
    const sheet = await screen.findByRole("dialog", { name: "Filtry" });
    expect(await within(sheet).findByRole("group", { name: "Miejscowość" })).toHaveTextContent("Kęty");
    expect(localitiesApi.getLocality).toHaveBeenCalledWith("0937730");
    expect(within(sheet).getByRole("button", { name: "+25 km" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(within(sheet).getByRole("button", { name: "Wyczyść" }));
    expect(getTestLocation().search).toBe("?mode=events");
  });

  it("a larger town is picked from its voivodeship and offered again as the last one", async () => {
    const krakow = makeLocality({ id: "0950463", name: "Kraków", gmina: "Kraków", powiat: "Kraków" });
    const lodz = makeLocality({ id: "0957650", name: "Łódź", gmina: "Łódź", powiat: "Łódź", voivodeship: "łódzkie" });
    vi.mocked(localitiesApi.getMajorTowns).mockResolvedValue([lodz, krakow]);
    const { unmount } = renderSearch("/search?mode=events");

    fireEvent.click(screen.getByRole("button", { name: "Filtry" }));
    const sheet = await screen.findByRole("dialog", { name: "Filtry" });
    expect(within(sheet).queryByRole("button", { name: /^Ostatnio/ })).not.toBeInTheDocument();
    const select = await within(sheet).findByLabelText("Albo wybierz z listy");
    expect(within(sheet).queryByRole("button", { name: "Kraków" })).not.toBeInTheDocument();
    fireEvent.change(select, { target: { value: "małopolskie" } });
    expect(within(sheet).queryByRole("button", { name: "Łódź" })).not.toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole("button", { name: "Kraków" }));

    expect(getTestLocation().search).toBe("?mode=events&locality=0950463&radius=10");
    expect(within(sheet).getByRole("group", { name: "Miejscowość" })).toHaveTextContent("Kraków");
    expect(within(sheet).queryByLabelText("Albo wybierz z listy")).not.toBeInTheDocument();
    unmount();

    renderSearch("/search");
    fireEvent.click(screen.getByRole("button", { name: "Filtry" }));
    const reopened = await screen.findByRole("dialog", { name: "Filtry" });
    fireEvent.click(within(reopened).getByRole("button", { name: "Ostatnio: Kraków, małopolskie" }));

    expect(getTestLocation().search).toBe("?locality=0950463&radius=10");
    expect(localitiesApi.getLocality).not.toHaveBeenCalled();
  });

  it("caps the search input at the backend's 100 characters", async () => {
    renderSearch("/search");

    expect(await screen.findByRole("searchbox")).toHaveAttribute("maxLength", "100");
  });

  it("under 2 characters shows the hint and sends no request", async () => {
    renderSearch("/search?q=k");

    expect(screen.getByText("Wpisz co najmniej 2 znaki albo wyczyść pole, żeby przeglądać.")).toBeInTheDocument();
    await act(() => sleep(400));
    expect(searchApi.searchPublic).not.toHaveBeenCalled();
    expect(screen.queryByText(/pasuj/)).not.toBeInTheDocument();
  });

  it("without q lists the newest items and offers the other mode without a query", async () => {
    vi.mocked(searchApi.searchPublic).mockResolvedValue(page([product("p1", "Klocki")], 3));
    renderSearch("/search");

    expect(await screen.findByText("Ostatnio dodane przedmioty")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zobacz 3 spotkania" })).toBeInTheDocument();
    expect(vi.mocked(searchApi.searchPublic).mock.calls[0][0].q).toBe("");
  });

  it("an empty items list offers the „Szukam” link with q and the filters, without condition and scope, and a highlighted other-mode line", async () => {
    vi.mocked(searchApi.searchPublic).mockResolvedValue(page([], 2));
    vi.mocked(localitiesApi.getLocality).mockResolvedValue(makeLocality());
    renderSearch(
      "/search?q=rowerek%20biegowy&scope=mine&category=toys&condition=GOOD&offer_type=GIFT&locality=0950463&radius=10",
    );

    expect(await screen.findByRole("heading", { name: "Nikt w Twoich grupach tego nie oddaje" })).toBeInTheDocument();
    expect(
      screen.getByText("Damy znać, gdy ktoś doda pasującą rzecz. Możesz też szukać wszędzie."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dodaj do listy „Szukam”" })).toHaveAttribute(
      "href",
      "/add/wanted?name=rowerek+biegowy&category=toys&offer_type=GIFT&locality=0950463&radius=10",
    );
    expect(screen.getByText("0 przedmiotów dla „rowerek biegowy”")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /2 spotkania pasują do „rowerek biegowy”/ })).toHaveAttribute(
      "data-highlighted",
      "true",
    );
  });

  it("the „Szukam” link carries only the values that are set", async () => {
    renderSearch("/search?q=kask");

    expect(await screen.findByRole("heading", { name: "Nikt tego jeszcze nie oddaje" })).toBeInTheDocument();
    expect(screen.getByText("Damy znać, gdy ktoś doda pasującą rzecz.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dodaj do listy „Szukam”" })).toHaveAttribute("href", "/add/wanted?name=kask");
  });

  it("a browse without results links to the plain want form", async () => {
    renderSearch("/search");

    expect(await screen.findByRole("link", { name: "Dodaj do listy „Szukam”" })).toHaveAttribute("href", "/add/wanted");
  });

  it("the other-mode line switches the mode and keeps q", async () => {
    vi.mocked(searchApi.searchPublic).mockResolvedValue(page([product("a", "Klocki drewniane")], 3));
    renderSearch("/search?q=klocki&scope=mine");

    fireEvent.click(await screen.findByRole("button", { name: /3 spotkania pasują do „klocki”/ }));

    expect(getTestLocation()).toEqual({ pathname: "/search", search: "?q=klocki&scope=mine&mode=events" });
  });

  it("renders reserved items with and without the reservation date", async () => {
    vi.mocked(searchApi.searchPublic).mockResolvedValue(
      page([
        product("a", "Kurtka zimowa 104", true, "2026-11-20T17:00:00"),
        product("b", "Śpiworek do wózka", true, null),
        product("c", "Klocki drewniane"),
      ]),
    );
    renderSearch("/search?q=dziecięce");

    expect(await screen.findByText("Zarezerwowana do pt 20 lis")).toBeInTheDocument();
    expect(screen.getByText("Zarezerwowana")).toBeInTheDocument();
    expect(screen.getAllByText(/Zarezerwowana/)).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Klocki drewniane" })).toHaveAttribute("href", "/zielony-krag/product/c");
    expect(screen.getByText("3 przedmioty dla „dziecięce”")).toBeInTheDocument();
  });

  it("restores the URL state on mount and renders meetings by kind", async () => {
    vi.mocked(searchApi.searchPublic).mockResolvedValue(
      page([
        {
          kind: "term",
          id: "t1",
          title: "Wymianka ubranek",
          subtitle: "Fundacja Dobre Ręce",
          href: "/fundacja/term/t1",
          meta: {
            starts_at: "2026-11-19T17:00:00",
            place: "Kraków, Podgórze",
            in_my_groups: true,
            attendance_points: 20,
            scene_avatar: null,
          },
        },
        {
          kind: "organization",
          id: "o1",
          title: "Dziecięcy Świat",
          subtitle: null,
          href: "/dzieciecy-swiat",
          meta: { slug: "dzieciecy-swiat", logo_thumb_url: null, cover_thumb_url: null },
        },
      ]),
    );
    renderSearch("/search?q=dzieci%C4%99ce&mode=events&date_from=2026-11-20");

    expect(screen.getByRole("searchbox")).toHaveValue("dziecięce");
    expect(screen.getByRole("tab", { name: "Spotkania" })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByRole("radiogroup", { name: "Zakres" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Filtry\s*1$/ })).toBeInTheDocument();
    expect(searchApi.searchPublic).toHaveBeenCalledWith(
      { q: "dziecięce", mode: "events", scope: "all", filters: { ...NO_FILTERS, date_from: "2026-11-20" } },
      1,
      20,
    );

    const term = await screen.findByRole("link", { name: /Wymianka ubranek/ });
    expect(term).toHaveAttribute("href", "/fundacja/term/t1");
    expect(term).toHaveTextContent("Spotkanie");
    expect(term).toHaveTextContent("W Twoich grupach");
    expect(term).toHaveTextContent("+20 pkt za obecność");
    expect(term).toHaveTextContent("17:00 · Kraków, Podgórze");
    expect(term).toHaveTextContent("czwartek 19 listopada, Fundacja Dobre Ręce");
    const organization = screen.getByRole("link", { name: /Dziecięcy Świat/ });
    expect(organization).toHaveTextContent("Organizacja");
    expect(organization).toHaveAttribute("href", "/dzieciecy-swiat");
  });

  it("a product is an item tile with its condition and offer, not a meeting tile", async () => {
    vi.mocked(searchApi.searchPublic).mockResolvedValue(page([product("a", "Wózek spacerowy")]));
    renderSearch("/search?q=wózek");

    const tile = (await screen.findByRole("link", { name: "Wózek spacerowy" })).closest("article");
    expect(tile).not.toBeNull();
    expect(tile).toHaveTextContent("Stan: Dobry");
    expect(tile).toHaveTextContent("Oddam");
    expect(tile).not.toHaveTextContent("Spotkanie");
  });

  it("a POINTS product shows its price on the badge", async () => {
    const bike: SearchResult = {
      kind: "product",
      id: "b",
      title: "Rower 16″",
      subtitle: null,
      href: "/zielony-krag/product/b",
      meta: { mode: "POINTS", points_price: 60, condition: "GOOD", thumb_url: null, reserved: false, reserved_until: null, pending_proposals: 0, proposed_by_me: false },
    };
    vi.mocked(searchApi.searchPublic).mockResolvedValue(page([bike]));
    renderSearch("/search?q=rower");

    const tile = (await screen.findByRole("link", { name: "Rower 16″" })).closest("article");
    expect(tile).toHaveTextContent("Za punkty: 60 pkt");
    expect(within(tile as HTMLElement).getByText("Za punkty:")).toHaveClass("sr-only");
  });

  it("the „Za punkty” chip writes offer_type=POINTS and stays pressed", async () => {
    renderSearch("/search?q=rower");

    fireEvent.click(screen.getByRole("button", { name: "Filtry" }));
    const sheet = await screen.findByRole("dialog", { name: "Filtry" });
    const group = within(sheet).getByRole("group", { name: "Rodzaj oferty" });
    expect(within(group).getAllByRole("button").map((chip) => chip.textContent)).toEqual(["Oddam", "Zamienię", "Za punkty"]);
    fireEvent.click(within(group).getByRole("button", { name: "Za punkty" }));

    expect(getTestLocation().search).toBe("?q=rower&offer_type=POINTS");
    await waitFor(() =>
      expect(searchApi.searchPublic).toHaveBeenLastCalledWith(
        { q: "rower", mode: "items", scope: "all", filters: { ...NO_FILTERS, offer_type: "POINTS" } },
        1,
        20,
      ),
    );
    expect(within(group).getByRole("button", { name: "Za punkty" })).toHaveAttribute("aria-pressed", "true");
  });

  it("an event is a meeting tile that reads out its date, without the group or points pills", async () => {
    vi.mocked(searchApi.searchPublic).mockResolvedValue(
      page([
        {
          kind: "event",
          id: "e1",
          title: "Giełda wózków",
          subtitle: "Pracownia Ciekawości",
          href: "/pracownia/event/e1",
          meta: { starts_at: "2026-11-23T11:00:00", place: "ul. Puławska 12", banner_thumb_url: null },
        },
      ]),
    );
    renderSearch("/search?q=wózek&mode=events");

    const tile = await screen.findByRole("link", { name: /Giełda wózków/ });
    expect(tile.closest("article")).toBeNull();
    expect(tile).toHaveTextContent("Wydarzenie");
    expect(tile).toHaveTextContent("poniedziałek 23 listopada, Pracownia Ciekawości");
    expect(tile).toHaveTextContent("11:00 · ul. Puławska 12");
    expect(tile).not.toHaveTextContent("W Twoich grupach");
    expect(tile).not.toHaveTextContent("pkt");
  });

  it("meetings mode renders every kind as a tile in one grid list", async () => {
    vi.mocked(searchApi.searchPublic).mockResolvedValue(
      page([
        {
          kind: "group",
          id: "g1",
          title: "Mamy z Ruczaju",
          subtitle: "Fundacja Dobre Ręce",
          href: "/fundacja/group/g1/terms",
          meta: { description: "Co miesiąc wymieniamy się ubrankami.", next_starts_at: null, in_my_groups: false, scene_avatar: null },
        },
        {
          kind: "group",
          id: "g2",
          title: "Sąsiedzka szafa",
          subtitle: null,
          href: "/fundacja/group/g2/term/t9",
          meta: { description: null, next_starts_at: "2026-11-27T18:00:00", in_my_groups: false, scene_avatar: null },
        },
      ]),
    );
    renderSearch("/search?q=ubranka&mode=events");

    const plain = await screen.findByRole("link", { name: /Sąsiedzka szafa/ });
    expect(plain).toHaveTextContent("Najbliżej: pt 27 lis, 18:00");
    const lists = screen.getAllByRole("list");
    expect(lists).toHaveLength(1);
    expect(lists[0]).toHaveClass("grid", "grid-cols-2", "gap-3", "min-[720px]:grid-cols-3", "min-[1100px]:grid-cols-4");
    expect(within(lists[0]).getAllByRole("link")).toHaveLength(2);
    expect(screen.getByRole("link", { name: /Mamy z Ruczaju/ })).not.toHaveTextContent("Co miesiąc");
  });

  it("a failed first page shows the error instead of an empty state", async () => {
    vi.mocked(searchApi.searchPublic).mockRejectedValue(timeout());
    renderSearch("/search?q=klocki");

    expect(await screen.findByRole("alert")).toHaveTextContent(TIMEOUT_MESSAGE);
    expect(screen.queryByRole("heading", { name: "Nikt w Twoich grupach tego nie oddaje" })).not.toBeInTheDocument();
    expect(screen.queryByText(/pasuj/)).not.toBeInTheDocument();
  });

  it("a failed refresh keeps the results and shows the error above them", async () => {
    const client = createTestQueryClient();
    vi.mocked(searchApi.searchPublic).mockResolvedValue(page([product("a", "Klocki drewniane")]));
    renderSearch("/search?q=klocki", client);
    expect(await screen.findByRole("link", { name: "Klocki drewniane" })).toBeInTheDocument();

    vi.mocked(searchApi.searchPublic).mockRejectedValue(timeout());
    await act(() => client.refetchQueries());

    expect(await screen.findByRole("alert")).toHaveTextContent(TIMEOUT_MESSAGE);
    expect(screen.getByRole("link", { name: "Klocki drewniane" })).toBeInTheDocument();
    expect(screen.getByText("1 przedmiot dla „klocki”")).toBeInTheDocument();
  });

  it("lets a guest pick a category from the public tree", async () => {
    mockAuth = { token: null, username: null };
    renderSearch("/search?q=klocki");

    const tiles = screen.getByRole("group", { name: "Kategoria" });
    fireEvent.click(await within(tiles).findByRole("button", { name: "Dzieci" }));
    await waitFor(() => expect(getTestLocation().search).toBe("?q=klocki&category=kids"));
    expect(within(tiles).queryByRole("button", { name: "Zabawki" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Filtry" }));
    const sheet = await screen.findByRole("dialog", { name: "Filtry" });
    fireEvent.click(within(sheet).getByRole("button", { name: "Zabawki" }));

    await waitFor(() => expect(getTestLocation().search).toBe("?q=klocki&category=toys"));
  });

  it("two filter changes in the same tick both land in the URL", async () => {
    renderSearch("/search?q=klocki");

    fireEvent.click(screen.getByRole("button", { name: "Filtry" }));
    const sheet = await screen.findByRole("dialog", { name: "Filtry" });
    act(() => {
      fireEvent.click(within(sheet).getByRole("button", { name: "Dobry" }));
      fireEvent.click(within(sheet).getByRole("button", { name: "Oddam" }));
    });

    expect(getTestLocation().search).toBe("?q=klocki&condition=GOOD&offer_type=GIFT");
  });

  it("an inverted date range shows an inline error at „Do” and sends no request", async () => {
    renderSearch("/search?q=joga&mode=events&date_from=2026-11-20&date_to=2026-11-19");

    expect(screen.queryByLabelText("Do:")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Filtry/ }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Data „Do” nie może być wcześniejsza niż „Od”.");
    const to = screen.getByLabelText("Do:");
    expect(to).toHaveAttribute("aria-invalid", "true");
    expect(to).toHaveAttribute("aria-describedby", alert.id);
    expect(screen.getByText("Popraw daty, żeby zobaczyć spotkania.")).toBeInTheDocument();
    await act(() => sleep(400));
    expect(searchApi.searchPublic).not.toHaveBeenCalled();

    fireEvent.change(to, { target: { value: "2026-11-21" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(searchApi.searchPublic).toHaveBeenCalledWith(
        {
          q: "joga",
          mode: "events",
          scope: "all",
          filters: { ...NO_FILTERS, date_from: "2026-11-20", date_to: "2026-11-21" },
        },
        1,
        20,
      ),
    );
  });

  it("a subcategory keeps its main tile pressed and counts as a filter; „Wyczyść” goes back to the main category", async () => {
    renderSearch("/search?q=klocki&category=toys&condition=GOOD");

    const tiles = screen.getByRole("group", { name: "Kategoria" });
    expect(await within(tiles).findByRole("button", { name: "Dzieci" })).toHaveAttribute("aria-pressed", "true");
    expect(within(tiles).getByRole("button", { name: "Wszystkie" })).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(screen.getByRole("button", { name: /^Filtry\s*2$/ }));
    const sheet = await screen.findByRole("dialog", { name: "Filtry" });
    expect(within(sheet).getByRole("button", { name: "Zabawki" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(sheet).getByRole("button", { name: "Wyczyść" }));

    expect(getTestLocation().search).toBe("?q=klocki&category=kids");
  });

  it("drops a scope from a guest's URL and the default scope from a member's", async () => {
    mockAuth = { token: null, username: null };
    const { unmount } = renderSearch("/search?q=kar&scope=mine");
    await waitFor(() => expect(getTestLocation().search).toBe("?q=kar"));
    unmount();

    mockAuth = { token: "test-token", username: "anna" };
    renderSearch("/search?q=kar&scope=all");
    await waitFor(() => expect(getTestLocation().search).toBe("?q=kar"));
  });
});

describe("SearchPage", () => {
  afterEach(() => {
    sessionStorage.clear();
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true, writable: true });
  });

  function renderPage(url: string) {
    return renderWithRoute(<SearchRoutePage />, {
      url,
      pattern: "/search",
      routes: { "/": <h1>Start</h1>, "/zielony-krag/product/:id": <h1>Strona rzeczy</h1> },
      wrapper: createQueryWrapper(createTestQueryClient()),
    });
  }

  it("going back from a result keeps the loaded pages and the scroll position", async () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    vi.mocked(searchApi.searchPublic).mockImplementation(async (_query, pageNumber) => ({
      items: [product(`p${pageNumber}`, `Klocki ${pageNumber}`)],
      total: 40,
      page: pageNumber,
      size: 20,
      other_mode_count: 0,
    }));
    renderPage("/search?q=klocki");

    fireEvent.click(await screen.findByRole("button", { name: "Pokaż więcej" }));
    expect(await screen.findByRole("link", { name: "Klocki 2" })).toBeInTheDocument();
    Object.defineProperty(window, "scrollY", { value: 840, configurable: true, writable: true });
    fireEvent.click(screen.getByRole("link", { name: "Klocki 2" }));
    expect(await screen.findByRole("heading", { name: "Strona rzeczy" })).toBeInTheDocument();

    act(() => getTestRouter().navigate(-1));

    expect(await screen.findByRole("link", { name: "Klocki 1" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Klocki 2" })).toBeInTheDocument();
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith(0, 840));
    scrollTo.mockRestore();
  });

  it("while the first page loads, shows result placeholders under „Szukam…”", async () => {
    vi.mocked(searchApi.searchPublic).mockReturnValue(new Promise(() => {}));
    const { container } = renderPage("/search?q=klocki");

    expect(await screen.findByText("Szukam…")).toBeInTheDocument();
    expect(container.querySelector('[role="tabpanel"] [aria-hidden="true"]')).not.toBeNull();
  });

  it("the route error clears the cached searches before „Spróbuj ponownie” re-renders", async () => {
    const client = createTestQueryClient();
    const resetQueries = vi.spyOn(client, "resetQueries");
    const reset = vi.fn();
    renderWithRoute(<SearchPageError reset={reset} />, { url: "/search", wrapper: createQueryWrapper(client) });

    expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się wczytać wyszukiwania.");
    fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));

    await waitFor(() => expect(reset).toHaveBeenCalled());
    expect(resetQueries).toHaveBeenCalledWith({ queryKey: ["search"] });
  });
});
