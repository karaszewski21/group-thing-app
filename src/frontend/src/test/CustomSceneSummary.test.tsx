import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getMeetingAvatar } from "../api/scenes";
import { CustomSceneSummary } from "../features/scenes/CustomSceneSummary";
import { makeOrganizerScene, makeOwnerMedia, makeScene, makeSeats } from "./fixtures/scenes";
import { withQueryClient } from "./queryClient";

vi.mock("../api/scenes", () => ({ getMeetingAvatar: vi.fn() }));

const BOISKO = makeScene({ id: "s-boisko", name: "Boisko", category: "SPORT" });
const OWN_LAYOUT = { ...BOISKO.layout, total: 12, rest: 3, seats: makeSeats(9) };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getMeetingAvatar).mockResolvedValue(null);
});

function bullets(): string[] {
  return within(screen.getByRole("list")).getAllByRole("listitem").map((li) => (li.textContent ?? "").trim());
}

describe("CustomSceneSummary", () => {
  it("names the template and lists the own layout, background with its dim and the scene avatar", () => {
    const scene = makeOrganizerScene(BOISKO, {
      layout: OWN_LAYOUT,
      layout_customized: true,
      background: makeOwnerMedia({ id: "bg", kind: "SCENE_BACKGROUND" }),
      background_dim: 30,
    });
    render(withQueryClient(<CustomSceneSummary scene={scene} target="group" />));

    expect(screen.getByText("Boisko")).toBeInTheDocument();
    expect(screen.getByText("✓ Dostosowano")).toBeInTheDocument();
    expect(bullets()).toEqual([
      "Własny układ: 9 miejsc + reszta 3",
      "Własne tło (przyciemnienie 30%)",
      "Awatar: tło sceny",
    ]);
    expect(screen.queryByText("Odrzucone")).toBeNull();
    expect(screen.queryByText("W weryfikacji")).toBeNull();
  });

  it("leaves out the layout bullet on the template layout and tags each image by its status", () => {
    const scene = makeOrganizerScene(BOISKO, {
      background: makeOwnerMedia({ id: "bg", kind: "SCENE_BACKGROUND", status: "REJECTED" }),
      avatar: makeOwnerMedia({ id: "av", kind: "SCENE_AVATAR", status: "PENDING" }),
      background_dim: 0,
    });
    render(withQueryClient(<CustomSceneSummary scene={scene} target="group" />));

    expect(bullets()).toEqual([
      "Własne tło (przyciemnienie 0%) Odrzucone",
      "Własny awatar W weryfikacji",
    ]);
    expect(screen.getByText("Odrzucone")).toHaveClass("text-danger");
    expect(screen.getByText("W weryfikacji")).not.toHaveClass("text-danger");
  });

  it("names „Ten termin” with the template as the first bullet for a term, NEEDS_REVIEW in review", () => {
    const scene = makeOrganizerScene(BOISKO, {
      target: "term",
      avatar: makeOwnerMedia({ id: "av", kind: "SCENE_AVATAR", status: "NEEDS_REVIEW" }),
    });
    render(withQueryClient(<CustomSceneSummary scene={scene} target="term" />));

    expect(screen.getByText("Ten termin")).toBeInTheDocument();
    expect(bullets()).toEqual(["Szablon: Boisko", "Własny awatar W weryfikacji"]);
  });
});
