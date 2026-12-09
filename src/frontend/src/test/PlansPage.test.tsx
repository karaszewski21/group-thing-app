import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChakraProvider } from "@chakra-ui/react";
import { system } from "../theme/system";
import { ApiError } from "../api/client";
import type { AdminPlan, AdminPlansResponse } from "../api/plans";
import * as plansApi from "../api/plans";
import { PlansPage } from "../features/admin/PlansPage";
import { MY_PLAN_KEY } from "../hooks/myPlanKey";
import { createQueryWrapper, createTestQueryClient } from "./queryClient";
import { renderWithRoute } from "./renderWithRoute";

vi.mock("../api/plans", () => ({
  getMyPlan: vi.fn(),
  getAdminPlans: vi.fn(),
  updateAdminPlans: vi.fn(),
}));

const USER_PLAN: AdminPlan = {
  plan: "USER",
  name: "Użytkownik",
  max_active_groups: 3,
  max_featured_items: 3,
  max_user_scenes: 3,
  updated_at: "2026-12-08T10:00:00",
};

const BASIC_PLAN: AdminPlan = {
  plan: "ORGANIZATION_BASIC",
  name: "Organizacja Basic",
  max_active_groups: 10,
  max_featured_items: 5,
  max_user_scenes: 10,
  updated_at: "2026-12-08T10:05:00",
};

const PLANS: AdminPlansResponse = { plans: [USER_PLAN, BASIC_PLAN] };
const SAVE = "Zapisz";
const MY_PLAN_QUERY = [MY_PLAN_KEY, "token"];
const BASIC_FEATURED = "Wyróżnione rzeczy — Organizacja Basic";

function renderPage(client = createTestQueryClient()) {
  const QueryWrapper = createQueryWrapper(client);
  return renderWithRoute(<PlansPage />, {
    url: "/admin/plans",
    wrapper: ({ children }) => (
      <QueryWrapper>
        <ChakraProvider value={system}>{children}</ChakraProvider>
      </QueryWrapper>
    ),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(plansApi.getAdminPlans).mockResolvedValue(PLANS);
});

describe("PlansPage", () => {
  it("renders six integer inputs with the row labels, ranges and both plan columns", async () => {
    renderPage();

    expect(await screen.findByRole("heading", { level: 1, name: "Plany kont" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Limity dla każdego planu. 0 = funkcja wyłączona w tym planie. Zmiana działa od razu — istniejące grupy, sceny i wyróżnienia zostają.",
      ),
    ).toBeInTheDocument();
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("columnheader").map((th) => th.textContent)).toEqual([
      "Limit",
      "Użytkownik",
      "Organizacja Basic",
    ]);
    expect(within(table).getAllByRole("rowheader").map((th) => th.textContent)).toEqual([
      "Aktywne grupy0–100",
      "Wyróżnione rzeczy0–20",
      "Własne sceny0–100",
    ]);

    const inputs = within(table).getAllByRole("textbox");
    expect(inputs).toHaveLength(6);
    for (const input of inputs) {
      expect(input).toHaveAttribute("type", "text");
      expect(input).toHaveAttribute("inputmode", "numeric");
      expect(input).toHaveAttribute("pattern", "[0-9]*");
    }
    expect(inputs.map((input) => (input as HTMLInputElement).value)).toEqual(["3", "10", "3", "5", "3", "10"]);
    expect(screen.getByLabelText("Aktywne grupy — Użytkownik")).toHaveValue("3");
    expect(screen.getByLabelText(BASIC_FEATURED)).toHaveValue("5");
    expect(
      screen.getByText(
        "Plan wynika z konta: osoba = Użytkownik, właściciel organizacji = Organizacja Basic. Oba plany są darmowe.",
      ),
    ).toBeInTheDocument();
  });

  it("shows „Najwyżej 20.” for 25 featured and keeps Zapisz aria-disabled with the hint", async () => {
    renderPage();

    const input = await screen.findByLabelText(BASIC_FEATURED);
    fireEvent.change(input, { target: { value: "25" } });

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Najwyżej 20.");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-describedby", expect.stringContaining(alert.id));
    const save = screen.getByRole("button", { name: SAVE });
    expect(save).toHaveAttribute("aria-disabled", "true");
    expect(save).not.toBeDisabled();
    expect(screen.getByText("Popraw błędy, aby zapisać.")).toBeInTheDocument();

    fireEvent.click(save);
    expect(plansApi.updateAdminPlans).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "abc" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Wpisz liczbę całkowitą.");

    fireEvent.change(input, { target: { value: "0" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: SAVE })).not.toHaveAttribute("aria-disabled");
    expect(screen.queryByText("Popraw błędy, aby zapisać.")).not.toBeInTheDocument();
  });

  it("sends both rows with their updated_at as the PUT body", async () => {
    vi.mocked(plansApi.updateAdminPlans).mockResolvedValue({
      plans: [USER_PLAN, { ...BASIC_PLAN, max_featured_items: 7, updated_at: "2026-12-08T11:00:00" }],
    });
    renderPage();

    fireEvent.change(await screen.findByLabelText(BASIC_FEATURED), { target: { value: "7" } });
    fireEvent.change(screen.getByLabelText("Własne sceny — Użytkownik"), { target: { value: "0" } });
    // The live region is mounted, empty, before the save, so the announcement is read out.
    const status = screen.getByRole("status");
    expect(status).toBeEmptyDOMElement();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: SAVE }));
    });

    await waitFor(() =>
      expect(plansApi.updateAdminPlans).toHaveBeenCalledWith({
        plans: [
          {
            plan: "USER",
            max_active_groups: 3,
            max_featured_items: 3,
            max_user_scenes: 0,
            updated_at: USER_PLAN.updated_at,
          },
          {
            plan: "ORGANIZATION_BASIC",
            max_active_groups: 10,
            max_featured_items: 7,
            max_user_scenes: 10,
            updated_at: BASIC_PLAN.updated_at,
          },
        ],
      }),
    );
    await waitFor(() => expect(status).toHaveTextContent("Zapisano plany."));
  });

  it("shows the server's 409 message verbatim", async () => {
    const message = "Ustawienia zostały zmienione w międzyczasie. Odśwież stronę.";
    vi.mocked(plansApi.updateAdminPlans).mockRejectedValue(
      new ApiError(409, "Conflict", { status: 409, error: "Conflict", message }),
    );
    renderPage();

    fireEvent.change(await screen.findByLabelText("Aktywne grupy — Organizacja Basic"), { target: { value: "12" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: SAVE }));
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });

  it("marks the cached „Twój plan” read stale after a save", async () => {
    vi.mocked(plansApi.updateAdminPlans).mockResolvedValue(PLANS);
    const client = createTestQueryClient();
    client.setQueryData(MY_PLAN_QUERY, { plan: "USER" });
    renderPage(client);

    fireEvent.change(await screen.findByLabelText("Aktywne grupy — Użytkownik"), { target: { value: "4" } });
    expect(client.getQueryState(MY_PLAN_QUERY)?.isInvalidated).toBe(false);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: SAVE }));
    });

    await waitFor(() => expect(client.getQueryState(MY_PLAN_QUERY)?.isInvalidated).toBe(true));
  });
});
