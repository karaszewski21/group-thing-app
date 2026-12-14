import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as groupsApi from "../api/groups";
import { ApiError } from "../api/client";
import type { GroupStatsResponse, GroupStatsTerm } from "../api/groups";
import { GroupStatsView } from "../features/groups/GroupStatsView";
import { createQueryWrapper } from "./queryClient";
import { renderWithRoute } from "./renderWithRoute";

vi.mock("../api/groups", () => ({ getGroupStats: vi.fn() }));

const GROUP_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
const GROUP = { id: GROUP_ID, name: "Wymiana na Żoliborzu" };

function meeting(overrides: Partial<GroupStatsTerm>): GroupStatsTerm {
  return {
    term_id: "t-1",
    occurs_on: "2026-12-12T10:00:00",
    views: 214,
    visits: 180,
    rsvps: 31,
    attended: 22,
    attendance_closed: true,
    reserved: 20,
    handovers: 14,
    ...overrides,
  };
}

function stats(overrides: Partial<GroupStatsResponse> = {}): GroupStatsResponse {
  return {
    enabled: true,
    group: GROUP,
    computed_at: "2026-12-14T01:15:00",
    terms: [
      meeting({ term_id: "t-1" }),
      meeting({ term_id: "t-2", occurs_on: "2026-11-15T10:00:00", views: 180, rsvps: 28, attended: 20, handovers: 11 }),
      meeting({ term_id: "t-3", occurs_on: "2025-09-13T10:00:00", views: null, rsvps: 12, attended: 9, handovers: 5 }),
    ],
    last_90_days: { views: 820, visits: 600, rsvps: 88, attended: 61, returning_attendees: 19, handovers: 40 },
    all_time: { views: 900, rsvps: 100, attended: 70, handovers: 45 },
    sources_90d: [
      { source: "facebook.com", visits: 300 },
      { source: "bezposrednio", visits: 210 },
    ],
    ...overrides,
  };
}

const scrollIntoView = vi.fn();

function renderView(url = `/groups/${GROUP_ID}/stats`) {
  return renderWithRoute(<GroupStatsView groupId={GROUP_ID} />, {
    url,
    pattern: "/groups/:groupId/stats",
    wrapper: createQueryWrapper(),
  });
}

function lastMeetingCard() {
  return screen.getByRole("region", { name: /Ostatnie spotkanie/ });
}

