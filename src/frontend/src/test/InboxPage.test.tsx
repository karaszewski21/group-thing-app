import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithRoute } from "./renderWithRoute";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import * as conversationsApi from "../api/conversations";
import type { InboxPageResponse, InboxRow } from "../api/conversations";
import { InboxPage } from "../features/messages/InboxPage";
import { createQueryWrapper } from "./queryClient";

vi.mock("../api/conversations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/conversations")>()),
  getConversations: vi.fn(),
}));

vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ token: "tok", username: "ania" }) }));

function row(over: Partial<InboxRow> = {}): InboxRow {
  return {
    id: "c1",
    kind: "ITEM",
    title: "Klocki Lego Duplo",
    item: { id: "i1", name: "Klocki Lego Duplo", deleted: false, owner_slug: "ania" },
    counterpart_name: "Anna K.",
    group_name: null,
    term_id: null,
    term_occurs_on: null,
    counterpart_is_organizer: false,
    unread_count: 0,
    read_only_reason: null,
    last_message: {
      body: "Tak, są kompletne.",
      sender_name: "Anna K.",
      is_mine: false,
      sender_is_organizer: false,
      created_at: "2026-10-22T10:41:00",
    },
    ...over,
  };
}

function page(items: InboxRow[]): InboxPageResponse {
  return { items, next_cursor: null, archive_after_days: 90 };
}

function renderInbox() {
  return renderWithRoute(<InboxPage />, { url: "/messages", wrapper: createQueryWrapper() });
}

