import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ColumnChart } from "../features/analytics/charts/ColumnChart";
import { FunnelBars } from "../features/analytics/charts/FunnelBars";
import { Sparkline } from "../features/analytics/charts/Sparkline";
import { stepChangeArrow, stepChangeText, stepDrops, weakestStep } from "../features/analytics/metrics";

/** The figure named by `caption`: its SVG is hidden and its data is in a table. */
function expectAccessibleChart(caption: string): HTMLElement {
  const figure = screen.getByRole("figure", { name: caption });
  expect(within(figure).getByText(caption).tagName).toBe("FIGCAPTION");
  const svg = figure.querySelector("svg");
  expect(svg).not.toBeNull();
  expect(svg).toHaveAttribute("aria-hidden", "true");
  const table = within(figure).getByRole("table");
  expect(table).not.toHaveClass("sr-only");
  expect(table.parentElement).toHaveClass("sr-only");
  return table;
}

describe("analytics charts", () => {
  it("Sparkline lists every day in its screen-reader table", () => {
    render(
      <Sparkline
        caption="Rejestracje dziennie"
        tone="better"
        points={[
          { label: "11 gru", value: 4 },
          { label: "12 gru", value: 1200 },
          { label: "13 gru", value: null },
        ]}
      />,
    );
    const table = expectAccessibleChart("Rejestracje dziennie");
    expect(within(table).getByRole("row", { name: "12 gru 1200" })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: "13 gru —" })).toBeInTheDocument();
  });

  it("ColumnChart shows its legend and puts each day's three values in a table row", () => {
    render(
      <ColumnChart
        caption="Dziennie, ostatnie 7 dni."
        series={[
          { label: "Wystawione", className: "fill-primary", swatchClassName: "bg-primary" },
          { label: "Zarezerwowane", className: "fill-teal", swatchClassName: "bg-teal" },
          { label: "Przekazane", className: "fill-accent", swatchClassName: "bg-accent" },
        ]}
        columns={[
          { label: "11 gru", values: [30, 12, 9] },
          { label: "12 gru", values: [25, 10, 7] },
        ]}
      />,
    );
    const table = expectAccessibleChart("Dziennie, ostatnie 7 dni.");
    expect(within(table).getByRole("row", { name: "Dzień Wystawione Zarezerwowane Przekazane" })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: "11 gru 30 12 9" })).toBeInTheDocument();
    expect(screen.getByRole("figure").querySelectorAll("rect")).toHaveLength(6);
  });

  it("FunnelBars gives each step its count, share and drop, and marks the largest drop", () => {
    render(
      <FunnelBars
        caption="Lejek aktywacji"
        withShares
        steps={[
          { label: "Rejestracja", value: 100 },
          { label: "Pierwsza dodana rzecz", value: 80 },
          { label: "Pierwsza wystawiona", value: 20 },
        ]}
      />,
    );
    const table = expectAccessibleChart("Lejek aktywacji");
    expect(within(table).getByRole("row", { name: "Pierwsza dodana rzecz 80 80% −20%" })).toBeInTheDocument();
    expect(
      within(table).getByRole("row", { name: "Pierwsza wystawiona 20 20% −75% · Najwięcej osób odpada tutaj" }),
    ).toBeInTheDocument();
  });

  it("FunnelBars shows growth as „↑ +N%” and marks no step when nothing drops", () => {
    render(
      <FunnelBars
        caption="Lejek rzeczy"
        withShares
        steps={[
          { label: "Wystawione", value: 25 },
          { label: "Zarezerwowane", value: 28 },
          { label: "Przekazane", value: 28 },
        ]}
      />,
    );
    const table = expectAccessibleChart("Lejek rzeczy");
    expect(within(table).getByRole("row", { name: "Zarezerwowane 28 112% +12%" })).toBeInTheDocument();
    expect(within(table).getByRole("row", { name: "Przekazane 28 112% 0%" })).toBeInTheDocument();
    expect(screen.getByText("↑ +12%")).toBeInTheDocument();
    expect(screen.getByText("→ 0%")).toBeInTheDocument();
    expect(screen.queryByText(/−/)).toBeNull();
    expect(screen.queryByText(/Najwięcej osób odpada tutaj/)).toBeNull();
  });

  it("FunnelBars marks the real drop, not a step that grew", () => {
    render(
      <FunnelBars
        caption="Lejek mieszany"
        withShares
        steps={[
          { label: "Wystawione", value: 10 },
          { label: "Zarezerwowane", value: 20 },
          { label: "Przekazane", value: 15 },
        ]}
      />,
    );
    const table = expectAccessibleChart("Lejek mieszany");
    expect(within(table).getByRole("row", { name: "Zarezerwowane 20 200% +100%" })).toBeInTheDocument();
    expect(
      within(table).getByRole("row", { name: "Przekazane 15 150% −25% · Najwięcej osób odpada tutaj" }),
    ).toBeInTheDocument();
    expect(screen.getByText("↓ −25% · Najwięcej osób odpada tutaj")).toBeInTheDocument();
  });
});

describe("analytics funnel metrics", () => {
  it.each<[number, string, string]>([
    [52, "−52%", "↓"],
    [-12, "+12%", "↑"],
    [0, "0%", "→"],
  ])("stepChangeText/stepChangeArrow(%d)", (drop, text, arrow) => {
    expect(stepChangeText(drop)).toBe(text);
    expect(stepChangeArrow(drop)).toBe(arrow);
  });

  it("stepDrops is negative for growth and weakestStep ignores it", () => {
    const drops = stepDrops([25, 28, 28]);
    expect(drops).toEqual([null, -12, 0]);
    expect(weakestStep(drops)).toBeNull();
    expect(weakestStep(stepDrops([10, 20, 15]))).toBe(2);
  });
});
