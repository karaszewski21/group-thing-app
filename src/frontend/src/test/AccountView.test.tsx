import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as conversationsApi from "../api/conversations";
import * as plansApi from "../api/plans";
import type { MyPlanResponse } from "../api/plans";
import * as pointsApi from "../api/points";
import { AccountView } from "../features/account/AccountView";
import { renderWithRoute } from "./renderWithRoute";
import { withQueryClient } from "./queryClient";

vi.mock("../api/points", () => ({
  getMyPoints: vi.fn(),
}));

vi.mock("../api/plans", () => ({
  getMyPlan: vi.fn(),
}));

vi.mock("../api/conversations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/conversations")>()),
  getChatBlocks: vi.fn(),
}));
vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ token: "tok", username: "ania", permissions: [] }) }));

const MY_PLAN: MyPlanResponse = {
  plan: "USER",
  name: "Użytkownik",
  limits: { groups: 3, featured: 3, scenes: 3 },
  usage: { groups: 1, featured: 0, scenes: 0 },
  upgrade: { plan: "ORGANIZATION_BASIC", name: "Organizacja Basic", limits: { groups: 10, featured: 5, scenes: 10 } },
};

vi.mock("../features/panel/appDataStore", () => ({
  useAppData: () => ({
    profile: { party_id: "p-1", display_name: "Anna Nowak", bio: null },
    organizationSlug: null,
    items: [],
    myGroups: [],
    logout: () => {},
  }),
  usePanelReload: () => () => {},
}));
vi.mock("../hooks/useUpdateMyProfile", () => ({ useUpdateMyProfile: () => ({ updateDetails: () => Promise.resolve() }) }));
vi.mock("../hooks/useMyOrganization", () => ({ useMyOrganization: () => ({ data: null }) }));
vi.mock("../hooks/useMyReservations", () => ({ useMyReservations: () => ({ data: [], loading: false }) }));
vi.mock("../hooks/useWants", () => ({ useWants: () => ({ data: [], loading: false, error: null }) }));

describe("AccountView", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(pointsApi.getMyPoints).mockResolvedValue({ balance: 0, held: 0, reputation: 0 });
    vi.mocked(plansApi.getMyPlan).mockResolvedValue(MY_PLAN);
    vi.mocked(conversationsApi.getChatBlocks).mockResolvedValue([]);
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

  it("links „Mój plan” to /plan with the plan's name, first in the account menu", async () => {
    renderWithRoute(withQueryClient(<AccountView />), { url: "/account" });

    const row = await screen.findByRole("link", { name: /^Mój plan/ });
    expect(row).toHaveAttribute("href", "/plan");
    await vi.waitFor(() => expect(row).toHaveTextContent("Użytkownik"));
    expect(row.closest("li")?.nextElementSibling).toBe(screen.getByRole("link", { name: "Moje lokalizacje" }).closest("li"));
    expect(screen.queryByRole("region", { name: "Twój plan" })).not.toBeInTheDocument();
  });

  it("„Wiadomości” section above the menu: inbox, archive and blocked people with the block count", async () => {
    vi.mocked(conversationsApi.getChatBlocks).mockResolvedValue([
      { party_id: "p-2", name: "Jan N.", created_at: "2026-12-09T10:00:00" },
      { party_id: "p-3", name: "promo_bot_77", created_at: "2026-12-02T10:00:00" },
    ]);
    renderWithRoute(withQueryClient(<AccountView />), { url: "/account" });

    const section = screen.getByRole("region", { name: "Wiadomości" });
    const links = within(section).getAllByRole("link");
    expect(links.map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["💬 Wiadomości", "/messages"],
      ["🗄️ Archiwum", "/messages/archive"],
      ["🚫 Zablokowane osoby", "/messages/blocked"],
    ]);
    await vi.waitFor(() => expect(links[2]).toHaveTextContent("🚫 Zablokowane osoby2"));
    const plan = screen.getByRole("link", { name: /^Mój plan/ });
    expect(section.compareDocumentPosition(plan) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("ends with the „Informacje” section under „Wyloguj się”", async () => {
    renderWithRoute(withQueryClient(<AccountView />), { url: "/account" });

    const logout = within(screen.getByRole("region", { name: "Ustawienia" })).getByRole("button", { name: "Wyloguj się" });
    const info = screen.getByRole("region", { name: "Informacje" });
    expect(logout.compareDocumentPosition(info) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(info).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/pomoc",
      "/regulamin",
      "/privacy",
      "/cookies",
    ]);
    expect(within(info).getByRole("button", { name: /^Ustawienia plików cookie/ })).toBeInTheDocument();
    await screen.findByRole("link", { name: /^Moje punkty: 0 punktów/ });
  });

  it("has a second „Wyloguj się” for the wide layout, under the profile card and shown only there", async () => {
    renderWithRoute(withQueryClient(<AccountView />), { url: "/account" });

    const [wide, phone] = screen.getAllByRole("button", { name: "Wyloguj się" });
    expect(wide).toHaveClass("hidden", "@4xl:flex");
    expect(phone).toHaveClass("flex", "@4xl:hidden");
    expect(screen.getByRole("link", { name: /^Mój profil/ }).compareDocumentPosition(wide)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(within(screen.getByRole("region", { name: "Ustawienia" })).getByRole("button", { name: "Wyloguj się" })).toBe(phone);
    await screen.findByRole("link", { name: /^Moje punkty: 0 punktów/ });
  });
});
