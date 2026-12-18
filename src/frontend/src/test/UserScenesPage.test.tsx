import { ChakraProvider } from "@chakra-ui/react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import * as scenesApi from "../api/scenes";
import type { AdminUserScenePage, AdminUserSceneResponse } from "../api/scenes";
import { UserScenesPage } from "../features/admin/UserScenesPage";
import { system } from "../theme/system";
import { createQueryWrapper } from "./queryClient";

vi.mock("../api/scenes", () => ({
  getAdminUserScenes: vi.fn(),
  setUserSceneBlocked: vi.fn(),
  deleteUserScene: vi.fn(),
  getMeetingAvatar: vi.fn(),
}));

const BEACH: AdminUserSceneResponse = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Ognisko na plaży",
  organizer_role: "gospodarz",
  owner_party_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  owner_name: "Anna Kowalska",
  avatar: { url: "/media/beach-w1600.webp", thumb_url: "/media/beach-w400.webp", fit: null },
  usage: { groups: 2, terms: 1 },
  blocked: false,
  created_at: "2026-12-01T09:30:00",
};

const GAMES: AdminUserSceneResponse = {
  ...BEACH,
  id: "22222222-2222-4222-8222-222222222222",
  name: "Wieczór gier",
  organizer_role: null,
  owner_name: "Piotr Nowak",
  usage: { groups: 0, terms: 0 },
  created_at: "2026-11-30T18:00:00",
};

const KITCHEN: AdminUserSceneResponse = {
  ...BEACH,
  id: "33333333-3333-4333-8333-333333333333",
  name: "Kuchnia",
  organizer_role: null,
  owner_name: "Jan Wiśniewski",
  usage: { groups: 1, terms: 0 },
  blocked: true,
  created_at: "2026-11-28T08:00:00",
};

function pageWith(items: AdminUserSceneResponse[]): AdminUserScenePage {
  return { items, total: items.length, page: 1, size: 20, counts: { all: 128, active: 125, blocked: 3 } };
}

function renderPage() {
  return render(
    <ChakraProvider value={system}>
      <UserScenesPage />
    </ChakraProvider>,
    { wrapper: createQueryWrapper() },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(scenesApi.getAdminUserScenes).mockResolvedValue(pageWith([BEACH, GAMES, KITCHEN]));
  vi.mocked(scenesApi.getMeetingAvatar).mockResolvedValue(null);
});

describe("UserScenesPage", () => {
  it("renders heading, description and filters with counts (aria-pressed)", async () => {
    renderPage();

    expect(await screen.findByRole("heading", { level: 1, name: "Sceny użytkowników" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Sceny tworzone przez użytkowników. Obrazy nie są moderowane automatycznie — zablokuj scenę, aby ukryć ją wszędzie.",
      ),
    ).toBeInTheDocument();
    const all = await screen.findByRole("button", { name: "Wszystkie (128)" });
    expect(all).toHaveAttribute("aria-pressed", "true");
    const blocked = screen.getByRole("button", { name: "Zablokowane (3)" });
    expect(blocked).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Aktywne (125)" })).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(blocked);
    await waitFor(() => expect(scenesApi.getAdminUserScenes).toHaveBeenLastCalledWith(true, 1));
    expect(screen.getByRole("button", { name: "Zablokowane (3)" })).toHaveAttribute("aria-pressed", "true");
  });

  it("table row shows name, role, owner, usage, date and status", async () => {
    renderPage();

    const row = (await screen.findByText("Ognisko na plaży")).closest("tr") as HTMLElement;
    expect(within(row).getByText("Rola: gospodarz")).toBeInTheDocument();
    expect(within(row).getByText("Anna Kowalska")).toBeInTheDocument();
    expect(within(row).getByText("2 grupy, 1 termin")).toBeInTheDocument();
    expect(within(row).getByText("01.12.2026")).toBeInTheDocument();
    expect(within(row).getByText("Aktywna")).toBeInTheDocument();
    expect(within(row).getByRole("button", { name: "Zablokuj" })).toBeInTheDocument();

    const unused = screen.getByText("Wieczór gier").closest("tr") as HTMLElement;
    expect(within(unused).getByText("—")).toBeInTheDocument();
    expect(within(unused).queryByText(/^Rola:/)).not.toBeInTheDocument();

    const blocked = screen.getByText("Kuchnia").closest("tr") as HTMLElement;
    expect(within(blocked).getByText("1 grupa")).toBeInTheDocument();
    expect(within(blocked).getByText("Zablokowana")).toBeInTheDocument();
    expect(within(blocked).getByRole("button", { name: "Odblokuj" })).toBeInTheDocument();
  });

  it("Block opens confirm with usage body, confirm calls setUserSceneBlocked(true)", async () => {
    vi.mocked(scenesApi.setUserSceneBlocked).mockResolvedValue({ ...BEACH, blocked: true });
    renderPage();

    const row = (await screen.findByText("Ognisko na plaży")).closest("tr") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Zablokuj" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Zablokować scenę?")).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "Scena „Ognisko na plaży” (Anna Kowalska) jest używana w: 2 grupy i 1 termin. Pokażą one zamiast niej scenę grupy albo domyślną. Właściciel zobaczy ją jako zablokowaną i nie przypisze jej ponownie.",
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Anuluj" })).toBeInTheDocument();
    expect(scenesApi.setUserSceneBlocked).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Zablokuj" }));
    });

    expect(scenesApi.setUserSceneBlocked).toHaveBeenCalledWith(BEACH.id, true);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("zero-usage confirm body", async () => {
    renderPage();

    const row = (await screen.findByText("Wieczór gier")).closest("tr") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Zablokuj" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(
      within(dialog).getByText(
        "Scena „Wieczór gier” (Piotr Nowak) nie jest nigdzie używana. Właściciel zobaczy ją jako zablokowaną i nie przypisze jej ponownie.",
      ),
    ).toBeInTheDocument();
  });

  it("Delete asks first, then deletes; a refusal stays in the dialog", async () => {
    vi.mocked(scenesApi.deleteUserScene)
      .mockRejectedValueOnce(new ApiError(404, "Not Found", { message: "Nie znaleziono sceny." }))
      .mockResolvedValueOnce(undefined);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Usuń scenę Ognisko na plaży" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/jest używana w 2 grupach i 1 terminie\..*Właściciel: Anna Kowalska\./)).toBeInTheDocument();
    expect(scenesApi.deleteUserScene).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Usuń" }));
    expect(await within(dialog).findByText("Nie znaleziono sceny.")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Usuń" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(scenesApi.deleteUserScene).toHaveBeenLastCalledWith(BEACH.id);
    expect(scenesApi.getAdminUserScenes).toHaveBeenCalledTimes(2);
  });

  it("Unblock applies at once", async () => {
    vi.mocked(scenesApi.setUserSceneBlocked).mockResolvedValue({ ...KITCHEN, blocked: false });
    renderPage();

    const row = (await screen.findByText("Kuchnia")).closest("tr") as HTMLElement;
    await act(async () => {
      fireEvent.click(within(row).getByRole("button", { name: "Odblokuj" }));
    });

    expect(scenesApi.setUserSceneBlocked).toHaveBeenCalledWith(KITCHEN.id, false);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});
