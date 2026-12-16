import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as analyticsApi from "../api/analytics";
import { ApiError } from "../api/client";
import type { AdminAnalyticsResponse, AnalyticsKpi, KpiCode } from "../api/analytics";
import { AnalyticsPage } from "../features/admin/AnalyticsPage";
import dayjs from "../utils/dayjs";
import { createQueryWrapper } from "./queryClient";

vi.mock("../auth/AuthContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../auth/AuthContext")>();
  return { ...actual, useAuth: vi.fn() };
});

vi.mock("../api/analytics", () => ({
  getAdminAnalytics: vi.fn(),
  sendPageView: vi.fn(),
}));

import { useAuth } from "../auth/AuthContext";

function kpi(code: KpiCode, value: number, deltaPct: number | null, better: "up" | "down" = "up"): AnalyticsKpi {
  return {
    code,
    value,
    previous: value,
    delta_pct: deltaPct,
    better,
    series: [
      { day: "2026-12-11", value: value - 1 },
      { day: "2026-12-12", value },
    ],
  };
}

const E1_KPIS: AnalyticsKpi[] = [
  kpi("signups", 214, 8.1),
  kpi("active_users_7d", 1042, 4.2),
  kpi("items_listed", 1380, -3.4),
  kpi("reservations_created", 612, 11),
  kpi("handovers", 455, 6.5),
  kpi("handover_hours_p50", 31, -12, "down"),
  kpi("reservations_cancelled", 74, 9, "down"),
];

const COHORTS: AdminAnalyticsResponse["funnel_activation"] = [
  { week_start: "2026-11-02", in_progress: false, steps: { signup: 40, first_item: 20, first_listing: 16, first_reservation: 6, first_handover: 4 } },
  { week_start: "2026-11-09", in_progress: false, steps: { signup: 40, first_item: 20, first_listing: 16, first_reservation: 6, first_handover: 4 } },
  { week_start: "2026-11-16", in_progress: false, steps: { signup: 40, first_item: 20, first_listing: 16, first_reservation: 6, first_handover: 4 } },
  { week_start: "2026-11-23", in_progress: false, steps: { signup: 40, first_item: 20, first_listing: 16, first_reservation: 6, first_handover: 4 } },
  { week_start: "2026-12-07", in_progress: true, steps: { signup: 12, first_item: 3, first_listing: 2, first_reservation: 1, first_handover: 0 } },
];

const BACKFILL: AdminAnalyticsResponse = {
  enabled: true,
  period: { days: 30, from: "2026-11-13", to: "2026-12-12", previous_from: "2026-10-14", previous_to: "2026-11-12" },
  computed_at: "2026-12-13T01:15:00",
  backfill: { done_days: 120, total_days: 412 },
  active_basis: "actions",
  kpis: E1_KPIS,
  active: null,
  funnel_activation: COHORTS,
  funnel_visit: null,
  visit_audience: null,
  market: {
    series: [{ day: "2026-12-12", listed: 30, reserved: 12, handovers: 9 }],
    by_mode: { GIFT: { listed: 820, handovers: 301 }, SWAP: { listed: 410, handovers: 96 }, POINTS: { listed: 150, handovers: 58 } },
  },
  traffic: null,
  search: null,
};

const FULL: AdminAnalyticsResponse = {
  ...BACKFILL,
  backfill: { done_days: 412, total_days: 412 },
  active_basis: "events",
  kpis: [kpi("visits", 8123, 15.9), ...E1_KPIS],
  active: { dau: 120, wau: 640, mau: 1900, returning: 310 },
  funnel_visit: {
    current: { landing: 6120, content_view: 3900, auth_view: 410, signup: 52 },
    previous: { landing: 5300, content_view: 3300, auth_view: 360, signup: 41 },
  },
  visit_audience: { current: { guest: 6100, member: 2023 }, previous: { guest: 5000, member: 2000 } },
  traffic: {
    top_routes: [
      { route: "/[slug]/product/[id]", landings: 3100, previous: 2800 },
      { route: "/[slug]/event/[id]", landings: 220, previous: 0 },
    ],
    top_sources: [
      { source: "facebook.com", visits: 1900, previous: 1500 },
      { source: "bezposrednio", visits: 1520, previous: 1400 },
    ],
    campaigns: [{ campaign: "grudzien", visits: 120 }],
  },
  search: { total: 2210, zero: 340, top: [{ phrase: "wozek", count: 41 }], top_zero: [{ phrase: "narty", count: 6 }] },
};

function renderPage() {
  return render(<AnalyticsPage />, { wrapper: createQueryWrapper() });
}

