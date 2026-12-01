import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SceneResponse } from "../api/scenes";
import { SceneView } from "../features/scenes/SceneView";
import type { VisualizationFamily } from "../features/terms/components/visualization/visualizationTypes";

function makeScene(overrides: Partial<SceneResponse> = {}): SceneResponse {
  return {
    id: "scene-1",
    name: "Ognisko",
    category: "BASIC",
    organizer_role: "prowadzący",
    layout: {
      total: 5,
      rest: 2,
      seat_size: 4,
      organizer: [80, 20],
      rest_point: [140, 180],
      seats: [
        [40, 100],
        [80, 100],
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
    ...overrides,
  };
}

const FAMILIES: VisualizationFamily[] = [
  { familyId: "1", name: "Rodzina Nowak" },
  { familyId: "2", name: "Rodzina Kowalskich" },
  { familyId: "3", name: "Rodzina Wiśniewskich" },
  { familyId: "4", name: "Rodzina Zielińskich" },
  { familyId: "me", name: "Rodzina Moja", isViewer: true },
];

function renderScene(scene: SceneResponse, families: VisualizationFamily[], onShowAll = vi.fn()) {
  return render(
    <SceneView
      scene={scene}
      families={families}
      organizerName="Ania Kowalska"
      activeFamilyId={null}
      onSelectFamily={vi.fn()}
      onShowAll={onShowAll}
    />,
  );
}

afterEach(() => {
  cleanup();
});

describe("SceneView", () => {
  it("draws ghost seats for free places and no rest point while everyone is seated", () => {
    const { container } = renderScene(makeScene(), FAMILIES.slice(0, 1));
    expect(container.querySelectorAll("[data-ghost-seat]")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /kolejnych osób/ })).not.toBeInTheDocument();
  });

  it("shows the rest as „+N” that calls onShowAll", () => {
    const onShowAll = vi.fn();
    renderScene(makeScene(), FAMILIES, onShowAll);
    const rest = screen.getByRole("button", { name: "Pokaż 2 kolejnych osób" });
    expect(rest).toHaveTextContent("+2");
    fireEvent.click(rest);
    expect(onShowAll).toHaveBeenCalledOnce();
  });

  it("paints the neutral stage without a background and titles the organizer with the role", () => {
    const { container } = renderScene(makeScene(), []);
    const stage = container.firstElementChild as HTMLElement;
    expect(stage).toHaveStyle({ backgroundColor: "#EEE8DC" });
    expect(stage.querySelector("img")).toBeNull();
    expect(screen.getByTitle("prowadzący")).toBeInTheDocument();
  });

  it("seats the viewer's own sign-up first and sizes seats by seat_size", () => {
    renderScene(makeScene(), FAMILIES);
    const seated = screen.getAllByRole("button", { pressed: false });
    expect(seated.map((b) => b.getAttribute("aria-label"))).toEqual([
      "Rodzina Moja",
      "Rodzina Nowak",
      "Rodzina Kowalskich",
    ]);
    // 2 · seat_size / 160 of the stage width.
    expect(seated[0].parentElement).toHaveStyle({ width: "5%", left: "25%", top: "50%" });
  });

  it("dims an own background and pads every seat, in the layer order background → dim → pads → seats → rest → organizer", () => {
    const { container } = renderScene(
      makeScene({
        background: { url: "/media/own/w1600.webp", thumb_url: "/media/own/w400.webp" },
        background_dim: 30,
        customized: true,
      }),
      FAMILIES,
    );
    const stage = container.firstElementChild as HTMLElement;
    const dim = stage.querySelector<HTMLElement>("[data-scene-dim]");
    expect(dim).toHaveStyle({ backgroundColor: "rgba(10, 20, 15, 0.3)" });
    expect(dim).toHaveAttribute("aria-hidden", "true");
    // One pad per seat, filled or not: seat_size × 1.32 of the seat diameter (5% × 1.32).
    const pads = stage.querySelectorAll<HTMLElement>("[data-seat-pad]");
    expect(pads).toHaveLength(3);
    expect(pads[0]).toHaveStyle({ left: "25%", top: "50%" });
    expect(parseFloat(pads[0].style.width)).toBeCloseTo(6.6);

    const layers = Array.from(stage.children);
    const indexOf = (element: Element | null | undefined) => layers.indexOf(element as Element);
    const background = stage.querySelector("img");
    const firstFamily = screen.getByRole("button", { name: "Rodzina Moja" }).parentElement;
    const rest = screen.getByRole("button", { name: "Pokaż 2 kolejnych osób" }).parentElement;
    const organizer = screen.getByTitle("prowadzący");
    const order = [background, dim, pads[0], pads[2], firstFamily, rest, organizer].map(indexOf);
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("draws neither the dim nor the pads at dim 0, as in phase 1", () => {
    const { container } = renderScene(
      makeScene({ background: { url: "/media/bg/w1600.webp", thumb_url: "/media/bg/w400.webp" }, customized: true }),
      FAMILIES.slice(0, 1),
    );
    const stage = container.firstElementChild as HTMLElement;
    expect(stage.querySelector("[data-scene-dim]")).toBeNull();
    expect(stage.querySelectorAll("[data-seat-pad]")).toHaveLength(0);
    // background, two ghost seats, one family, the organizer.
    expect(stage.children).toHaveLength(5);
    expect(container.querySelectorAll("[data-ghost-seat]")).toHaveLength(2);
  });
});