function renderArchive() {
  return renderWithRoute(<InboxPage view="archived" />, { url: "/messages/archive", wrapper: createQueryWrapper() });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-22T14:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("InboxPage", () => {
  it("rows: chip, title, sender prefix, unread bold with a count, link to the thread", async () => {
    vi.mocked(conversationsApi.getConversations).mockResolvedValue(page([
      row({ unread_count: 2 }),
      row({
        id: "c2",
        kind: "GROUP",
        title: "Joga w parku",
        item: null,
        counterpart_name: null,
        group_name: "Joga w parku",
        read_only_reason: "GROUP_DELETED",
        last_message: { ...row().last_message, sender_name: "Kasia", sender_is_organizer: true, body: "W czwartek sala." },
      }),
      row({
        id: "c3",
        kind: "TERM",
        title: "Termin: śr 29.10 17:00",
        item: null,
        counterpart_name: null,
        group_name: "Joga w parku",
        last_message: { ...row().last_message, sender_name: "Ania", is_mine: true, body: "Przyniosę matę." },
      }),
    ]));
    renderInbox();

    const links = await screen.findAllByRole("link", { name: /Rzecz|Grupa|Termin/ });
    expect(links.map((l) => l.getAttribute("href"))).toEqual([
      "/messages/c1",
      "/messages/c2",
      "/messages/c3",
    ]);

    const [item, group, term] = links;
    expect(within(item).getByText("Rzecz")).toBeInTheDocument();
    expect(within(item).getByText("Klocki Lego Duplo")).toBeInTheDocument();
    expect(item).toHaveTextContent("Anna K.: Tak, są kompletne.");
    expect(item).toHaveTextContent("2 nieprzeczytane");
    expect(within(item).getByText("Klocki Lego Duplo")).toHaveClass("font-extrabold");

    expect(within(group).getByText("Grupa")).toHaveClass("text-primary-fg");
    expect(group).toHaveTextContent("Organizator: W czwartek sala.");
    expect(within(group).getByText("Joga w parku")).not.toHaveClass("font-extrabold");

    expect(within(term).getByText("Termin")).toBeInTheDocument();
    expect(term).toHaveTextContent("Ty: Przyniosę matę.");
    expect(term).toHaveTextContent("12:41");
  });

  it("event row: the Wydarzenie chip and the party icon", async () => {
    vi.mocked(conversationsApi.getConversations).mockResolvedValue(page([
      row({ id: "c4", kind: "EVENT", title: "Piknik sąsiedzki", item: null, counterpart_name: null }),
    ]));
    renderInbox();

    const link = await screen.findByRole("link", { name: /Piknik sąsiedzki/ });
    expect(link).toHaveAttribute("href", "/messages/c4");
    expect(within(link).getByText("Wydarzenie")).toHaveClass("bg-accent-soft");
    expect(within(link).getByText("🎉")).toHaveAttribute("aria-hidden", "true");
  });

  it("no conversations: the dashed empty card", async () => {
    vi.mocked(conversationsApi.getConversations).mockResolvedValue(page([]));
    renderInbox();

    expect(
      await screen.findByText(
        "Nie masz jeszcze rozmów. Zapytaj o rzecz na jej stronie albo napisz na czacie swojej grupy lub terminu.",
      ),
    ).toBeInTheDocument();
  });

  it("loading: a skeleton row", () => {
    vi.mocked(conversationsApi.getConversations).mockReturnValue(new Promise(() => {}));
    renderInbox();

    expect(screen.getByRole("status")).toHaveTextContent("Wczytywanie wiadomości…");
  });

  it("error: inline Polish message with a retry", async () => {
    vi.mocked(conversationsApi.getConversations)
      .mockRejectedValueOnce(new ApiError(500, "Internal Server Error", null))
      .mockResolvedValueOnce(page([row()]));
    renderInbox();

    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się wczytać wiadomości");
    fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));

    expect(await screen.findByRole("link", { name: /Klocki Lego Duplo/ })).toBeInTheDocument();
  });

  it("tabs: „Aktywne” is current on /messages, „Archiwum” links to /messages/archive", async () => {
    vi.mocked(conversationsApi.getConversations).mockResolvedValue(page([row()]));
    renderInbox();

    const active = screen.getByRole("link", { name: "Aktywne" });
    const archive = screen.getByRole("link", { name: "Archiwum" });
    expect(active).toHaveAttribute("href", "/messages");
    expect(active).toHaveAttribute("aria-current", "page");
    expect(archive).toHaveAttribute("href", "/messages/archive");
    expect(archive).not.toHaveAttribute("aria-current");
    await screen.findByRole("link", { name: /Klocki Lego Duplo/ });
    expect(conversationsApi.getConversations).toHaveBeenCalledWith("active", null);
    expect(screen.queryByText(/Rozmowy bez nowych wiadomości/)).not.toBeInTheDocument();
  });

  it("organizer question row: the „PYTANIE” chip and the question icon", async () => {
    vi.mocked(conversationsApi.getConversations).mockResolvedValue(page([
      row({
        id: "c5",
        kind: "TERM_ORG",
        title: "Wymianka sobotnia",
        item: null,
        group_name: "Wymianka sobotnia",
        term_id: "t1",
        term_occurs_on: "2026-11-08T10:00:00",
        counterpart_name: "Kasia S.",
        counterpart_is_organizer: true,
      }),
    ]));
    renderInbox();

    const link = await screen.findByRole("link", { name: /Wymianka sobotnia/ });
    expect(link).toHaveAttribute("href", "/messages/c5");
    expect(within(link).getByText("PYTANIE")).toBeInTheDocument();
    expect(within(link).getByText("❓")).toHaveAttribute("aria-hidden", "true");
  });

  it("„Pokaż więcej” loads the next page and disappears after the last one", async () => {
    vi.mocked(conversationsApi.getConversations)
      .mockResolvedValueOnce({ ...page([row()]), next_cursor: "cur-1" })
      .mockResolvedValueOnce(page([row({ id: "c9", title: "Lampa biurkowa" })]));
    renderInbox();

    fireEvent.click(await screen.findByRole("button", { name: "Pokaż więcej" }));

    expect(await screen.findByRole("link", { name: /Lampa biurkowa/ })).toBeInTheDocument();
    expect(conversationsApi.getConversations).toHaveBeenLastCalledWith("active", "cur-1");
    expect(screen.getByRole("link", { name: /Klocki Lego Duplo/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pokaż więcej" })).not.toBeInTheDocument();
  });

  it("archive: the archived view, the current tab and the intro with the day count", async () => {
    vi.mocked(conversationsApi.getConversations).mockResolvedValue({ ...page([row()]), archive_after_days: 45 });
    renderArchive();

    expect(
      await screen.findByText(
        "Rozmowy bez nowych wiadomości od 45 dni. Są tylko do odczytu — przycisk „Napisz” przywraca rozmowę.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Archiwum" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Aktywne" })).not.toHaveAttribute("aria-current");
    expect(conversationsApi.getConversations).toHaveBeenCalledWith("archived", null);
  });
});
