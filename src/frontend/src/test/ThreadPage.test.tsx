import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ConversationResponse, MessageResponse } from "../api/conversations";
import { useConversation } from "../hooks/useConversation";
import { useThread } from "../hooks/useThread";
import { useChatSafety } from "../hooks/useChatSafety";
import { useOpenAndNavigate } from "../hooks/useOpenAndNavigate";
import { ThreadPage } from "../features/messages/ThreadPage";
import { renderWithRoute } from "./renderWithRoute";

vi.mock("../hooks/useConversation", () => ({ useConversation: vi.fn() }));
vi.mock("../hooks/useThread", () => ({ useThread: vi.fn() }));
vi.mock("../hooks/useChatSafety", () => ({ useChatSafety: vi.fn() }));
vi.mock("../hooks/useOpenAndNavigate", () => ({ useOpenAndNavigate: vi.fn() }));

const itemConversation: ConversationResponse = {
  id: "c1",
  kind: "ITEM",
  title: "Klocki Lego Duplo",
  item: { id: "i9", name: "Klocki Lego Duplo", deleted: false, owner_slug: "ania" },
  counterpart_name: "Anna K.",
  group_name: null,
  term_id: null,
  term_occurs_on: null,
  counterpart_is_organizer: false,
  unread_count: 1,
  read_only_reason: null,
  participant_count: null,
  archive_after_days: 90,
};

const termOrgConversation: ConversationResponse = {
  id: "c4",
  kind: "TERM_ORG",
  title: "Wymianka sobotnia",
  item: null,
  counterpart_name: "Klub „Pod Lipą”",
  group_name: "Wymianka sobotnia",
  term_id: "t7",
  term_occurs_on: "2026-12-19T10:00:00",
  counterpart_is_organizer: true,
  unread_count: 0,
  read_only_reason: null,
  participant_count: null,
  archive_after_days: 90,
};

const groupConversation: ConversationResponse = {
  id: "c2",
  kind: "GROUP",
  title: "Joga w parku",
  item: null,
  counterpart_name: null,
  group_name: "Joga w parku",
  term_id: null,
  term_occurs_on: null,
  counterpart_is_organizer: false,
  unread_count: 0,
  read_only_reason: null,
  participant_count: 12,
  archive_after_days: 90,
};

const eventConversation: ConversationResponse = {
  id: "c3",
  kind: "EVENT",
  title: "Piknik sąsiedzki",
  item: null,
  counterpart_name: null,
  group_name: null,
  term_id: null,
  term_occurs_on: null,
  counterpart_is_organizer: false,
  unread_count: 0,
  read_only_reason: null,
  participant_count: 4,
  archive_after_days: 90,
};

const messages: MessageResponse[] = [
  {
    id: "m1",
    body: "W czwartek zajęcia przenosimy do sali przy Grochowskiej 12.",
    created_at: "2026-10-21T17:10:00",
    is_mine: false,
    sender_name: "Marta Nowak",
    sender_is_organizer: true,
  },
  {
    id: "m2",
    body: "Dzięki za info!",
    created_at: "2026-10-21T17:22:00",
    is_mine: false,
    sender_name: "Kasia W.",
    sender_is_organizer: false,
  },
  {
    id: "m3",
    body: "Będziemy z Zosią",
    created_at: "2026-10-21T17:30:00",
    is_mine: true,
    sender_name: "Ala K.",
    sender_is_organizer: false,
  },
];

const markRead = vi.fn();
const safety = {
  block: vi.fn(),
  unblock: vi.fn(),
  report: vi.fn(),
  reopen: vi.fn(),
  unblockParty: vi.fn(),
};
const openChat = vi.fn();

function mockConversation(partial: Partial<ReturnType<typeof useConversation>>) {
  vi.mocked(useConversation).mockReturnValue({
    conversation: null,
    notFound: false,
    denied: false,
    loading: false,
    error: null,
    refetch: vi.fn().mockResolvedValue(undefined),
    ...partial,
  });
}