function tile(label: string): HTMLElement {
  const item = within(screen.getByRole("list", { name: "Wskaźniki" })).getByText(label).closest("li");
  if (item === null) throw new Error(`no tile ${label}`);
  return item;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 13, 9, 0));
  vi.mocked(useAuth).mockReturnValue({
    token: "test-token",
    username: "admin",
    displayName: "Admin",
    permissions: ["ADMIN"],
    login: vi.fn(),
    register: vi.fn(),
    loginWithGoogle: vi.fn(),
    logout: vi.fn(),
    expireSession: vi.fn(),
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("AnalyticsPage", () => {
  it("shows the backfill banner, 7 tiles with the actions-based active label and the stage-2 placeholder line", async () => {
    vi.mocked(analyticsApi.getAdminAnalytics).mockResolvedValue(BACKFILL);
    renderPage();

    const banner = await screen.findByText(/Liczymy historię/);
    expect(banner.closest("div")).toHaveTextContent(
      "⏳ Liczymy historię: 120 z 412 dni. Starsze okresy uzupełnią się w ciągu kilku godzin.",
    );
    expect(within(screen.getByRole("list", { name: "Wskaźniki" })).getAllByRole("listitem")).toHaveLength(7);
    expect(screen.getByText("Aktywni (7 dni, wg działań)")).toBeInTheDocument();
    expect(screen.queryByText("Wizyty")).not.toBeInTheDocument();
    expect(within(tile("Wystawione rzeczy")).getByText("(historia przybliżona)")).toBeInTheDocument();
    expect(
      screen.getByText("Ruch, źródła wejść i wyszukiwanie pojawią się dzień po pierwszych zebranych wyświetleniach stron."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Lejek wizyty" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Najczęstsze wejścia" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Wyszukiwanie" })).not.toBeInTheDocument();
    const time = dayjs.utc("2026-12-13T01:15:00").local().format("HH:mm");
    expect(screen.getByText(`Dane do 12 grudnia 2026 · przeliczone dziś o ${time}`)).toBeInTheDocument();
  });

  it.each([
    ["actions", "Aktywni (7 dni, wg działań)"],
    [null, "Aktywni (7 dni, wg działań)"],
    ["events", "Aktywni (7 dni)"],
  ] as const)("labels the active-users tile for basis %s as %s", async (basis, label) => {
    vi.mocked(analyticsApi.getAdminAnalytics).mockResolvedValue({ ...BACKFILL, active_basis: basis });
    renderPage();

    const list = await screen.findByRole("list", { name: "Wskaźniki" });
    expect(within(list).getByText(label, { selector: "p" })).toBeInTheDocument();
  });

  it("shows 8 tiles and every stage-2 section once page views exist", async () => {
    vi.mocked(analyticsApi.getAdminAnalytics).mockResolvedValue(FULL);
    renderPage();

    const list = await screen.findByRole("list", { name: "Wskaźniki" });
    expect(within(list).getAllByRole("listitem").map((item) => item.querySelector("p")?.textContent)).toEqual([
      "Wizyty",
      "Rejestracje",
      "Aktywni (7 dni)",
      "Wystawione rzeczy (historia przybliżona)",
      "Rezerwacje",
      "Przekazania",
      "Mediana czasu przekazania (mniej = lepiej)",
      "Anulowane rezerwacje (mniej = lepiej)",
    ]);
    expect(screen.queryByText(/Liczymy historię/)).not.toBeInTheDocument();
    expect(screen.getByText(/porównanie z 14 paź – 12 lis/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Lejek wizyty" })).toBeInTheDocument();
    expect(screen.getByText("Ostatnie 30 dni")).toBeInTheDocument();
    expect(screen.getByText("Poprzednie 30 dni")).toBeInTheDocument();
    expect(screen.getByRole("row", { name: "Strona rzeczy 3100 wzrost o 11%" })).toBeInTheDocument();
    expect(screen.getByRole("row", { name: "Wydarzenie 220 nowe" })).toBeInTheDocument();
    expect(screen.getByRole("row", { name: "bezpośrednio 1520" })).toBeInTheDocument();
    expect(screen.getByText("Kampanie: grudzien 120")).toBeInTheDocument();
    expect(screen.getByText("Aktywni wczoraj: 120 · w 7 dni: 640 · w 30 dni: 1900 · powracający: 310")).toBeInTheDocument();
    expect(screen.getByText("96 wymian")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Fraza pojawia się w statystykach dopiero, gdy wystąpi w co najmniej 3 różnych wizytach. Frazy z ciągami cyfr albo „@” są pomijane.",
      ),
    ).toBeInTheDocument();
  });

  it("colours the change by its better direction, with a text for screen readers", async () => {
    vi.mocked(analyticsApi.getAdminAnalytics).mockResolvedValue(FULL);
    renderPage();
    await screen.findByRole("list", { name: "Wskaźniki" });

    const median = tile("Mediana czasu przekazania");
    expect(median).toHaveTextContent(/^Mediana czasu przekazania \(mniej = lepiej\)31 h/);
    expect(within(median).getByText("▼ 12,0%")).toHaveClass("text-primary-fg");
    expect(within(median).getByText("spadek o 12,0%")).toHaveClass("sr-only");
    expect(within(tile("Anulowane rezerwacje")).getByText("▲ 9,0%")).toHaveClass("text-danger");
    expect(within(tile("Wystawione rzeczy")).getByText("▼ 3,4%")).toHaveClass("text-danger");
    expect(within(tile("Wizyty")).getByText("▲ 15,9%")).toHaveClass("text-primary-fg");
  });

  it("splits the visits into guests and logged-in under the Wizyty value", async () => {
    vi.mocked(analyticsApi.getAdminAnalytics).mockResolvedValue(FULL);
    renderPage();
    await screen.findByRole("list", { name: "Wskaźniki" });

    expect(within(tile("Wizyty")).getByText("Goście 6100 · zalogowani 2023")).toBeInTheDocument();
    expect(within(tile("Rejestracje")).queryByText(/Goście/)).not.toBeInTheDocument();
  });

  it("shows a neutral dash when the change cannot be compared", async () => {
    vi.mocked(analyticsApi.getAdminAnalytics).mockResolvedValue({
      ...FULL,
      kpis: FULL.kpis!.map((item) => (item.code === "active_users_7d" ? { ...item, delta_pct: null } : item)),
    });
    renderPage();
    await screen.findByRole("list", { name: "Wskaźniki" });

    const active = tile("Aktywni (7 dni)");
    expect(within(active).getByText("—")).toHaveClass("text-ink-soft");
    expect(within(active).getByText("brak porównania")).toHaveClass("sr-only");
  });

  it("sums the last 4 complete cohorts and marks the weakest step", async () => {
    vi.mocked(analyticsApi.getAdminAnalytics).mockResolvedValue(FULL);
    renderPage();

    expect(
      await screen.findByRole("row", { name: "Pierwsza rezerwacja 24 15% −63% · Najwięcej osób odpada tutaj" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("row", { name: "Rejestracja 160 100%" })).toBeInTheDocument();
    expect(screen.getAllByText(/Najwięcej osób odpada tutaj/)).toHaveLength(2);
    expect(screen.getByRole("row", { name: "2–8 lis 40 50% 40% 15% 10%" })).toBeInTheDocument();
    expect(screen.getByRole("row", { name: "7–13 gru w toku 12 25% 17% 8% 0%" })).toBeInTheDocument();
  });

  it("switches the period with pressed toggles and loads it", async () => {
    vi.mocked(analyticsApi.getAdminAnalytics).mockResolvedValue(FULL);
    renderPage();
    await screen.findByRole("list", { name: "Wskaźniki" });

    const group = screen.getByRole("group", { name: "Okres" });
    expect(within(group).getByRole("button", { name: "30 dni" })).toHaveAttribute("aria-pressed", "true");
    expect(analyticsApi.getAdminAnalytics).toHaveBeenCalledWith(30);

    fireEvent.click(within(group).getByRole("button", { name: "7 dni" }));

    expect(within(group).getByRole("button", { name: "7 dni" })).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(analyticsApi.getAdminAnalytics).toHaveBeenCalledWith(7));
  });

  it("explains a disabled server, a server without data yet and a failed read with a retry", async () => {
    vi.mocked(analyticsApi.getAdminAnalytics).mockResolvedValueOnce({ ...BACKFILL, enabled: false });
    const disabled = renderPage();
    expect(
      await screen.findByText("Analityka wyłączona — zbieranie i przeliczanie statystyk jest wyłączone na tym serwerze."),
    ).toBeInTheDocument();
    disabled.unmount();

    vi.mocked(analyticsApi.getAdminAnalytics).mockResolvedValueOnce({ ...BACKFILL, computed_at: null });
    const empty = renderPage();
    expect(await screen.findByText("Pierwsze liczby pojawią się po pierwszym przeliczeniu (do 15 minut).")).toBeInTheDocument();
    empty.unmount();

    vi.mocked(analyticsApi.getAdminAnalytics).mockRejectedValueOnce(
      new ApiError(503, "Service Unavailable", { status: 503, title: "Błąd", detail: "Liczenie statystyk trwa zbyt długo." }),
    );
    vi.mocked(analyticsApi.getAdminAnalytics).mockResolvedValueOnce(FULL);
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("Liczenie statystyk trwa zbyt długo.");
    fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));
    expect(await screen.findByRole("list", { name: "Wskaźniki" })).toBeInTheDocument();
  });
});
