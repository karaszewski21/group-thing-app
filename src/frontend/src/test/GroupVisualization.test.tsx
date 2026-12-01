import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SceneResponse } from "../api/scenes";
import { GroupVisualization } from "../features/terms/components/visualization/GroupVisualization";
import type { VisualizationFamily } from "../features/terms/components/visualization/visualizationTypes";

const SCENE: SceneResponse = {
  id: "scene-1",
  name: "Ognisko",
  category: "BASIC",
  organizer_role: "prowadzący",
  layout: {
    total: 5,
    rest: 1,
    seat_size: 4,
    organizer: [80, 20],
    rest_point: [140, 180],
    seats: [
      [30, 100],
      [60, 100],
      [90, 100],
      [120, 100],
    ],
  },
  background: null,
  background_fit: null,
  avatar: null,
  dark: false,
  is_published: true,
  background_dim: 0,
  customized: false,
};

const FAMILIES: VisualizationFamily[] = [
  { familyId: "1", name: "Rodzina Wiśniewskich" },
  { familyId: "2", name: "Rodzina Kowalskich" },
  { familyId: "3", name: "Rodzina Nowak" },
];

function renderVisualization(families: VisualizationFamily[], props: { activeFamilyId?: string | null } = {}) {
  const onSelectFamily = vi.fn();
  const onShowAll = vi.fn();
  const view = render(
    <GroupVisualization
      scene={SCENE}
      organizerName="Kasia Wójcik"
      families={families}
      activeFamilyId={props.activeFamilyId ?? null}
      onSelectFamily={onSelectFamily}
      onShowAll={onShowAll}
    />,
  );
  return { ...view, onSelectFamily, onShowAll };
}

afterEach(() => {
  cleanup();
});

describe("GroupVisualization", () => {
  it("seats each family on the term's scene and draws ghost seats in the empty places", () => {
    const { container } = renderVisualization(FAMILIES);
    for (const family of FAMILIES) expect(screen.getByRole("button", { name: family.name })).toBeInTheDocument();
    expect(container.querySelectorAll("[data-ghost-seat]")).toHaveLength(SCENE.layout.seats.length - FAMILIES.length);
    expect(screen.getByRole("img", { name: "Organizator: Kasia Wójcik" })).toBeInTheDocument();
  });

  it("clicking a family avatar calls onSelectFamily with its familyId; the active one is pressed", () => {
    const { onSelectFamily } = renderVisualization(FAMILIES, { activeFamilyId: "2" });
    expect(screen.getByRole("button", { name: "Rodzina Kowalskich" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Rodzina Nowak" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "Rodzina Kowalskich" }));
    expect(onSelectFamily).toHaveBeenCalledWith("2");
  });

  it("with more families than seats, the '+N' rest point calls onShowAll", () => {
    const many: VisualizationFamily[] = Array.from({ length: 6 }, (_, i) => ({ familyId: `f${i}`, name: `Rodzina ${i}` }));
    const { onShowAll } = renderVisualization(many);
    fireEvent.click(screen.getByRole("button", { name: "Pokaż 2 kolejnych osób" }));
    expect(onShowAll).toHaveBeenCalledTimes(1);
  });

  it("with nobody signed up, every seat is a ghost and the pill says so; the legend renders once", () => {
    const { container } = renderVisualization([]);
    expect(container.querySelectorAll("[data-ghost-seat]")).toHaveLength(SCENE.layout.seats.length);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.getByText("Nikt się jeszcze nie zapisał")).toBeInTheDocument();
    expect(screen.getAllByTestId("exchange-legend")).toHaveLength(1);
  });

  it("drops the empty pill once someone signed up", () => {
    renderVisualization(FAMILIES);
    expect(screen.queryByText("Nikt się jeszcze nie zapisał")).not.toBeInTheDocument();
  });
});
