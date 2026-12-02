import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useItemTake, type TakeContext } from "../features/product/useItemTake";
import * as itemReservationsApi from "../api/itemReservations";
import * as inventoriesApi from "../api/inventories";
import type { InventoryBalanceResponse, MyInventoryItemResponse } from "../api/inventories";
import type { ItemTakeResponse } from "../api/itemReservations";
import type { SwapProposalResponse } from "../api/termItemListings";
import { ApiError } from "../api/client";
import { EVENT_KEY } from "../hooks/useEvent";
import { ITEM_ACTIONS_KEY } from "../hooks/useItemActions";
import { ITEM_DETAILS_KEY } from "../hooks/useItemDetail";
import { ORGANIZATION_LAYOUT_KEY } from "../hooks/useOrganizationLayout";
import { OWNER_ITEMS_KEY } from "../hooks/useOwnerItems";
import { POINTS_KEY } from "../hooks/usePointsConfig";
import { createQueryWrapper, createTestQueryClient } from "./queryClient";

vi.mock("../api/itemReservations", () => ({ takeItem: vi.fn(), proposeItemSwap: vi.fn() }));
vi.mock("../api/inventories", () => ({ getMyInventoryItems: vi.fn(), getInventoryItemBalance: vi.fn() }));

const TERM: TakeContext = {
  kind: "TERM",
  id: "t1",
  name: "Muzyczne Skrzaty",
  starts_at: "2026-11-05T17:00:00",
  path: "/ania/group/g1/term/t1",
};

const personalTake: ItemTakeResponse = { item_id: "i1", product_name: "Kurtka", context: null };

const termTake: ItemTakeResponse = {
  item_id: "i1",
  product_name: "Kurtka",
  context: { ...TERM, has_started: false },
};

const proposal: SwapProposalResponse = {
  id: "s1",
  proposer_party_id: "p2",
  listing_item_id: "i1",
  offered_item_id: "m1",
  proposer_reservation_id: "r2",
  status: "PROPOSED",
  created_at: "2026-10-01T10:00:00",
  updated_at: "2026-10-01T10:00:00",
};

const mySwapItem: MyInventoryItemResponse = {
  id: "m1",
  inventory_id: "inv",
  owner_inventory_id: "inv",
  product_id: "pr1",
  product_name: "Blender",
  condition: "GOOD",
  listing_status: "ACTIVE",
  added_at: "2026-10-01T10:00:00",
  created_at: "2026-10-01T10:00:00",
  updated_at: "2026-10-01T10:00:00",
  listing_mode: "SWAP",
  listing_visibility: "PUBLIC",
  points_price: null,
  is_featured: false,
  location_id: null,
  points_value: null,
  photos_moderation_pending: false,
  balance_status: "AVAILABLE",
  reservation_id: null,
  pending_proposals: 0,
};

const available: InventoryBalanceResponse = {
  id: "b1",
  item_id: "m1",
  status: "AVAILABLE",
  reserved_at: null,
  due_date: null,
  reservation_id: null,
};

function renderTake({ isLoggedIn = true, client = createTestQueryClient() } = {}) {
  const deps = {
    isLoggedIn,
    refetch: vi.fn().mockResolvedValue(undefined),
    showToast: vi.fn(),
  };
  const view = renderHook(() => useItemTake(deps), { wrapper: createQueryWrapper(client) });
  return { ...view, deps };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(inventoriesApi.getMyInventoryItems).mockResolvedValue([mySwapItem]);
  vi.mocked(inventoriesApi.getInventoryItemBalance).mockResolvedValue(available);
});

