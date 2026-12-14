import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { OrganizationOwnerStats, OrganizationTraffic } from "../api/organizations";
import { OrganizationStatsPanel } from "../features/organization-public/OrganizationStatsPanel";
import { renderWithRoute } from "./renderWithRoute";

const ADMIN_FOOTNOTE =
  "Uczestnicy = osoby zapisane na spotkania i wydarzenia tej organizacji, które już się odbyły (każda raz). Powracający = byli na 2+ spotkaniach. Rzeczy = przekazane na spotkaniach i wydarzeniach tej organizacji.";

function stats(overrides: Partial<OrganizationOwnerStats> = {}): OrganizationOwnerStats {
  return {
    has_past_meetings: true,
    attendees: { all_time: 146, last_30_days: 38 },
    returning: { all_time: 52, last_30_days: 21 },
    items_given: { all_time: 310, last_30_days: 64 },
    items_swapped: { all_time: 88, last_30_days: 12 },
    traffic: null,
    ...overrides,
  };
}

const EMPTY = stats({
  has_past_meetings: false,
  attendees: { all_time: 0, last_30_days: 0 },
  returning: { all_time: 0, last_30_days: 0 },
  items_given: { all_time: 0, last_30_days: 0 },
  items_swapped: { all_time: 0, last_30_days: 0 },
});

const TRAFFIC: OrganizationTraffic = {
  page_views_90d: 1300,
  visits_90d: 1,
  sources_90d: [
    { source: "bezposrednio", visits: 1 },
    { source: "google.com", visits: 0 },
  ],
};

describe("OrganizationStatsPanel", () => {
  it("shows an admin the page traffic after the table", () => {
    renderWithRoute(<OrganizationStatsPanel stats={stats({ traffic: TRAFFIC })} loading={false} error={null} />, {
      url: "/wymianka",
    });

    const section = screen.getByRole("region", { name: "Twoja strona (90 dni)" });
    expect(section.compareDocumentPosition(screen.getByRole("table"))).toBe(Node.DOCUMENT_POSITION_PRECEDING);
    const tiles = within(section).getByRole("list", { name: "Ruch na stronie" });
    expect(within(tiles).getAllByRole("listitem").map((tile) => tile.textContent)).toEqual([
      "1300wyświetleń strony",
      "1wizyta",
    ]);
    const sources = within(section).getByRole("list", { name: "Skąd przychodzą odwiedzający" });
    expect(within(sources).getAllByRole("listitem").map((row) => row.textContent)).toEqual([
      "bezpośrednio1",
      "google.com0",
    ]);
  });

  it("hides the page traffic section when traffic is null", () => {
    renderWithRoute(<OrganizationStatsPanel stats={stats()} loading={false} error={null} />, { url: "/wymianka" });

    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Twoja strona (90 dni)" })).not.toBeInTheDocument();
  });

  it("shows an admin a table with both periods, every row, the lock line and the footnote", () => {
    renderWithRoute(<OrganizationStatsPanel stats={stats()} loading={false} error={null} />, { url: "/wymianka" });

    const section = screen.getByRole("region", { name: "Statystyki" });
    expect(within(section).getByText("🔒 Widoczne dla właściciela i administratorów")).toBeInTheDocument();
    const table = within(section).getByRole("table");
    const headers = within(table).getAllByRole("columnheader").map((cell) => cell.textContent);
    expect(headers).toEqual(["Od początku", "Ostatnie 30 dni"]);
    const rows = within(table).getAllByRole("rowheader").map((cell) => cell.textContent);
    expect(rows).toEqual(["Uczestnicy", "Powracający", "Rzeczy oddane", "Rzeczy wymienione"]);
    const attendees = within(table).getByRole("row", { name: /Uczestnicy/ });
    expect(within(attendees).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["146", "38"]);
    expect(within(section).getByText(ADMIN_FOOTNOTE)).toBeInTheDocument();
  });

  it("tells an admin the Organization has no past meetings yet, with no call to action", () => {
    renderWithRoute(<OrganizationStatsPanel stats={EMPTY} loading={false} error={null} />, { url: "/wymianka" });

    expect(screen.getByText("Statystyki pojawią się po pierwszym spotkaniu organizacji.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