describe("GroupStatsView", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    Element.prototype.scrollIntoView = scrollIntoView;
  });

  afterEach(() => {
    // @ts-expect-error jsdom has no scrollIntoView of its own
    delete Element.prototype.scrollIntoView;
  });

  it("shows the header, the last meeting, the 90 days, the sources and the views hint", async () => {
    vi.mocked(groupsApi.getGroupStats).mockResolvedValue(
      stats({ terms: [meeting({ views: 300, rsvps: 21, attended: 20 })] }),
    );
    renderView();

    expect(await screen.findByRole("heading", { level: 1, name: "Statystyki" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "← Wymiana na Żoliborzu" })).toHaveAttribute("href", `/groups/${GROUP_ID}`);
    expect(screen.getByText("Wymiana na Żoliborzu · dane do wczoraj")).toBeInTheDocument();

    const card = lastMeetingCard();
    expect(within(card).getByRole("heading", { name: "Ostatnie spotkanie · sob. 12 grudnia" })).toBeInTheDocument();
    expect(within(card).getByText("obejrzało")).toBeInTheDocument();
    expect(within(card).getByText("zapisało się")).toBeInTheDocument();
    expect(within(card).getByText("przyszło")).toBeInTheDocument();
    expect(within(card).getByText("rzeczy znalazło dom")).toBeInTheDocument();
    expect(within(card).getByText(/Dużo osób ogląda, mało się zapisuje \(7%\)/)).toBeInTheDocument();

    const last90 = screen.getByRole("region", { name: "Ostatnie 90 dni" });
    for (const label of ["wyświetleń", "zapisów", "obecnych", "powracających", "rzeczy znalazło nowy dom"]) {
      expect(within(last90).getByText(label)).toBeInTheDocument();
    }
    expect(within(last90).getByText("820")).toBeInTheDocument();

    const sources = screen.getByRole("region", { name: "Skąd przychodzą goście" });
    expect(within(sources).getByText("facebook.com")).toBeInTheDocument();
    expect(within(sources).getByText("bezpośrednio")).toBeInTheDocument();
    expect(within(sources).getByText(/Pojedyncze wejścia łączymy w „inne”/)).toBeInTheDocument();
  });

  it("gives the attendance hint only once the meeting's list is closed", async () => {
    vi.mocked(groupsApi.getGroupStats).mockResolvedValue(
      stats({ terms: [meeting({ views: 100, rsvps: 20, attended: 6, attendance_closed: false })] }),
    );
    const { unmount } = renderView();
    await screen.findByRole("heading", { level: 1, name: "Statystyki" });
    expect(within(lastMeetingCard()).queryByText(/💡/)).not.toBeInTheDocument();
    unmount();

    vi.mocked(groupsApi.getGroupStats).mockResolvedValue(
      stats({ terms: [meeting({ views: 100, rsvps: 20, attended: 6, attendance_closed: true })] }),
    );
    renderView();
    await screen.findByRole("heading", { level: 1, name: "Statystyki" });
    expect(
      within(lastMeetingCard()).getByText(
        "💡 Sporo zapisanych nie przychodzi (30% obecnych). Przypomnienie dzień wcześniej może pomóc.",
      ),
    ).toBeInTheDocument();
  });

  it("hides the views tiles and the views hint when views are null, and shows „—” in the table", async () => {
    vi.mocked(groupsApi.getGroupStats).mockResolvedValue(
      stats({
        terms: [meeting({ term_id: "t-9", views: null, rsvps: 1, attended: 1 })],
        last_90_days: { views: null, visits: null, rsvps: 1, attended: 1, returning_attendees: 0, handovers: 1 },
        sources_90d: null,
      }),
    );
    renderView();
    await screen.findByRole("heading", { level: 1, name: "Statystyki" });

    expect(within(lastMeetingCard()).queryByText(/obejrza/)).not.toBeInTheDocument();
    expect(within(lastMeetingCard()).queryByText(/💡/)).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Ostatnie 90 dni" })).queryByText(/wyświetle/)).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Skąd przychodzą goście" })).not.toBeInTheDocument();
    const row = document.getElementById("term-t-9");
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText("—")).toBeInTheDocument();
  });

  it("highlights and scrolls to the meeting named in the URL hash", async () => {
    vi.mocked(groupsApi.getGroupStats).mockResolvedValue(stats());
    renderView(`/groups/${GROUP_ID}/stats#term-t-2`);

    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(4);
    const row = document.getElementById("term-t-2");
    expect(row).toHaveAttribute("aria-current", "true");
    expect(document.getElementById("term-t-1")).not.toHaveAttribute("aria-current");
    expect(scrollIntoView).toHaveBeenCalled();
    expect(scrollIntoView.mock.contexts[0]).toBe(row);
    expect(within(row as HTMLElement).getByText("15 lis")).toBeInTheDocument();
  });

  it("without a past meeting says so and still shows the 90 days", async () => {
    vi.mocked(groupsApi.getGroupStats).mockResolvedValue(stats({ terms: [] }));
    renderView();

    expect(await screen.findByText("Ta grupa nie miała jeszcze spotkań.")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Ostatnie 90 dni" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("on 403 shows the backend message and a link back to „Moje grupy”", async () => {
    vi.mocked(groupsApi.getGroupStats).mockRejectedValue(
      new ApiError(403, "Forbidden", {
        status: 403,
        error: "Forbidden",
        message: "Statystyki widzi tylko prowadzący grupę.",
      }),
    );
    renderView();

    expect(await screen.findByText("Statystyki widzi tylko prowadzący grupę.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Moje grupy/ })).toHaveAttribute("href", "/groups");
  });

  it("shows the switched-off and the not-yet-computed states", async () => {
    vi.mocked(groupsApi.getGroupStats).mockResolvedValue({
      enabled: false,
      group: null,
      computed_at: null,
      terms: null,
      last_90_days: null,
      all_time: null,
      sources_90d: null,
    });
    const { unmount } = renderView();
    expect(await screen.findByText("Statystyki są chwilowo wyłączone.")).toBeInTheDocument();
    unmount();

    vi.mocked(groupsApi.getGroupStats).mockResolvedValue(
      stats({ computed_at: null, terms: null, last_90_days: null, all_time: null, sources_90d: null }),
    );
    renderView();
    expect(await screen.findByText("Statystyki liczymy raz na dobę. Wróć jutro.")).toBeInTheDocument();
  });
});
