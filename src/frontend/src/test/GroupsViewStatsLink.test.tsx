import { fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GroupResponse } from "../api/groups";
import * as plansApi from "../api/plans";
import { GroupsView } from "../features/groups/GroupsView";
import { createQueryWrapper } from "./queryClient";
import { renderWithRoute } from "./renderWithRoute";

vi.mock("../api/plans", () => ({ getMyPlan: vi.fn() }));
vi.mock("../api/groups", () => ({ deleteGroup: vi.fn(), getJoinCode: vi.fn() }));
vi.mock("../api/scenes", () => ({
  getSceneTemplates: () => Promise.resolve({ templates: [], default_template_id: null }),
  getMeetingAvatar: () => Promise.resolve(null),
  getMyScenes: () => Promise.resolve({ scenes: [], max_scenes: 10 }),
}));
vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ token: "tok", username: "ania", permissions: [] }) }));

const GROUP: GroupResponse = {
  id: "g1",
  party_id: "p-g1",
  name: "Wymianka Mokotów",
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

vi.mock("../features/panel/appDataStore", () => ({
  useAppData: () => ({ myGroups: [GROUP], load: vi.fn(), showToast: vi.fn(), selectTermGroup: vi.fn() }),
}));

describe("GroupsView — „⋯” sheet", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(plansApi.getMyPlan).mockReturnValue(new Promise(() => {}));
  });

  it("offers the stats of a led group", async () => {
    renderWithRoute(<GroupsView />, { url: "/groups", wrapper: createQueryWrapper() });

    fireEvent.click(await screen.findByRole("button", { name: "Więcej: Wymianka Mokotów" }));

    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByRole("link", { name: "Statystyki" })).toHaveAttribute("href", "/groups/g1/stats");
  });
});
