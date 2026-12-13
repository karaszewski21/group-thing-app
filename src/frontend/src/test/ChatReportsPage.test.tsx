import { ChakraProvider } from "@chakra-ui/react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as adminChatApi from "../api/adminChat";
import type { ChatReportList, ChatReportResponse } from "../api/adminChat";
import { ChatReportsPage } from "../features/admin/ChatReportsPage";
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

const BOT_REPORT: ChatReportResponse = {
  id: "11111111-1111-4111-8111-111111111111",
  reported_party_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  reported_name: "promo_bot_77",
  reports_against_count: 2,
  reason: "BOT",
  reporter_name: "Anna K.",
  comment: "Wysyła ten sam link do wszystkich",
  status: "NEW",
  created_at: "2026-12-10T13:02:00",
  resolved_at: null,
  snapshot: [
    { body: "Super okazja! wejdź na …", created_at: "2026-12-10T12:58:00" },
    { body: "Odpisz szybko!!", created_at: "2026-12-10T12:59:00" },
  ],
};

const PUSHY_REPORT: ChatReportResponse = {
  ...BOT_REPORT,
  id: "22222222-2222-4222-8222-222222222222",
  reported_party_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  reported_name: "Jan N.",
  reports_against_count: 1,
  reason: "NATARCZYWY",
  reporter_name: "Marek W.",
  comment: null,
  snapshot: [{ body: "czemu nie odpisujesz", created_at: "2026-12-09T21:20:00" }],
};

function listOf(items: ChatReportResponse[]): ChatReportList {
  return { items, counts: { new: 2, resolved: 5 } };
}

function renderPage() {
  return render(
    <ChakraProvider value={system}>
      <ChatReportsPage />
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
  vi.mocked(adminChatApi.getChatReports).mockImplementation(async (status) =>
    status === "NEW"
      ? listOf([BOT_REPORT, PUSHY_REPORT])
      : listOf([{ ...PUSHY_REPORT, status: "DISMISSED", resolved_at: "2026-12-10T15:00:00" }]),
  );
  vi.mocked(adminChatApi.getChatReportCount).mockResolvedValue({ count: 2 });
  vi.mocked(adminChatApi.getChatBans).mockResolvedValue([]);
  vi.mocked(adminChatApi.banFromChatReport).mockResolvedValue(undefined);
  vi.mocked(adminChatApi.dismissChatReport).mockResolvedValue(undefined);
});

function rowOf(name: string): HTMLElement {
  const row = screen.getByText(name).closest("tr");
  if (row === null) throw new Error(`no row for ${name}`);
  return row;
}

describe("ChatReportsPage", () => {
  it("lists NEW reports with the reason label, comment or „(bez komentarza)” and the snapshot", async () => {
    renderPage();

    expect(await screen.findByRole("heading", { level: 1, name: "Zgłoszenia" })).toBeInTheDocument();
    expect(await screen.findByText("promo_bot_77")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nowe (2)" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Rozpatrzone" })).toHaveAttribute("aria-pressed", "false");
    for (const column of ["Zgłoszony", "Powód", "Zgłaszający / komentarz", "Ostatnie wiadomości (kopia)"]) {
      expect(screen.getByRole("columnheader", { name: column })).toBeInTheDocument();
    }

    const bot = rowOf("promo_bot_77");
    expect(within(bot).getByText("2 zgłoszenia")).toBeInTheDocument();
    expect(within(bot).getByText("Bot / konto automatyczne")).toBeInTheDocument();
    expect(within(bot).getByText("Anna K.")).toBeInTheDocument();
    expect(within(bot).getByText("„Wysyła ten sam link do wszystkich”")).toBeInTheDocument();
    const snapshot = within(bot).getByRole("list", { name: "Ostatnie wiadomości (kopia)" });
    expect(within(snapshot).getAllByRole("listitem")).toHaveLength(2);
    expect(snapshot).toHaveTextContent("Odpisz szybko!!");

    const pushy = rowOf("Jan N.");
    expect(within(pushy).getByText("1 zgłoszenie")).toBeInTheDocument();
    expect(within(pushy).getByText("Natarczywe wiadomości")).toBeInTheDocument();
    expect(within(pushy).getByText("(bez komentarza)")).toBeInTheDocument();
  });

  it("bans after the confirm and dismisses at once", async () => {
    renderPage();
    await screen.findByText("promo_bot_77");

    fireEvent.click(within(rowOf("promo_bot_77")).getByRole("button", { name: "Zablokuj na czacie" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("promo_bot_77");
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Zablokuj" }));
    });
    await waitFor(() => expect(adminChatApi.banFromChatReport).toHaveBeenCalledWith(BOT_REPORT.id));

    await act(async () => {
      fireEvent.click(within(rowOf("Jan N.")).getByRole("button", { name: "Odrzuć" }));
    });
    await waitFor(() => expect(adminChatApi.dismissChatReport).toHaveBeenCalledWith(PUSHY_REPORT.id));
  });

  it("shows resolved reports with their outcome and no actions on the „Rozpatrzone” tab", async () => {
    renderPage();
    await screen.findByText("promo_bot_77");

    fireEvent.click(screen.getByRole("button", { name: "Rozpatrzone" }));

    await waitFor(() => expect(adminChatApi.getChatReports).toHaveBeenCalledWith("RESOLVED"));
    expect(await screen.findByText("Odrzucone")).toBeInTheDocument();
    expect(screen.queryByText("promo_bot_77")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Zablokuj na czacie" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Odrzuć" })).not.toBeInTheDocument();
  });
});
