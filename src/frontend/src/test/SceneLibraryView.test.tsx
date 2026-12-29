import { fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import * as plansApi from "../api/plans";
import * as scenesApi from "../api/scenes";
import type { MySceneListResponse, MySceneResponse } from "../api/scenes";
import { SceneLibraryView } from "../features/scenes/SceneLibraryView";
import { makeScene, makeSceneList, makeSeats } from "./fixtures/scenes";
import { createQueryWrapper } from "./queryClient";
import { getTestLocation, renderWithRoute } from "./renderWithRoute";

vi.mock("../api/plans", () => ({ getMyPlan: vi.fn() }));
vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ token: "tok" }) }));
vi.mock("../api/scenes", () => ({
  getMyScenes: vi.fn(),
  getSceneTemplates: vi.fn(),
  getMeetingAvatar: vi.fn(),
}));

function myScene(overrides: Partial<MySceneResponse> & Pick<MySceneResponse, "id" | "name">): MySceneResponse {
  return {
    ...makeScene({ id: overrides.id, name: overrides.name, is_published: false, is_user_scene: true }),
    blocked: false,
    avatar_uploaded: false,
    usage: { groups: 0, terms: 0 },
    created_at: "2026-12-01T10:00:00",
    updated_at: "2026-12-01T10:00:00",
    ...overrides,
  };
}

const seats = makeSeats(9);
const FIRE = myScene({
  id: "s-fire",
  name: "Ognisko na plaży",
  layout: { total: 12, rest: 3, seat_size: 5, organizer: [80, 20], rest_point: [140, 184], seats },
  usage: { groups: 2, terms: 1 },
});
const GAMES = myScene({ id: "s-games", name: "Wieczór gier" });
const KITCHEN = myScene({ id: "s-kitchen", name: "Kuchnia", blocked: true, usage: { groups: 5, terms: 0 } });

function mine(scenes: MySceneResponse[], max = 20): MySceneListResponse {
  return { scenes, max_scenes: max };
}

