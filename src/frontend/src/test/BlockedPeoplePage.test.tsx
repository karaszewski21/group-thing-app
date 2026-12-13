import { fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import * as conversationsApi from "../api/conversations";
import type { BlockedPartyResponse } from "../api/conversations";
import { BlockedPeoplePage } from "../features/messages/BlockedPeoplePage";
import { createQueryWrapper } from "./queryClient";
import { renderWithRoute } from "./renderWithRoute";

vi.mock("../api/conversations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/conversations")>()),
  getChatBlocks: vi.fn(),
  unblockParty: vi.fn(),
}));

vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ token: "tok", username: "ania" }) }));

const JAN: BlockedPartyResponse = { party_id: "p-2", name: "Jan Nowak", created_at: "2026-12-09T10:00:00" };
const BOT: BlockedPartyResponse = { party_id: "p-3", name: "promo_bot_77", created_at: "2026-12-02T10:00:00" };

function renderPage() {
  return renderWithRoute(<BlockedPeoplePage />, { url: "/messages/blocked", wrapper: createQueryWrapper() });
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("BlockedPeoplePage", () => {
  it("lists blocked people with initials, the date and „Odblokuj”, which lifts the block", async () => {
    vi.mocked(conversationsApi.getChatBlocks).mockResolvedValueOnce([JAN, BOT]).mockResolvedValue([BOT]);
    vi.mocked(conversationsApi.unblockParty).mockResolvedValue(undefined);
    renderPage();

    expect(screen.getByRole("heading", { level: 1, name: "Zablokowane osoby" })).toBeInTheDocument();
    expect(screen.getByText("Te osoby nie mogą do Ciebie pisać ani zaczynać rozmów.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "‹ Konto" })).toHaveAttribute("href", "/account");

    const list = await screen.findByRole("list", { name: "Zablokowane osoby" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("JN");
    expect(rows[0]).toHaveTextContent("Jan Nowak");
    expect(rows[0]).toHaveTextContent("od 9 grudnia");
    expect(rows[1]).toHaveTextContent("od 2 grudnia");

    fireEvent.click(within(rows[0]).getByRole("button", { name: "Odblokuj Jan Nowak" }));

    await vi.waitFor(() => expect(within(list).getAllByRole("listitem")).toHaveLength(1));
    expect(conversationsApi.unblockParty).toHaveBeenCalledWith("p-2");
  });

  it("a failed unblock shows an inline Polish error and keeps the row", async () => {
    vi.mocked(conversationsApi.getChatBlocks).mockResolvedValue([JAN]);
    vi.mocked(conversationsApi.unblockParty).mockRejectedValue(new ApiError(500, "Internal Server Error", null));
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Odblokuj Jan Nowak" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się odblokować — spróbuj ponownie");
    expect(screen.getByRole("listitem")).toHaveTextContent("Jan Nowak");
  });

  it("no blocks: an empty-state line instead of the list", async () => {
    vi.mocked(conversationsApi.getChatBlocks).mockResolvedValue([]);
    renderPage();

    expect(await screen.findByText("Nikogo nie blokujesz.")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Zablokowane osoby" })).not.toBeInTheDocument();
  });
});
