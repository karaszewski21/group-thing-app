import { ChakraProvider } from "@chakra-ui/react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as scenesApi from "../api/scenes";
import type { AdminUserScenePage, AdminUserSceneResponse } from "../api/scenes";
import { UserScenesPage } from "../features/admin/UserScenesPage";
import { system } from "../theme/system";
import { createQueryWrapper } from "./queryClient";

vi.mock("../api/scenes", () => ({
  getAdminUserScenes: vi.fn(),
  setUserSceneBlocked: vi.fn(),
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

    expect(await screen.findByRole("heading", { level: 1, name: "User scenes" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Scenes created by users. Images are not moderated automatically — block a scene to hide it everywhere.",
      ),
    ).toBeInTheDocument();
    const all = await screen.findByRole("button", { name: "All (128)" });
    expect(all).toHaveAttribute("aria-pressed", "true");
    const blocked = screen.getByRole("button", { name: "Blocked (3)" });
    expect(blocked).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Active (125)" })).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(blocked);
    await waitFor(() => expect(scenesApi.getAdminUserScenes).toHaveBeenLastCalledWith(true, 1));
    expect(screen.getByRole("button", { name: "Blocked (3)" })).toHaveAttribute("aria-pressed", "true");
  });

  it("table row shows name, role, owner, usage, date and status", async () => {
    renderPage();

    const row = (await screen.findByText("Ognisko na plaży")).closest("tr") as HTMLElement;
    expect(within(row).getByText("Rola: gospodarz")).toBeInTheDocument();
    expect(within(row).getByText("Anna Kowalska")).toBeInTheDocument();
    expect(within(row).getByText("2 groups, 1 term")).toBeInTheDocument();
    expect(within(row).getByText("2026-12-01")).toBeInTheDocument();
    expect(within(row).getByText("Active")).toBeInTheDocument();
    expect(within(row).getByRole("button", { name: "Block" })).toBeInTheDocument();

    const unused = screen.getByText("Wieczór gier").closest("tr") as HTMLElement;
    expect(within(unused).getByText("—")).toBeInTheDocument();
    expect(within(unused).queryByText(/^Rola:/)).not.toBeInTheDocument();

    const blocked = screen.getByText("Kuchnia").closest("tr") as HTMLElement;
    expect(within(blocked).getByText("1 group")).toBeInTheDocument();
    expect(within(blocked).getByText("Blocked")).toBeInTheDocument();
    expect(within(blocked).getByRole("button", { name: "Unblock" })).toBeInTheDocument();
  });

  it("Block opens confirm with usage body, confirm calls setUserSceneBlocked(true)", async () => {
    vi.mocked(scenesApi.setUserSceneBlocked).mockResolvedValue({ ...BEACH, blocked: true });
    renderPage();

    const row = (await screen.findByText("Ognisko na plaży")).closest("tr") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Block" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Block this scene?")).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "„Ognisko na plaży” by Anna Kowalska is used in 2 groups and 1 term. They will show the group or default scene instead. The owner sees it as blocked and cannot assign it.",
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    expect(scenesApi.setUserSceneBlocked).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Block" }));
    });

    expect(scenesApi.setUserSceneBlocked).toHaveBeenCalledWith(BEACH.id, true);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("zero-usage confirm body", async () => {
    renderPage();

    const row = (await screen.findByText("Wieczór gier")).closest("tr") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Block" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(
      within(dialog).getByText(
        "„Wieczór gier” by Piotr Nowak is not used anywhere. The owner sees it as blocked and cannot assign it.",
      ),
    ).toBeInTheDocument();
  });

  it("Unblock applies at once", async () => {
    vi.mocked(scenesApi.setUserSceneBlocked).mockResolvedValue({ ...KITCHEN, blocked: false });
    renderPage();

    const row = (await screen.findByText("Kuchnia")).closest("tr") as HTMLElement;
    await act(async () => {
      fireEvent.click(within(row).getByRole("button", { name: "Unblock" }));
    });

    expect(scenesApi.setUserSceneBlocked).toHaveBeenCalledWith(KITCHEN.id, false);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});
