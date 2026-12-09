import { fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import * as plansApi from "../api/plans";
import type { MyPlanResponse } from "../api/plans";
import { AccountPlanView } from "../features/account/AccountPlanView";
import { renderWithRoute } from "./renderWithRoute";
import { createTestQueryClient, withQueryClient } from "./queryClient";

vi.mock("../api/plans", () => ({ getMyPlan: vi.fn() }));
vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ token: "tok", username: "ania", permissions: [] }) }));

const USER_PLAN: MyPlanResponse = {
  plan: "USER",
  name: "Użytkownik",
  limits: { groups: 3, featured: 3, scenes: 0 },
  usage: { groups: 3, featured: 1, scenes: 0 },
  upgrade: { plan: "ORGANIZATION_BASIC", name: "Organizacja Basic", limits: { groups: 10, featured: 5, scenes: 10 } },
};

const ORGANIZATION_PLAN: MyPlanResponse = {
  plan: "ORGANIZATION_BASIC",
  name: "Organizacja Basic",
  limits: { groups: 10, featured: 5, scenes: 10 },
  usage: { groups: 2, featured: 0, scenes: 1 },
  upgrade: null,
};

function renderSection(client = createTestQueryClient()) {
  return renderWithRoute(withQueryClient(<AccountPlanView />, client), { url: "/plan" });
}

describe("AccountPlanView", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("shows a person's usage, the limit badge, a disabled feature and the founding link", async () => {
    vi.mocked(plansApi.getMyPlan).mockResolvedValue(USER_PLAN);
    renderSection();

    expect(screen.getByRole("heading", { level: 1, name: "Mój plan" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "‹ Konto" })).toHaveAttribute("href", "/account");
    const section = await screen.findByRole("region", { name: "Użytkownik" });
    expect(within(section).getByText("Darmowy")).toBeInTheDocument();
    const rows = within(section).getAllByRole("listitem");
    expect(rows.map((row) => row.firstElementChild?.children[1]?.textContent)).toEqual([
      "Grupy",
      "Wyróżnione rzeczy",
      "Własne sceny",
    ]);
    expect(rows[0]).toHaveTextContent("3 z 3");
    expect(within(rows[0]).getByText("limit")).toBeInTheDocument();
    expect(rows[1]).toHaveTextContent("1 z 3");
    expect(rows[0]).toHaveTextContent("Masz już 3 grupy. Usuń jedną albo załóż organizację, żeby dodać kolejną.");
    expect(within(rows[1]).queryByText("limit")).not.toBeInTheDocument();
    expect(rows[2]).toHaveTextContent("wyłączone");
    expect(rows[2].querySelector(".bg-line")).toBeNull();
    expect(rows[1].querySelector(".bg-line")).not.toBeNull();

    const offer = screen.getByRole("region", { name: "Potrzebujesz więcej grup? Załóż organizację" });
    const cells = within(offer)
      .getAllByRole("row")
      .slice(1)
      .map((row) => Array.from(row.querySelectorAll("th, td"), (cell) => cell.textContent));
    expect(cells).toEqual([
      ["Grupy", "3", "do 10"],
      ["Wyróżnione rzeczy", "3", "do 5"],
      ["Własne sceny", "—", "do 10"],
      ["Strona organizacji", "—", "tak"],
      ["Podstawowe statystyki", "—", "tak"],
    ]);
    expect(within(offer).getByRole("link", { name: "Załóż organizację" })).toHaveAttribute("href", "/organization");
  });

  it("shows no founding offer on the Organization plan, but the way to its statistics", async () => {
    vi.mocked(plansApi.getMyPlan).mockResolvedValue(ORGANIZATION_PLAN);
    renderSection();

    const section = await screen.findByRole("region", { name: "Organizacja Basic" });
    expect(within(section).queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByText(/Załóż organizację/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Statystyki organizacji/ })).toHaveAttribute("href", "/organization/stats");
  });

  it("shows a loading line, then the error with a retry", async () => {
    let fail: (error: unknown) => void = () => {};
    vi.mocked(plansApi.getMyPlan).mockReturnValue(new Promise((_, reject) => (fail = reject)));
    renderSection();

    expect(screen.getByText("Ładowanie planu…")).toBeInTheDocument();
    fail(new ApiError(500, "Internal Server Error", { detail: "Błąd serwera", status: 500, title: "Błąd" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Błąd serwera");

    vi.mocked(plansApi.getMyPlan).mockResolvedValue(ORGANIZATION_PLAN);
    fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));
    expect(await screen.findByRole("region", { name: "Organizacja Basic" })).toBeInTheDocument();
  });
});
