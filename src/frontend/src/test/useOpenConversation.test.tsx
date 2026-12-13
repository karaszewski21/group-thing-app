import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../api/client";
import type { ConversationResponse } from "../api/conversations";
import { useOpenAndNavigate } from "../hooks/useOpenAndNavigate";
import { useOpenConversation, type ChatTarget } from "../hooks/useOpenConversation";
import { createQueryWrapper, createTestQueryClient } from "./queryClient";
import { getTestLocation, routeWrapper } from "./renderWithRoute";

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return { ApiError: actual.ApiError, api: { post: vi.fn() } };
});

function conversation(id: string): ConversationResponse {
  return {
    id,
    kind: "ITEM",
    title: "Rower",
    item: null,
    counterpart_name: null,
    group_name: null,
    term_id: null,
    term_occurs_on: null,
    counterpart_is_organizer: false,
    unread_count: 0,
    read_only_reason: null,
    participant_count: null,
    archive_after_days: 90,
  };
}

type OpenAndNavigate = ReturnType<typeof useOpenAndNavigate>;

/** Renders `useOpenAndNavigate` on a page at `/start`; `chat` is its latest value. */
function renderOpenAndNavigate(): { readonly chat: OpenAndNavigate } {
  const { result } = renderHook(() => useOpenAndNavigate(), {
    wrapper: routeWrapper({ url: "/start", wrapper: createQueryWrapper() }),
  });
  return {
    get chat() {
      return result.current;
    },
  };
}

describe("useOpenConversation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it.each<[string, ChatTarget, string, Record<string, string>]>([
    ["ITEM", { kind: "ITEM", id: "i1" }, "/conversations/item", { item_id: "i1" }],
    [
      "ITEM with a reservation",
      { kind: "ITEM", id: "i1", reservationId: "r1" },
      "/conversations/item",
      { item_id: "i1", reservation_id: "r1" },
    ],
    [
      "ITEM with a proposal",
      { kind: "ITEM", id: "i1", proposalId: "p1" },
      "/conversations/item",
      { item_id: "i1", proposal_id: "p1" },
    ],
    ["TERM_ORG as the asker", { kind: "TERM_ORG", id: "t1" }, "/conversations/term-org", { term_id: "t1" }],
    [
      "TERM_ORG to an attendee",
      { kind: "TERM_ORG", id: "t1", partyId: "pa1" },
      "/conversations/term-org",
      { term_id: "t1", party_id: "pa1" },
    ],
    ["GROUP", { kind: "GROUP", id: "g1" }, "/conversations/group", { group_id: "g1" }],
    ["TERM", { kind: "TERM", id: "t1" }, "/conversations/term", { term_id: "t1" }],
    ["EVENT", { kind: "EVENT", id: "e1" }, "/conversations/event", { event_id: "e1" }],
  ])("open_%s_postsItsBodyAndInvalidatesTheInbox", async (_label, target, path, body) => {
    vi.mocked(api.post).mockResolvedValue(conversation("c1"));
    const client = createTestQueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const { result } = renderHook(() => useOpenConversation(), { wrapper: createQueryWrapper(client) });

    await expect(result.current.openConversation(target)).resolves.toBe("c1");
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.post).mock.calls[0]?.[0]).toBe(path);
    expect(JSON.parse(JSON.stringify(vi.mocked(api.post).mock.calls[0]?.[1]))).toEqual(body);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["conversations"] });
  });

  it("open_failure_rejectsWithPolishCopy", async () => {
    vi.mocked(api.post).mockRejectedValue(new ApiError(403, "Forbidden", null));
    const { result } = renderHook(() => useOpenConversation(), { wrapper: createQueryWrapper() });

    await expect(result.current.openConversation({ kind: "GROUP", id: "g1" })).rejects.toThrow(
      "Nie masz dostępu do tego czatu.",
    );
  });
});

describe("useOpenAndNavigate", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("open_success_navigatesToTheThread", async () => {
    vi.mocked(api.post).mockResolvedValue(conversation("c7"));
    const result = renderOpenAndNavigate();

    await act(() => result.chat.open({ kind: "TERM", id: "t1" }));

    expect(getTestLocation().pathname).toBe("/messages/c7");
    expect(result.chat).toMatchObject({ busy: false, error: null });
  });

  it("open_failure_keepsThePageAndExposesTheError", async () => {
    vi.mocked(api.post).mockRejectedValue(new ApiError(404, "Not Found", null));
    const result = renderOpenAndNavigate();

    await act(() => result.chat.open({ kind: "ITEM", id: "i1" }));

    await waitFor(() => expect(result.chat.error).toBe("Nie znaleziono — mogło zostać usunięte."));
    expect(result.chat.busy).toBe(false);
    expect(getTestLocation().pathname).toBe("/start");
  });
});
