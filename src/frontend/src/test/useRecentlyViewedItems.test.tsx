import { QueryClient } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "../api/client";
import { getItemsByIds } from "../api/recentlyViewed";
import type { ProductSearchResult } from "../api/search";
import { useRecentlyViewedItems } from "../hooks/useRecentlyViewedItems";
import { createQueryWrapper } from "./queryClient";

vi.mock("../api/client", async (importActual) => {
  const actual = await importActual<typeof import("../api/client")>();
  return { ApiError: actual.ApiError, api: { get: vi.fn() } };
});

vi.mock("../api/recentlyViewed", async (importActual) => {
  const actual = await importActual<typeof import("../api/recentlyViewed")>();
  return { getItemsByIds: vi.fn(actual.getItemsByIds) };
});

function product(id: string): ProductSearchResult {
  return {
    kind: "product",
    id,
    title: `Rzecz ${id}`,
    subtitle: null,
    href: `/ania/product/${id}`,
    meta: {
      mode: "GIFT",
      points_price: null,
      condition: "GOOD",
      thumb_url: null,
      reserved: false,
      reserved_until: null,
      pending_proposals: 0,
      proposed_by_me: false,
    },
  };
}

function problem(status: number): ApiError {
  return new ApiError(status, "Błąd", { detail: `Błąd ${status}`, status, title: "Błąd" });
}

describe("useRecentlyViewedItems", () => {
  beforeEach(() => {
    vi.mocked(getItemsByIds).mockReset();
    vi.mocked(getItemsByIds).mockResolvedValue([]);
  });

  it("useRecentlyViewedItems_noIds_asksForNothing", () => {
    const { result } = renderHook(() => useRecentlyViewedItems([], "anna"), {
      wrapper: createQueryWrapper(),
    });

    expect(getItemsByIds).not.toHaveBeenCalled();
    expect(result.current.data).toEqual([]);
  });

  it("useRecentlyViewedItems_viewerChange_refetches", async () => {
    const { rerender } = renderHook(({ viewer }) => useRecentlyViewedItems(["a", "b"], viewer), {
      wrapper: createQueryWrapper(),
      initialProps: { viewer: null as string | null },
    });
    await waitFor(() => expect(getItemsByIds).toHaveBeenCalledTimes(1));

    rerender({ viewer: "anna" });

    await waitFor(() => expect(getItemsByIds).toHaveBeenCalledTimes(2));
    expect(getItemsByIds).toHaveBeenLastCalledWith(["a", "b"]);
  });

  it("useRecentlyViewedItems_viewerChange_dropsThePreviousViewersCards", async () => {
    vi.mocked(getItemsByIds).mockResolvedValueOnce([product("a")]);
    const { result, rerender } = renderHook(({ viewer }) => useRecentlyViewedItems(["a"], viewer), {
      wrapper: createQueryWrapper(),
      initialProps: { viewer: "anna" as string | null },
    });
    await waitFor(() => expect(result.current.data).toEqual([product("a")]));

    vi.mocked(getItemsByIds).mockReturnValue(new Promise(() => {}));
    rerender({ viewer: "bartek" });

    expect(result.current.loading).toBe(true);
    expect(result.current.data).toEqual([]);
  });

  it("useRecentlyViewedItems_sameViewerNewIds_keepsTheCardsWhileLoading", async () => {
    vi.mocked(getItemsByIds).mockResolvedValueOnce([product("a")]);
    const { result, rerender } = renderHook(({ ids }) => useRecentlyViewedItems(ids, "anna"), {
      wrapper: createQueryWrapper(),
      initialProps: { ids: ["a"] },
    });
    await waitFor(() => expect(result.current.data).toEqual([product("a")]));

    vi.mocked(getItemsByIds).mockReturnValue(new Promise(() => {}));
    rerender({ ids: ["b", "a"] });

    await waitFor(() => expect(getItemsByIds).toHaveBeenLastCalledWith(["b", "a"]));
    expect(result.current.data).toEqual([product("a")]);
  });

  it.each([
    [503, 1],
    [500, 3],
  ])("useRecentlyViewedItems_status%i_asksTimes%i", async (status, calls) => {
    vi.mocked(getItemsByIds).mockRejectedValue(problem(status));
    const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
    const { result } = renderHook(() => useRecentlyViewedItems(["a"], null), {
      wrapper: createQueryWrapper(client),
    });

    await waitFor(() => expect(result.current.error).toBe(`Błąd ${status}`));
    expect(getItemsByIds).toHaveBeenCalledTimes(calls);
  });
});

describe("getItemsByIds", () => {
  beforeEach(() => {
    vi.mocked(api.get).mockReset();
    vi.mocked(api.get).mockResolvedValue([]);
  });

  it("getItemsByIds_severalIds_repeatsTheIdsParam", async () => {
    const { getItemsByIds: realGetItemsByIds } =
      await vi.importActual<typeof import("../api/recentlyViewed")>("../api/recentlyViewed");

    await realGetItemsByIds(["a", "b"]);

    expect(api.get).toHaveBeenCalledWith("/public/items?ids=a&ids=b");
  });
});
