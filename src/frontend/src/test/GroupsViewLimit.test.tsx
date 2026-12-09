import { fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GroupResponse } from "../api/groups";
import * as plansApi from "../api/plans";
import type { MyPlanResponse } from "../api/plans";
import { GroupsView } from "../features/groups/GroupsView";
import { createQueryWrapper } from "./queryClient";
import { getTestRouter, renderWithRoute } from "./renderWithRoute";

vi.mock("../api/plans", () => ({ getMyPlan: vi.fn() }));
vi.mock("../api/groups", () => ({ deleteGroup: vi.fn() }));
vi.mock("../api/scenes", () => ({
  getSceneTemplates: () => Promise.resolve({ templates: [], default_template_id: null }),
  getMeetingAvatar: () => Promise.resolve(null),
  getMyScenes: () => Promise.resolve({ scenes: [], max_scenes: 10 }),
}));
vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ token: "tok", username: "ania", permissions: [] }) }));

const panel = vi.hoisted(() => ({ myGroups: [] as unknown[] }));
vi.mock("../features/panel/appDataStore", () => ({
  useAppData: () => ({
    myGroups: panel.myGroups,
    load: vi.fn(),
    showToast: vi.fn(),
    selectTermGroup: vi.fn(),
  }),
}));

function makeGroup(id: string, name: string): GroupResponse {
  return {
    id,
    party_id: `p-${id}`,
    name,
    description: null,
    organizer_slug: "krag",
    visibility: "PUBLIC",
    created_at: "",
    updated_at: "",
    default_location: null,
    default_capacity: null,
    default_price: null,
    default_payment_url: null,
    default_payment_method: null,
    scene_template_id: null,
    scene: null,
  };
}

const THREE_GROUPS = [makeGroup("g1", "Wymianka Mokotów"), makeGroup("g2", "Szafa sąsiedzka"), makeGroup("g3", "Rodzice Ursynów")];

function userPlan(groups: number, limit = 3): MyPlanResponse {
  return {
    plan: "USER",
    name: "Użytkownik",
    limits: { groups: limit, featured: 3, scenes: 3 },
    usage: { groups, featured: 0, scenes: 0 },
    upgrade: { plan: "ORGANIZATION_BASIC", name: "Organizacja Basic", limits: { groups: 10, featured: 5, scenes: 10 } },
  };
}

function renderGroups() {
  return renderWithRoute(<GroupsView />, { url: "/groups", wrapper: createQueryWrapper() });
}

describe("GroupsView — group limit", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    panel.myGroups = [];
  });

  it("at the limit with groups, „+ Dodaj grupę” is aria-disabled, described by the hint under the title row", async () => {
    panel.myGroups = THREE_GROUPS;
    vi.mocked(plansApi.getMyPlan).mockResolvedValue(userPlan(3));
    renderGroups();

    const button = await screen.findByRole("button", { name: "+ Dodaj grupę" });
    expect(button).toHaveAttribute("type", "button");
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveAttribute("aria-describedby", "group-limit-hint");
    expect(screen.queryByRole("link", { name: "+ Dodaj grupę" })).not.toBeInTheDocument();

    const hint = document.getElementById("group-limit-hint");
    expect(hint).toHaveTextContent(
      "Masz już 3 z 3 grup — to limit planu Użytkownik. Usuń grupę albo załóż organizację.",
    );
    expect(within(hint!).getByRole("link", { name: "załóż organizację" })).toHaveAttribute("href", "/organization");
    // Full-width paragraph between the title row and the grid.
    expect(hint!.compareDocumentPosition(screen.getByRole("heading", { level: 1 })) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    expect(hint!.compareDocumentPosition(screen.getByText("Wymianka Mokotów")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const before = getTestRouter().calls.length;
    fireEvent.click(button);
    expect(getTestRouter().calls.length).toBe(before);
  });

  it("at the limit without groups, „+ Załóż grupę” is aria-disabled with the hint right under it", async () => {
    vi.mocked(plansApi.getMyPlan).mockResolvedValue({
      plan: "ORGANIZATION_BASIC",
      name: "Organizacja Basic",
      limits: { groups: 0, featured: 5, scenes: 10 },
      usage: { groups: 0, featured: 0, scenes: 0 },
      upgrade: null,
    });
    renderGroups();

    const button = await screen.findByRole("button", { name: "+ Załóż grupę" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveAttribute("aria-describedby", "group-limit-hint");
    const hint = document.getElementById("group-limit-hint");
    expect(hint).toHaveTextContent("Zakładanie grup jest wyłączone w planie Organizacja Basic.");
    expect(button.nextElementSibling).toBe(hint);
    expect(screen.queryByRole("link", { name: "+ Załóż grupę" })).not.toBeInTheDocument();
  });

  it("under the limit and while loading, the normal links render without a hint", async () => {
    panel.myGroups = THREE_GROUPS;
    let resolvePlan: (plan: MyPlanResponse) => void = () => {};
    vi.mocked(plansApi.getMyPlan).mockReturnValue(new Promise((resolve) => (resolvePlan = resolve)));
    renderGroups();

    expect(screen.getByRole("link", { name: "+ Dodaj grupę" })).toHaveAttribute("href", "/groups/new");
    expect(document.getElementById("group-limit-hint")).toBeNull();

    resolvePlan(userPlan(3, 10));
    await screen.findByText("Wymianka Mokotów");
    await vi.waitFor(() => expect(plansApi.getMyPlan).toHaveBeenCalled());
    expect(await screen.findByRole("link", { name: "+ Dodaj grupę" })).toHaveAttribute("href", "/groups/new");
    expect(screen.queryByRole("button", { name: "+ Dodaj grupę" })).not.toBeInTheDocument();
    expect(document.getElementById("group-limit-hint")).toBeNull();
  });
});