describe("useItemTake", () => {
  it("a personal GIFT takes with the PERSONAL context, toasts, without a success sheet", async () => {
    vi.mocked(itemReservationsApi.takeItem).mockResolvedValue(personalTake);
    const { result, deps } = renderTake();

    act(() => result.current.take("i1", "GIFT", { kind: "PERSONAL" }));

    await waitFor(() => expect(deps.showToast).toHaveBeenCalled());
    expect(itemReservationsApi.takeItem).toHaveBeenCalledWith("i1", {
      context: { kind: "PERSONAL" },
      reservation_type: "GIFT",
    });
    expect(deps.showToast).toHaveBeenCalledWith("Zarezerwowano!");
    expect(result.current.takeSuccess).toBeNull();
  });

  it("a failed take toasts the error and opens no success sheet", async () => {
    vi.mocked(itemReservationsApi.takeItem).mockRejectedValue(new Error("boom"));
    const { result, deps } = renderTake();

    act(() => result.current.take("i1", "GIFT", { kind: "PERSONAL" }));

    await waitFor(() => expect(deps.showToast).toHaveBeenCalledWith("Nie udało się wziąć tej rzeczy"));
    expect(result.current.takeSuccess).toBeNull();
  });

  it("a TERM target sends the term's kind and id", async () => {
    vi.mocked(itemReservationsApi.takeItem).mockResolvedValue(termTake);
    const { result } = renderTake();

    act(() => result.current.take("i1", "GIFT", TERM));

    await waitFor(() => expect(result.current.takeSuccess).not.toBeNull());
    expect(itemReservationsApi.takeItem).toHaveBeenCalledWith("i1", {
      context: { kind: "TERM", id: "t1" },
      reservation_type: "GIFT",
    });
    expect(result.current.takeSuccess).toEqual({ itemId: "i1", itemName: "Kurtka", target: TERM });
  });

  it("SWAP opens the picker, then proposes with the chosen item and the context", async () => {
    vi.mocked(itemReservationsApi.proposeItemSwap).mockResolvedValue(proposal);
    const { result, deps } = renderTake();

    act(() => result.current.take("i1", "SWAP", TERM));
    await waitFor(() => expect(result.current.swap.itemId).toBe("i1"));
    expect(result.current.swap.availableItems).toEqual([{ id: "m1", productName: "Blender", condition: "GOOD" }]);
    expect(itemReservationsApi.proposeItemSwap).not.toHaveBeenCalled();

    act(() => result.current.swap.confirm("i1"));

    await waitFor(() =>
      expect(itemReservationsApi.proposeItemSwap).toHaveBeenCalledWith("i1", {
        context: { kind: "TERM", id: "t1" },
        offered_item_id: "m1",
      }),
    );
    await waitFor(() => expect(deps.showToast).toHaveBeenCalledWith("Zaproponowano zamianę! Szczegóły w Twoim panelu"));
    expect(result.current.swap.itemId).toBeNull();
    expect(itemReservationsApi.takeItem).not.toHaveBeenCalled();
  });

  it("the swap picker leaves out own items that already have pending proposals", async () => {
    vi.mocked(inventoriesApi.getMyInventoryItems).mockResolvedValue([
      { ...mySwapItem, id: "m2", product_name: "Toster", pending_proposals: 2 },
      mySwapItem,
    ]);
    const { result } = renderTake();

    act(() => result.current.take("i1", "SWAP", TERM));

    await waitFor(() => expect(result.current.swap.itemId).toBe("i1"));
    expect(result.current.swap.availableItems).toEqual([{ id: "m1", productName: "Blender", condition: "GOOD" }]);
    expect(result.current.swap.offeredItemId).toBe("m1");
  });

  it.each([
    ["personal", { kind: "PERSONAL" } as const, personalTake],
    ["term", TERM, termTake],
  ])("a %s take sets takenItemId", async (_label, target, response) => {
    vi.mocked(itemReservationsApi.takeItem).mockResolvedValue(response);
    const { result } = renderTake();
    expect(result.current.takenItemId).toBeNull();

    act(() => result.current.take("i1", "GIFT", target));

    await waitFor(() => expect(result.current.takenItemId).toBe("i1"));
  });

  it("a swap proposal and a failed take leave takenItemId null", async () => {
    vi.mocked(itemReservationsApi.proposeItemSwap).mockResolvedValue(proposal);
    vi.mocked(itemReservationsApi.takeItem).mockRejectedValue(new Error("boom"));
    const { result, deps } = renderTake();

    act(() => result.current.take("i1", "SWAP", { kind: "PERSONAL" }));
    await waitFor(() => expect(result.current.swap.itemId).toBe("i1"));
    act(() => result.current.swap.confirm("i1"));
    await waitFor(() => expect(deps.showToast).toHaveBeenCalledWith("Zaproponowano zamianę! Szczegóły w Twoim panelu"));
    expect(result.current.takenItemId).toBeNull();

    act(() => result.current.take("i1", "GIFT", { kind: "PERSONAL" }));
    await waitFor(() => expect(deps.showToast).toHaveBeenCalledWith("Nie udało się wziąć tej rzeczy"));
    expect(result.current.takenItemId).toBeNull();
  });

  it("awaits invalidation of every affected prefix before refetching", async () => {
    vi.mocked(itemReservationsApi.takeItem).mockResolvedValue(personalTake);
    const client = createTestQueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const { result, deps } = renderTake({ client });

    act(() => result.current.take("i1", "GIFT", { kind: "PERSONAL" }));

    await waitFor(() => expect(deps.refetch).toHaveBeenCalled());
    const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey);
    expect(keys).toEqual(
      expect.arrayContaining([
        [ITEM_ACTIONS_KEY],
        [ITEM_DETAILS_KEY],
        [OWNER_ITEMS_KEY],
        [EVENT_KEY],
        [ORGANIZATION_LAYOUT_KEY],
        ["notifications"],
        ["groupAccess"],
      ]),
    );
    expect(Math.max(...invalidate.mock.invocationCallOrder)).toBeLessThan(deps.refetch.mock.invocationCallOrder[0]);
  });

  it("an anonymous caller hits the account gate instead of taking", async () => {
    const { result } = renderTake({ isLoggedIn: false });

    act(() => result.current.take("i1", "GIFT", { kind: "PERSONAL" }));

    await waitFor(() => expect(result.current.gateOpen).toBe(true));
    expect(itemReservationsApi.takeItem).not.toHaveBeenCalled();
  });
  it("POINTS opens the points sheet after the context, then takes with the price and refreshes points and actions", async () => {
    vi.mocked(itemReservationsApi.takeItem).mockResolvedValue(termTake);
    const client = createTestQueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const { result, deps } = renderTake({ client });

    act(() => result.current.take("i1", "POINTS", TERM));
    await waitFor(() => expect(result.current.points.itemId).toBe("i1"));
    expect(result.current.points.target).toEqual(TERM);
    expect(itemReservationsApi.takeItem).not.toHaveBeenCalled();

    act(() => result.current.points.confirm("i1", 60));

    await waitFor(() => expect(deps.refetch).toHaveBeenCalled());
    expect(itemReservationsApi.takeItem).toHaveBeenCalledWith("i1", {
      context: { kind: "TERM", id: "t1" },
      reservation_type: "POINTS",
      points_price: 60,
    });
    const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey);
    expect(keys).toEqual(expect.arrayContaining([[POINTS_KEY], [ITEM_ACTIONS_KEY]]));
    expect(Math.max(...invalidate.mock.invocationCallOrder)).toBeLessThan(deps.refetch.mock.invocationCallOrder[0]);
    expect(result.current.points.itemId).toBeNull();
    expect(result.current.takeSuccess).toEqual({ itemId: "i1", itemName: "Kurtka", target: TERM });
    expect(result.current.takenItemId).toBe("i1");
  });

  it("a refused POINTS take keeps the sheet open with the server's message and no toast", async () => {
    const body = { status: 409, error: "Conflict", message: "Cena zmieniła się — odśwież." };
    vi.mocked(itemReservationsApi.takeItem).mockRejectedValue(new ApiError(409, "Conflict", body));
    const { result, deps } = renderTake();

    act(() => result.current.take("i1", "POINTS", { kind: "PERSONAL" }));
    await waitFor(() => expect(result.current.points.itemId).toBe("i1"));
    act(() => result.current.points.confirm("i1", 60));

    await waitFor(() => expect(result.current.points.error).toBe("Cena zmieniła się — odśwież."));
    expect(result.current.points.itemId).toBe("i1");
    expect(deps.showToast).not.toHaveBeenCalled();

    await act(() => result.current.points.refresh());
    expect(result.current.points.error).toBeNull();
    expect(deps.refetch).toHaveBeenCalled();
  });
});
