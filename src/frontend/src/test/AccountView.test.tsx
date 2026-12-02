import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as pointsApi from "../api/points";
import { AccountView } from "../features/account/AccountView";
import { renderWithRoute } from "./renderWithRoute";
import { withQueryClient } from "./queryClient";

vi.mock("../api/points", () => ({
  getMyPoints: vi.fn(),
}));

vi.mock("../features/panel/appDataStore", () => ({
  useAppData: () => ({
    profile: { party_id: "p-1" },
    organizationSlug: null,
    items: [],
    myGroups: [],
    logout: () => {},
  }),
}));
vi.mock("../hooks/useMyOrganization", () => ({ useMyOrganization: () => ({ data: null }) }));
vi.mock("../hooks/useMyReservations", () => ({ useMyReservations: () => ({ data: [], loading: false }) }));
vi.mock("../hooks/useWants", () => ({ useWants: () => ({ data: [], loading: false, error: null }) }));

describe("AccountView", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(pointsApi.getMyPoints).mockResolvedValue({ balance: 0, held: 0, reputation: 0 });
  });

  it("links „Moje sceny” to /scenes right after „Moje terminy”, with no meta", async () => {
    renderWithRoute(withQueryClient(<AccountView />), { url: "/account" });

    const row = screen.getByRole("link", { name: "Moje sceny" });
    expect(row).toHaveAttribute("href", "/scenes");
    expect(row.textContent).toBe("Moje sceny");
    const meetings = screen.getByRole("link", { name: "Moje terminy" });
    expect(meetings.closest("li")?.nextElementSibling).toBe(row.closest("li"));
    await screen.findByRole("link", { name: /^Moje punkty: 0 punktów/ });
  });
});