function renderView() {
  return renderWithRoute(<SceneLibraryView />, {
    url: "/scenes",
    pattern: "/scenes",
    routes: { "/scenes/new": <p>Kreator</p>, "/scenes/:id": <p>Edytor</p>, "/account": <p>Konto</p>, "/organization": <p>Organizacja</p> },
    wrapper: createQueryWrapper(),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(scenesApi.getMeetingAvatar).mockResolvedValue(null);
  vi.mocked(scenesApi.getSceneTemplates).mockResolvedValue(makeSceneList());
  vi.mocked(scenesApi.getMyScenes).mockResolvedValue(mine([FIRE, GAMES, KITCHEN]));
});

describe("SceneLibraryView (/scenes)", () => {
  it("renders the Moje sceny counter and the Domyślne section", async () => {
    renderView();
    // No limit state while the list is loading.
    expect(screen.queryByText(/to limit|wyłączone/)).not.toBeInTheDocument();

    expect(await screen.findByText("3 z 20")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Moje sceny" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Moje sceny" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Domyślne" })).toBeInTheDocument();

    const own = screen.getByRole("list", { name: "Moje sceny" });
    const links = within(own).getAllByRole("link");
    expect(links[0]).toHaveTextContent("Nowa scena");
    expect(links[0]).toHaveAccessibleName("Utwórz nową scenę");
    expect(links[0]).toHaveAttribute("href", "/scenes/new");
    fireEvent.click(links[0]);
    expect(getTestLocation().pathname).toBe("/scenes/new");
  });

  it("own tile shows usage tag with plurals and links to /scenes/<id>", async () => {
    renderView();
    const fire = await screen.findByRole("link", { name: /Ognisko na plaży/ });
    expect(fire).toHaveAttribute("href", "/scenes/s-fire");
    expect(within(fire).getByText("9 miejsc + reszta 3")).toBeInTheDocument();
    expect(within(fire).getByText("Używana: 2 grupy, 1 termin")).toBeInTheDocument();
    expect(within(fire).getByText("Edytuj")).toBeInTheDocument();

    const games = screen.getByRole("link", { name: /Wieczór gier/ });
    expect(within(games).getByText("12 miejsc")).toBeInTheDocument();
    expect(within(games).getByText("Nieużywana")).toBeInTheDocument();
  });

  it("blocked tile is greyed with Zablokowana przez administratora", async () => {
    renderView();
    const kitchen = await screen.findByRole("link", { name: /Kuchnia/ });
    expect(kitchen).toHaveAttribute("href", "/scenes/s-kitchen");
    expect(within(kitchen).getByText("Zablokowana przez administratora")).toBeInTheDocument();
    expect(within(kitchen).queryByText(/Używana/)).not.toBeInTheDocument();
    expect(kitchen.querySelector(".grayscale")).not.toBeNull();
  });

  it("empty state shows info box and primary Nowa scena", async () => {
    vi.mocked(scenesApi.getMyScenes).mockResolvedValue(mine([]));
    renderView();
    expect(
      await screen.findByText(
        "Nie masz jeszcze własnej sceny. Ułóż miejsca, dodaj tło i używaj jej w swoich grupach.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("0 z 20")).toBeInTheDocument();
    const create = screen.getByRole("link", { name: "＋ Nowa scena" });
    expect(create).toHaveAttribute("href", "/scenes/new");
    expect(create).not.toHaveAttribute("aria-disabled");
  });

  it("limit state shows warning and aria-disabled Nowa scena with aria-describedby and guarded click", async () => {
    vi.mocked(scenesApi.getMyScenes).mockResolvedValue(mine([FIRE, GAMES], 2));
    renderView();
    const warning = await screen.findByText("Masz już 2 sceny — to limit. Usuń nieużywaną scenę, żeby dodać nową.");
    expect(screen.getByText("2 z 2")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Utwórz nową scenę" })).not.toBeInTheDocument();
    const create = screen.getByRole("button", { name: "Utwórz nową scenę" });
    expect(create).toHaveAttribute("aria-disabled", "true");
    expect(create.getAttribute("aria-describedby")).toBe(warning.id);
    fireEvent.click(create);
    expect(getTestLocation().pathname).toBe("/scenes");
    // The existing scenes stay listed.
    expect(screen.getByRole("link", { name: /Ognisko na plaży/ })).toBeInTheDocument();
  });

  it.each([
    ["a person gets the Organization's higher limit", 10, true],
    ["an organizer only gets the delete hint", null, false],
  ])("limit banner: %s", async (_name, upgradeScenes, offered) => {
    const limits = { groups: 3, featured: 3, scenes: 2 };
    vi.mocked(plansApi.getMyPlan).mockResolvedValue({
      plan: offered ? "USER" : "ORGANIZATION_BASIC",
      name: "Plan",
      limits,
      usage: limits,
      upgrade:
        upgradeScenes === null
          ? null
          : { plan: "ORGANIZATION_BASIC", name: "Organizacja", limits: { ...limits, scenes: upgradeScenes } },
    });
    vi.mocked(scenesApi.getMyScenes).mockResolvedValue(mine([FIRE, GAMES], 2));
    renderView();
    const banner = await screen.findByRole("region", { name: "Limit scen" });
    if (offered) {
      expect(await within(banner).findByRole("link", { name: "Załóż organizację" })).toHaveAttribute("href", "/organization");
      expect(banner).toHaveTextContent("Z organizacją zmieścisz do 10 własnych scen.");
    } else {
      expect(within(banner).getByRole("heading")).toHaveTextContent("Masz komplet scen");
      expect(within(banner).queryByRole("link")).not.toBeInTheDocument();
    }
  });

  it("limit 0 shows the disabled-creation message", async () => {
    vi.mocked(scenesApi.getMyScenes).mockResolvedValue(mine([], 0));
    renderView();
    expect(await screen.findByText("Dodawanie własnych scen jest wyłączone.")).toBeInTheDocument();
    expect(screen.queryByText(/Nie masz jeszcze własnej sceny/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Utwórz nową scenę" })).toHaveAttribute("aria-disabled", "true");
  });

  it("Domyślne groups published templates by category in label order", async () => {
    vi.mocked(scenesApi.getSceneTemplates).mockResolvedValue(
      makeSceneList([
        makeScene({ id: "t-tree", name: "Choinka", category: "HOLIDAYS" }),
        makeScene({ id: "t-fire", name: "Ognisko", category: "NEIGHBOURS" }),
        makeScene({ id: "t-pitch", name: "Boisko", category: "NEIGHBOURS" }),
      ]),
    );
    renderView();
    const system = await screen.findByRole("region", { name: "Domyślne" });
    await within(system).findByText("Choinka");
    const headings = within(system)
      .getAllByRole("heading", { level: 3 })
      .map((h) => h.textContent);
    expect(headings).toEqual(["Sąsiedzi i osiedle", "Święta"]);
    const publicList = within(system).getByRole("list", { name: "Sąsiedzi i osiedle" });
    expect(within(publicList).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      expect.stringContaining("Ognisko"),
      expect.stringContaining("Boisko"),
    ]);
    expect(within(system).getAllByText("12 miejsc")).toHaveLength(3);
    // Read-only: system tiles are not links.
    expect(within(system).queryByRole("link")).not.toBeInTheDocument();
  });

  it("load error shows the problem message", async () => {
    vi.mocked(scenesApi.getMyScenes).mockRejectedValue(
      new ApiError(500, "Internal Server Error", { detail: "Błąd serwera scen", status: 500, title: "Błąd" }),
    );
    renderView();
    expect(await screen.findByRole("alert")).toHaveTextContent("Błąd serwera scen");
    expect(screen.queryByText(/z 0/)).not.toBeInTheDocument();
    expect(screen.queryByText(/wyłączone/)).not.toBeInTheDocument();
  });
});
