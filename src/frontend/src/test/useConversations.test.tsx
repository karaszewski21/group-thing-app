import type { QueryClient } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as conversationsApi from "../api/conversations";
import type { InboxPageResponse, InboxRow } from "../api/conversations";
import { useAuth } from "../auth/AuthContext";
import { useConversations } from "../hooks/useConversations";
import { createQueryWrapper, createTestQueryClient } from "./queryClient";

function pollInterval(client: QueryClient, view: string) {
  const query = client.getQueryCache().find({ queryKey: ["conversations", "ala", view] });
  const interval = query?.observers[0]?.options.refetchInterval;
  return typeof interval === "function" && query ? interval(query as never) : interval;
}

vi.mock("../auth/AuthContext", () => ({ useAuth: vi.fn() }));

vi.mock("../api/conversations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/conversations")>();
  return { chatErrorMessage: actual.chatErrorMessage, getConversations: vi.fn() };
});

function row(id: string): InboxRow {
  return {
    id,
    kind: "GROUP",
    title: "Grupa",
    item: null,
    counterpart_name: null,
    group_name: "Grupa",
    term_id: null,
    term_occurs_on: null,
    counterpart_is_organizer: false,
    unread_count: 0,
    read_only_reason: null,
    last_message: {
      body: "Cześć",
      sender_name: "Ala",
      is_mine: false,
      sender_is_organizer: false,
      created_at: "2026-12-10T10:00:00",
    },
  };
}

function page(ids: string[], nextCursor: string | null, archiveAfterDays = 90): InboxPageResponse {
  return { items: ids.map(row), next_cursor: nextCursor, archive_after_days: archiveAfterDays };
}

function loggedInAs(username: string) {
  vi.mocked(useAuth).mockReturnValue({ token: "jwt", username } as ReturnType<typeof useAuth>);
}

describe("useConversations", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("activeView_firstPage_pollsEvery20sAndExposesArchiveDays", async () => {
    loggedInAs("ala");
    vi.mocked(conversationsApi.getConversations).mockResolvedValue(page(["c1", "c2"], null, 30));
    const client = createTestQueryClient();
    const { result } = renderHook(() => useConversations("active"), { wrapper: createQueryWrapper(client) });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(conversationsApi.getConversations).toHaveBeenCalledWith("active", null);
    expect(result.current.data.map((r) => r.id)).toEqual(["c1", "c2"]);
    expect(result.current.archiveAfterDays).toBe(30);
    expect(result.current.hasMore).toBe(false);
    expect(pollInterval(client, "active")).toBe(20_000);
    const query = client.getQueryCache().find({ queryKey: ["conversations", "ala", "active"] });
    expect(query?.observers[0]?.options.refetchIntervalInBackground).toBeFalsy();
  });

  it("loadMore_appendsTheNextCursorPage_untilTheCursorIsNull_andStopsPolling", async () => {
    loggedInAs("ala");
    vi.mocked(conversationsApi.getConversations).mockImplementation((_view, cursor) =>
      Promise.resolve(cursor === null ? page(["c1"], "cur-1") : page(["c2"], null)),
    );
    const client = createTestQueryClient();
    const { result } = renderHook(() => useConversations("active"), { wrapper: createQueryWrapper(client) });

    await waitFor(() => expect(result.current.hasMore).toBe(true));
    await act(() => result.current.loadMore());

    await waitFor(() => expect(result.current.data.map((r) => r.id)).toEqual(["c1", "c2"]));
    expect(conversationsApi.getConversations).toHaveBeenLastCalledWith("active", "cur-1");
    expect(result.current.hasMore).toBe(false);
    expect(result.current.loadingMore).toBe(false);
    expect(pollInterval(client, "active")).toBe(false);
  });

  it("archivedView_isKeyedSeparately", async () => {
    loggedInAs("ala");
    vi.mocked(conversationsApi.getConversations).mockImplementation((view) =>
      Promise.resolve(view === "archived" ? page(["old"], null) : page(["new"], null)),
    );
    const client = createTestQueryClient();
    const wrapper = createQueryWrapper(client);
    const archived = renderHook(() => useConversations("archived"), { wrapper });
    const active = renderHook(() => useConversations("active"), { wrapper });

    await waitFor(() => expect(archived.result.current.data.map((r) => r.id)).toEqual(["old"]));
    await waitFor(() => expect(active.result.current.data.map((r) => r.id)).toEqual(["new"]));
    expect(client.getQueryCache().find({ queryKey: ["conversations", "ala", "archived"] })).toBeDefined();
  });

  it("loggedOut_doesNotFetch", () => {
    vi.mocked(useAuth).mockReturnValue({ token: null, username: null } as ReturnType<typeof useAuth>);
    const { result } = renderHook(() => useConversations("active"), { wrapper: createQueryWrapper() });

    expect(conversationsApi.getConversations).not.toHaveBeenCalled();
    expect(result.current.data).toEqual([]);
    expect(result.current.archiveAfterDays).toBeNull();
  });
});
