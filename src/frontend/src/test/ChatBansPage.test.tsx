import { ChakraProvider } from "@chakra-ui/react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as adminChatApi from "../api/adminChat";
import type { ChatBanResponse } from "../api/adminChat";
import { ChatBansPage } from "../features/admin/ChatBansPage";
import { system } from "../theme/system";
import { createQueryWrapper } from "./queryClient";

vi.mock("../auth/AuthContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../auth/AuthContext")>();
  return { ...actual, useAuth: vi.fn() };
});

vi.mock("../api/adminChat", () => ({
  getChatReports: vi.fn(),
  getChatReportCount: vi.fn(),
  banFromChatReport: vi.fn(),
  dismissChatReport: vi.fn(),
  getChatBans: vi.fn(),
  unbanChatParty: vi.fn(),
}));

import { useAuth } from "../auth/AuthContext";

const BOT: ChatBanResponse = {
  party_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  name: "promo_bot_77",
  created_at: "2026-12-10T13:00:00",
  reason: "BOT",
  reports_against_count: 2,
};

const SPAMMER: ChatBanResponse = {
  party_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  name: "spam.sklep",
  created_at: "2026-12-01T09:00:00",
  reason: null,
  reports_against_count: 0,
};

const FOOTER =
  "Zablokowane konto może czytać rozmowy, ale nie może pisać ani zaczynać nowych. Jego wcześniejsze wiadomości zostają.";

function renderPage() {
  return render(
    <ChakraProvider value={system}>
      <ChatBansPage />
    </ChakraProvider>,
    { wrapper: createQueryWrapper() },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(useAuth).mockReturnValue({
    token: "test-token",
    username: "admin",
    displayName: "Admin",
    permissions: ["ADMIN"],
    login: vi.fn(),
    register: vi.fn(),
    loginWithGoogle: vi.fn(),
    logout: vi.fn(),
    expireSession: vi.fn(),
  });
  vi.mocked(adminChatApi.getChatBans).mockResolvedValue([BOT, SPAMMER]);
  vi.mocked(adminChatApi.unbanChatParty).mockResolvedValue(undefined);
});

function rowOf(name: string): HTMLElement {
  const row = screen.getByText(name).closest("tr");
  if (row === null) throw new Error(`no row for ${name}`);
  return row;
}

describe("ChatBansPage", () => {
  it("lists the banned accounts with date, reason and report count above the footer note", async () => {
    renderPage();

    expect(await screen.findByRole("heading", { level: 1, name: "Zablokowane konta (czat)" })).toBeInTheDocument();
    expect(await screen.findByText("promo_bot_77")).toBeInTheDocument();
    for (const column of ["Konto", "Od", "Powód / zgłoszenie"]) {
      expect(screen.getByRole("columnheader", { name: column })).toBeInTheDocument();
    }
    const bot = rowOf("promo_bot_77");
    expect(within(bot).getByText("10 gru 2026")).toBeInTheDocument();
    expect(within(bot).getByText("Bot / konto automatyczne — 2 zgłoszenia")).toBeInTheDocument();
    expect(within(rowOf("spam.sklep")).getByText("—")).toBeInTheDocument();
    expect(screen.getByText(FOOTER)).toBeInTheDocument();
  });

  it("unbans a row with „Odblokuj”", async () => {
    renderPage();
    await screen.findByText("spam.sklep");

    await act(async () => {
      fireEvent.click(within(rowOf("spam.sklep")).getByRole("button", { name: "Odblokuj" }));
    });

    await waitFor(() => expect(adminChatApi.unbanChatParty).toHaveBeenCalledWith(SPAMMER.party_id));
  });
});
