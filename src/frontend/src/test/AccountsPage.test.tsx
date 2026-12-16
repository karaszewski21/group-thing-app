import { ChakraProvider } from "@chakra-ui/react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as accountsApi from "../api/adminAccounts";
import type { AdminAccountResponse } from "../api/adminAccounts";
import type { Page } from "../api/pagination";
import { AccountsPage } from "../features/admin/AccountsPage";
import { system } from "../theme/system";
import { createQueryWrapper } from "./queryClient";
import { renderWithRoute } from "./renderWithRoute";

vi.mock("../api/adminAccounts", () => ({
  getAdminAccounts: vi.fn(),
}));

const ADMIN: AdminAccountResponse = {
  party_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  display_name: "Anna Kowalska",
  email: "anna@example.com",
  email_verified: true,
  has_password: true,
  has_google: true,
  permissions: ["ADMIN", "EDIT", "READ"],
  organization: { name: "Fundacja Ania", slug: "fundacja-ania" },
  created_at: "2026-12-01T09:30:00",
};

const GUEST: AdminAccountResponse = {
  ...ADMIN,
  party_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  display_name: "Piotr Nowak",
  email: "piotr@example.com",
  email_verified: false,
  has_google: false,
  permissions: ["EDIT", "READ"],
  organization: null,
  created_at: "2026-11-30T18:00:00",
};

function pageWith(items: AdminAccountResponse[]): Page<AdminAccountResponse> {
  return { items, total: items.length, page: 1, size: 20 };
}

function renderPage() {
  return renderWithRoute(
    <ChakraProvider value={system}>
      <AccountsPage />
    </ChakraProvider>,
    { url: "/admin/users", wrapper: createQueryWrapper() },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(accountsApi.getAdminAccounts).mockResolvedValue(pageWith([ADMIN, GUEST]));
});

describe("AccountsPage", () => {
  it("lists accounts with profile and Organization links, sign-in methods and extra permissions", async () => {
    renderPage();

    expect(await screen.findByRole("heading", { level: 1, name: "Konta" })).toBeInTheDocument();
    const anna = (await screen.findByRole("link", { name: "Anna Kowalska" })).closest("tr")!;
    expect(screen.getByRole("link", { name: "Anna Kowalska" })).toHaveAttribute("href", `/${ADMIN.party_id}`);
    expect(within(anna).getByRole("link", { name: "Fundacja Ania" })).toHaveAttribute("href", "/fundacja-ania");
    expect(within(anna).getByText("Hasło, Google")).toBeInTheDocument();
    expect(within(anna).getByText("ADMIN")).toBeInTheDocument();
    expect(within(anna).getByText("Potwierdzony")).toBeInTheDocument();

    const piotr = screen.getByRole("link", { name: "Piotr Nowak" }).closest("tr")!;
    expect(within(piotr).getByText("Niepotwierdzony")).toBeInTheDocument();
    expect(within(piotr).queryByText("EDIT")).not.toBeInTheDocument();
    expect(screen.getByText("2 z 2 kont")).toBeInTheDocument();
  });

  it("searches after typing and shows the no-match state", async () => {
    renderPage();
    await screen.findByRole("link", { name: "Anna Kowalska" });
    vi.mocked(accountsApi.getAdminAccounts).mockResolvedValue(pageWith([]));

    fireEvent.change(screen.getByRole("searchbox", { name: "Szukaj kont" }), { target: { value: "zofia" } });

    await waitFor(() => expect(accountsApi.getAdminAccounts).toHaveBeenLastCalledWith("zofia", 1));
    expect(await screen.findByText("Brak kont pasujących do wyszukiwania")).toBeInTheDocument();
  });
});
