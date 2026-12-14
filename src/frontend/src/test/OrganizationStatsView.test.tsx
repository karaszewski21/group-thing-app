import { fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MyOrganizationResponse, OrganizationOwnerStats, OrganizationTraffic } from "../api/organizations";
import { OrganizationStatsView } from "../features/account/OrganizationStatsView";
import { renderWithRoute } from "./renderWithRoute";

interface HookResult<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

const organization = vi.hoisted(
  (): HookResult<Pick<MyOrganizationResponse, "name">> => ({ data: null, loading: false, error: null, refetch: async () => {} }),
);
const stats = vi.hoisted((): HookResult<OrganizationOwnerStats> => ({ data: null, loading: false, error: null, refetch: async () => {} }));
const statsEnabled = vi.hoisted(() => ({ calls: [] as boolean[] }));

vi.mock("../hooks/useMyOrganization", () => ({ useMyOrganization: () => organization }));
vi.mock("../hooks/useOrganizationStats", () => ({
  useMyOrganizationStats: (enabled: boolean) => {
    statsEnabled.calls.push(enabled);
    return stats;
  },
}));

const NUMBERS: OrganizationOwnerStats = {
  has_past_meetings: true,
  attendees: { all_time: 146, last_30_days: 38 },
  returning: { all_time: 52, last_30_days: 21 },
  items_given: { all_time: 310, last_30_days: 64 },
  items_swapped: { all_time: 88, last_30_days: 12 },
  traffic: null,
};

const TRAFFIC: OrganizationTraffic = {
  page_views_90d: 12500,
  visits_90d: 980,
  sources_90d: [
    { source: "facebook.com", visits: 400 },
    { source: "bezposrednio", visits: 330 },
    { source: "inne", visits: 21 },
  ],
};

function renderPage() {
  return renderWithRoute(<OrganizationStatsView />, { url: "/organization/stats" });
}

describe("OrganizationStatsView", () => {
  beforeEach(() => {
    Object.assign(organization, { data: { name: "Muzyczne Skrzaty" }, loading: false, error: null });
    Object.assign(stats, { data: NUMBERS, loading: false, error: null, refetch: vi.fn(async () => {}) });
    statsEnabled.calls = [];
  });

  it("shows four tiles with the all-time number, the 30-day badge and the footnote", () => {
    renderPage();

    expect(screen.getByRole("link", { name: "‹ Konto" })).toHaveAttribute("href", "/account");
    expect(screen.getByRole("heading", { level: 1, name: "Statystyki" })).toBeInTheDocument();
    expect(screen.getByText("Muzyczne Skrzaty")).toBeInTheDocument();
    expect(screen.getByText(/widzisz je tylko Ty/)).toBeInTheDocument();
    const tiles = within(screen.getByRole("list", { name: "Liczby" })).getAllByRole("listitem");
    expect(tiles.map((tile) => tile.textContent)).toEqual([
      "Uczestnicy146+38 w 30 dni",
      "Powracający52+21 w 30 dni",
      "Rzeczy oddane310+64 w 30 dni",
      "Rzeczy wymienione88+12 w 30 dni",
    ]);
    expect(screen.getByText(/Duża liczba to wszystko od początku/)).toBeInTheDocument();
  });

  it("shows the page traffic after the tiles: views, visits and the sources", () => {
    stats.data = { ...NUMBERS, traffic: TRAFFIC };
    renderPage();

    const section = screen.getByRole("region", { name: "Twoja strona (90 dni)" });
    const tiles = within(section).getByRole("list", { name: "Ruch na stronie" });
    expect(within(tiles).getAllByRole("listitem").map((tile) => tile.textContent)).toEqual([
      "12 500wyświetleń strony",
      "980wizyt",
    ]);
    const sources = within(section).getByRole("list", { name: "Skąd przychodzą odwiedzający" });
    expect(within(sources).getAllByRole("listitem").map((row) => row.textContent)).toEqual([
      "facebook.com400",
      "bezpośrednio330",
      "inne21",
    ]);
    expect(section.compareDocumentPosition(screen.getByRole("list", { name: "Liczby" }))).toBe(
      Node.DOCUMENT_POSITION_PRECEDING,
    );
    expect(within(section).queryByText("nowe")).not.toBeInTheDocument();
  });

  it("hides the page traffic section when traffic is null", () => {
    renderPage();

    expect(screen.getByRole("list", { name: "Liczby" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Twoja strona (90 dni)" })).not.toBeInTheDocument();
    expect(screen.queryByText("Skąd przychodzą odwiedzający")).not.toBeInTheDocument();
  });

  it("invites an owner without past meetings to add one", () => {
    stats.data = { ...NUMBERS, has_past_meetings: false };
    renderPage();

    expect(screen.getByRole("heading", { name: "Jeszcze nic tu nie ma" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dodaj spotkanie" })).toHaveAttribute("href", "/add/term");
    expect(screen.queryByRole("list", { name: "Liczby" })).not.toBeInTheDocument();
  });

  it("shows the error with a retry", () => {
    Object.assign(stats, { data: null, error: "Coś poszło nie tak." });
    renderPage();

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Coś poszło nie tak.");
    fireEvent.click(within(alert).getByRole("button", { name: "Spróbuj ponownie" }));
    expect(stats.refetch).toHaveBeenCalled();
  });

  it("without an Organization offers founding one and reads no stats", () => {
    organization.data = null;
    renderPage();

    expect(screen.getByRole("link", { name: "Załóż organizację" })).toHaveAttribute("href", "/organization");
    expect(screen.queryByText(/widzisz je tylko Ty/)).not.toBeInTheDocument();
    expect(statsEnabled.calls).toEqual([]);
  });
});