function mockThread(items: MessageResponse[] = messages) {
  vi.mocked(useThread).mockReturnValue({
    items,
    hasOlder: false,
    loading: false,
    error: null,
    refetch: vi.fn().mockResolvedValue(undefined),
    loadOlder: vi.fn().mockResolvedValue(undefined),
    loadingOlder: false,
    send: vi.fn().mockResolvedValue(undefined),
    markRead,
  });
}

function renderPage(id = "c1") {
  return renderWithRoute(<ThreadPage />, { url: `/messages/${id}`, pattern: "/messages/:conversationId" });
}

describe("ThreadPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    markRead.mockResolvedValue(undefined);
    mockThread();
    for (const write of Object.values(safety)) write.mockResolvedValue(undefined);
    vi.mocked(useChatSafety).mockReturnValue(safety);
    openChat.mockResolvedValue(undefined);
    vi.mocked(useOpenAndNavigate).mockReturnValue({ open: openChat, busy: false, error: null });
  });

  it("itemThread_header_showsCounterpartAndItemLink", () => {
    mockConversation({ conversation: itemConversation });
    renderPage();

    const header = screen.getByRole("banner");
    expect(within(header).getByRole("heading", { name: "Klocki Lego Duplo" })).toBeInTheDocument();
    expect(header).toHaveTextContent("Rozmowa z: Anna K. · zobacz rzecz");
    expect(within(header).getByRole("link", { name: "zobacz rzecz" })).toHaveAttribute("href", "/ania/product/i9");
    expect(screen.getByLabelText("Wiadomość")).toBeInTheDocument();
  });

  it("itemThread_deletedItem_showsUsunieteWithoutLink", () => {
    mockConversation({
      conversation: { ...itemConversation, item: { id: "i9", name: "Klocki Lego Duplo", deleted: true, owner_slug: "ania" } },
    });
    renderPage();

    const header = screen.getByRole("banner");
    expect(header).toHaveTextContent("(usunięte)");
    expect(within(header).queryByRole("link", { name: "zobacz rzecz" })).not.toBeInTheDocument();
  });

  it("itemThread_narrowHeader_truncatesCounterpartNotItemLink", () => {
    mockConversation({ conversation: itemConversation });
    renderPage();

    const link = within(screen.getByRole("banner")).getByRole("link", { name: "zobacz rzecz" });
    expect(link).toHaveClass("shrink-0", "whitespace-nowrap");
    expect(screen.getByText("Rozmowa z: Anna K.")).toHaveClass("min-w-0", "truncate");
  });

  it("messageList_containsSrOnlyLabels_andOptsOutOfBrowserScrollAnchoring", () => {
    mockConversation({ conversation: groupConversation });
    renderPage("c2");

    const log = screen.getByRole("log", { name: "Wiadomości" });
    // `relative` keeps the absolutely positioned sr-only labels from growing the document.
    expect(log).toHaveClass("relative", "[overflow-anchor:none]");
    expect(within(log).getByText("Ty:")).toHaveClass("sr-only");
  });

  it.each([
    ["denied", { denied: true }, false],
    ["notFound", { notFound: true }, false],
    ["ready", { conversation: groupConversation }, true],
  ] as const)("%s_conversation_setsThreadPolling", (_name, partial, poll) => {
    mockConversation(partial);
    renderPage("c2");

    expect(useThread).toHaveBeenCalledWith("c2", { poll });
  });

  it("groupThread_showsParticipantsSenderNamesAndOrganizerChip", () => {
    mockConversation({ conversation: groupConversation });
    renderPage("c2");

    const header = screen.getByRole("banner");
    expect(within(header).getByRole("heading", { name: "Joga w parku · czat grupy" })).toBeInTheDocument();
    expect(header).toHaveTextContent("12 uczestników");
    expect(screen.getByText("Marta Nowak")).toBeInTheDocument();
    expect(screen.getByText("Organizator")).toBeInTheDocument();
    expect(screen.getByText("Kasia W.")).toBeInTheDocument();
    expect(screen.getByText("Będziemy z Zosią")).toBeInTheDocument();
  });

  it("eventThread_header_showsEventNameAndCzatWydarzenia", () => {
    mockConversation({ conversation: eventConversation });
    renderPage("c3");

    const header = screen.getByRole("banner");
    expect(within(header).getByRole("heading", { name: "Piknik sąsiedzki · czat wydarzenia" })).toBeInTheDocument();
    expect(header).toHaveTextContent("4 uczestników");
  });

  it.each([
    ["GROUP_DELETED", "Grupa usunięta", "Grupa usunięta — czat jest tylko do odczytu"],
    ["GROUP_PUBLIC", "Grupa publiczna", "Grupa jest publiczna — czat jest tylko do odczytu"],
  ] as const)("readOnly_%s_showsBannerInsteadOfComposer", (reason, headerLine, banner) => {
    mockConversation({ conversation: { ...groupConversation, read_only_reason: reason } });
    renderPage("c2");

    expect(screen.getByRole("banner")).toHaveTextContent(headerLine);
    expect(screen.getByRole("status")).toHaveTextContent(banner);
    expect(screen.queryByLabelText("Wiadomość")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Wyślij" })).not.toBeInTheDocument();
  });

  it.each([
    [{ notFound: true }, "Nie znaleziono rozmowy."],
    [{ denied: true }, "Nie masz dostępu do tej rozmowy."],
  ])("unavailable_%o_showsCopyAndInboxLink", (state, copy) => {
    mockConversation(state);
    renderPage();

    expect(screen.getByText(copy)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Wróć do wiadomości" })).toHaveAttribute("href", "/messages");
    expect(markRead).not.toHaveBeenCalled();
  });

  it("readMarker_marksNewestHeldMessage_andAgainWhenItChanges", async () => {
    mockConversation({ conversation: groupConversation });
    mockThread(messages.slice(0, 2));
    const { rerender } = renderPage("c2");

    await waitFor(() => expect(markRead).toHaveBeenCalledWith("m2"));
    expect(markRead).toHaveBeenCalledTimes(1);

    mockThread([
      ...messages,
      { ...messages[1], id: "m4", body: "Nowa", created_at: "2026-10-21T17:40:00" },
    ]);
    rerender(<ThreadPage />);

    await waitFor(() => expect(markRead).toHaveBeenCalledWith("m4"));
    expect(markRead).toHaveBeenCalledTimes(2);
  });

  it("readMarker_newestMessageIsMine_skipsMarkRead", async () => {
    mockConversation({ conversation: groupConversation });
    renderPage("c2");

    expect(await screen.findByText("Będziemy z Zosią")).toBeInTheDocument();
    expect(markRead).not.toHaveBeenCalled();
  });

  it("writableThread_focusesComposer", () => {
    mockConversation({ conversation: itemConversation });
    renderPage();

    expect(screen.getByLabelText("Wiadomość")).toHaveFocus();
  });

  it("readOnlyThread_doesNotMoveFocus", () => {
    mockConversation({ conversation: { ...groupConversation, read_only_reason: "GROUP_DELETED" } });
    renderPage("c2");

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(document.body).toHaveFocus();
  });

  it("sendRejectedAsReadOnly_refetchesConversation_andShowsAlertKeepingText", async () => {
    const refetchConversation = vi.fn().mockResolvedValue(undefined);
    mockConversation({ conversation: groupConversation, refetch: refetchConversation });
    const send = vi.fn().mockRejectedValue(new Error("Grupa jest publiczna — czat jest tylko do odczytu"));
    vi.mocked(useThread).mockReturnValue({ ...vi.mocked(useThread)(""), send });
    renderPage("c2");

    fireEvent.change(screen.getByLabelText("Wiadomość"), { target: { value: "Czy jutro gramy?" } });
    fireEvent.click(screen.getByRole("button", { name: "Wyślij" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Grupa jest publiczna — czat jest tylko do odczytu");
    expect(send).toHaveBeenCalledWith("Czy jutro gramy?");
    expect(refetchConversation).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Wiadomość")).toHaveValue("Czy jutro gramy?");
  });

  it("olderMessagesButton_callsLoadOlder_andShowsItsErrorInline", async () => {
    mockConversation({ conversation: itemConversation });
    const loadOlder = vi.fn().mockRejectedValue(new Error("Nie udało się wczytać wiadomości"));
    vi.mocked(useThread).mockReturnValue({ ...vi.mocked(useThread)(""), hasOlder: true, loadOlder });
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Wcześniejsze wiadomości" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się wczytać wiadomości");
    expect(loadOlder).toHaveBeenCalledTimes(1);
  });
  it.each([
    ["ITEM ready", itemConversation, true],
    ["TERM_ORG ready", termOrgConversation, true],
    ["ITEM blocked", { ...itemConversation, read_only_reason: "BLOCKED" }, false],
    ["ITEM banned", { ...itemConversation, read_only_reason: "CHAT_BANNED" }, false],
    ["GROUP", groupConversation, false],
    ["EVENT", eventConversation, false],
  ] as const)("actionsMenu_%s_shownOnlyForWritableOneToOne", (_label, conversation, shown) => {
    mockConversation({ conversation });
    renderPage(conversation.id);

    const button = screen.queryByRole("button", { name: "Więcej opcji" });
    if (shown) {
      expect(button).toHaveAttribute("aria-haspopup", "menu");
      expect(button).toHaveAttribute("aria-expanded", "false");
    } else {
      expect(button).not.toBeInTheDocument();
    }
  });

  it("actionsMenu_listsBlockThenReport_escClosesAndReturnsFocus_blockedByMeHidesBlock", () => {
    mockConversation({ conversation: itemConversation });
    const { unmount } = renderPage();

    const button = screen.getByRole("button", { name: "Więcej opcji" });
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    const items = within(screen.getByRole("menu")).getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual(["🚫 Zablokuj Anna K.", "⚑ Zgłoś do administratora"]);

    fireEvent.keyDown(items[0], { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
    unmount();

    mockConversation({ conversation: { ...itemConversation, read_only_reason: "BLOCKED_BY_ME" } });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Więcej opcji" }));
    expect(within(screen.getByRole("menu")).getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "⚑ Zgłoś do administratora",
    ]);
  });

  it("blockConfirm_showsCopy_andCallsBlock", async () => {
    mockConversation({ conversation: itemConversation });
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Więcej opcji" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "🚫 Zablokuj Anna K." }));

    const dialog = screen.getByRole("alertdialog", { name: "Zablokować Anna K.?" });
    expect(dialog).toHaveTextContent(
      "Ta osoba nie będzie mogła do Ciebie pisać ani zaczynać nowych rozmów. Rezerwacje i zamiany działają jak dotąd. Odblokujesz ją w Konto → Wiadomości → Zablokowane osoby.",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Zablokuj" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(safety.block).toHaveBeenCalledWith("c1");
  });

  it("reportSheet_submitsReasonCommentAndBlock_andKeepsSheetOpenOnError", async () => {
    mockConversation({ conversation: itemConversation });
    safety.report.mockRejectedValueOnce(new Error("Zgłosiłeś(aś) już tę osobę."));
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Więcej opcji" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "⚑ Zgłoś do administratora" }));

    const sheet = screen.getByRole("dialog", { name: "Zgłoś Anna K." });
    expect(sheet).toHaveTextContent("Administrator zobaczy powód, Twój opis i ostatnie wiadomości tej osoby z tej rozmowy.");
    expect(within(sheet).getAllByRole("radio").map((radio) => radio.closest("label")?.textContent)).toEqual([
      "Natarczywe wiadomości",
      "Bot / konto automatyczne",
      "Spam lub oszustwo",
    ]);
    expect(within(sheet).getByRole("radio", { name: "Natarczywe wiadomości" })).toBeChecked();
    expect(within(sheet).getByRole("checkbox", { name: "Zablokuj też tę osobę" })).toBeChecked();

    fireEvent.click(within(sheet).getByRole("radio", { name: "Spam lub oszustwo" }));
    fireEvent.change(within(sheet).getByPlaceholderText("Opisz krótko, co się dzieje (opcjonalnie)"), {
      target: { value: "Wysyła linki do przelewów" },
    });
    fireEvent.click(within(sheet).getByRole("button", { name: "Wyślij zgłoszenie" }));

    expect(await within(sheet).findByRole("alert")).toHaveTextContent("Zgłosiłeś(aś) już tę osobę.");
    expect(screen.getByRole("dialog", { name: "Zgłoś Anna K." })).toBeInTheDocument();
    expect(safety.report).toHaveBeenCalledWith("c1", {
      reason: "SPAM",
      comment: "Wysyła linki do przelewów",
      also_block: true,
    });

    fireEvent.click(within(sheet).getByRole("button", { name: "Wyślij zgłoszenie" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it.each([
    ["CHAT_BANNED", "Twoje konto ma zablokowaną możliwość pisania na czacie.", null],
    ["BLOCKED_BY_ME", "Zablokowałeś(aś) tę osobę.", "Odblokuj"],
    ["BLOCKED", "Nie możesz już pisać w tej rozmowie.", null],
    ["ARCHIVED", "Rozmowa jest w archiwum (brak wiadomości od 90 dni).", "Wznów rozmowę"],
  ] as const)("itemReadOnly_%s_showsBannerCopyAndAction", async (reason, copy, action) => {
    mockConversation({ conversation: { ...itemConversation, read_only_reason: reason } });
    renderPage();

    expect(screen.getByRole("status")).toHaveTextContent(copy);
    expect(screen.queryByLabelText("Wiadomość")).not.toBeInTheDocument();
    const header = screen.getByRole("banner");
    if (reason === "ARCHIVED") expect(header).toHaveTextContent("Rozmowa z: Anna K. · w archiwum");
    else expect(header).toHaveTextContent("Rozmowa z: Anna K. · zobacz rzecz");
    if (reason === "CHAT_BANNED") expect(screen.getByRole("status")).toHaveClass("text-danger");

    if (action === null) {
      expect(within(screen.getByTestId("read-only-banner")).queryByRole("button")).not.toBeInTheDocument();
      return;
    }
    fireEvent.click(screen.getByRole("button", { name: action }));
    const write = reason === "ARCHIVED" ? safety.reopen : safety.unblock;
    await waitFor(() => expect(write).toHaveBeenCalledWith("c1"));
  });

  it("termOrgThread_headerAsksOrganizer_hidesSenderNames_andOrganizerChangedAsksTheNewOne", async () => {
    mockConversation({ conversation: termOrgConversation });
    const { unmount } = renderPage("c4");

    const header = screen.getByRole("banner");
    expect(within(header).getByRole("heading", { name: "Wymianka sobotnia · pytanie o termin" })).toBeInTheDocument();
    expect(header).toHaveTextContent("Rozmowa z: Klub „Pod Lipą” (organizator)");
    expect(screen.queryByText("Marta Nowak")).not.toBeInTheDocument();
    expect(screen.queryByText("Kasia W.")).not.toBeInTheDocument();
    unmount();

    mockConversation({ conversation: { ...termOrgConversation, read_only_reason: "ORGANIZER_CHANGED" } });
    const { unmount: unmountChanged } = renderPage("c4");
    expect(screen.getByRole("banner")).toHaveTextContent("Organizator się zmienił");
    expect(screen.getByRole("banner")).not.toHaveTextContent("Rozmowa z:");
    expect(screen.getByRole("status")).toHaveTextContent("Organizator się zmienił — rozmowa jest tylko do odczytu.");
    fireEvent.click(screen.getByRole("button", { name: "Zapytaj nowego organizatora" }));
    await waitFor(() => expect(openChat).toHaveBeenCalledWith({ kind: "TERM_ORG", id: "t7" }));
    unmountChanged();

    mockConversation({
      conversation: { ...termOrgConversation, read_only_reason: "ORGANIZER_CHANGED", counterpart_is_organizer: false },
    });
    renderPage("c4");
    expect(screen.queryByRole("button", { name: "Zapytaj nowego organizatora" })).not.toBeInTheDocument();
  });
});
