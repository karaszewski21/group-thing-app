import { fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { getMyReservations, type MyReservationResponse } from "../api/reservations";
import { withdrawSwapProposal } from "../api/termItemListings";
import { ReservedItemsView } from "../features/items/ReservedItemsView";
import { createQueryWrapper } from "./queryClient";
import { renderWithRoute } from "./renderWithRoute";

vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ token: "t", username: null, permissions: [] }) }));
vi.mock("../api/reservations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/reservations")>()),
  getMyReservations: vi.fn(),
}));
vi.mock("../api/termItemListings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/termItemListings")>()),
  withdrawSwapProposal: vi.fn(),
}));

function reservation(overrides: Partial<MyReservationResponse> = {}): MyReservationResponse {
  return {
    item_id: "item-1",
    product_name: "Rowerek biegowy",
    thumb_url: null,
    item_path: "/ola/product/item-1",
    owner_name: "Ola",
    mode: "GIFT",
    status: "PENDING",
    reservation_id: "res-1",
    proposal_id: null,
    context_kind: "PERSONAL",
    context_name: null,
    occurs_at: null,
    reserved_at: "2026-11-08T10:00:00",
    held_points: null,
    ...overrides,
  };
}

function renderView() {
  return renderWithRoute(<ReservedItemsView />, { url: "/items/reserved", wrapper: createQueryWrapper() });
}

describe("ReservedItemsView", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("lists pickups and swap offers in their own sections, each linking to its page with pickup and status", async () => {
    vi.mocked(getMyReservations).mockResolvedValue([
      reservation(),
      reservation({
        item_id: "item-2",
        product_name: "Sanki",
        item_path: "/klub/product/item-2",
        mode: "SWAP",
        status: "PROPOSED",
        reservation_id: null,
        proposal_id: "prop-2",
        context_kind: "EVENT",
        context_name: "Piknik wymiany",
        occurs_at: "2026-11-14T11:00:00",
      }),
    ]);

    renderView();

    const bike = await screen.findByRole("link", { name: /^Rowerek biegowy od Ola Odbiór osobisty/ });
    expect(bike).toHaveAttribute("href", "/ola/product/item-1");
    expect(bike).toHaveTextContent("Czeka na potwierdzenie");
    const sled = screen.getByRole("link", { name: /^Sanki/ });
    expect(sled).toHaveAttribute("href", "/klub/product/item-2");
    expect(sled).toHaveTextContent("Piknik wymiany · sob 14 lis, 11:00");
    expect(screen.getByRole("heading", { level: 1, name: "Zarezerwowane" })).toBeInTheDocument();
    const pickups = screen.getByRole("region", { name: "Do odbioru · 1" });
    expect(pickups).toContainElement(bike);
    const offers = screen.getByRole("region", { name: "Propozycje zamiany · 1" });
    expect(offers).toContainElement(sled);
    expect(offers).toHaveTextContent("Właściciel jeszcze nie odpowiedział");
  });

  it("withdraws a pending swap proposal after confirming and shows the success line", async () => {
    const proposed = reservation({
      item_id: "item-2",
      product_name: "Sanki",
      mode: "SWAP",
      status: "PROPOSED",
      reservation_id: null,
      proposal_id: "prop-2",
    });
    vi.mocked(getMyReservations).mockResolvedValueOnce([reservation(), proposed]).mockResolvedValue([reservation()]);
    vi.mocked(withdrawSwapProposal).mockResolvedValue(undefined as never);

    renderView();

    const withdraw = await screen.findByRole("button", { name: "Wycofaj propozycję zamiany za Sanki" });
    expect(screen.getAllByRole("button", { name: /^Wycofaj/ })).toHaveLength(1);
    expect(screen.getByRole("link", { name: /^Sanki/ })).not.toContainElement(withdraw);
    fireEvent.click(withdraw);

    const dialog = screen.getByRole("alertdialog", { name: "Wycofać propozycję zamiany?" });
    expect(dialog).toHaveTextContent("Ola dostanie powiadomienie.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Wycofaj" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Wycofano propozycję zamiany za „Sanki”.");
    expect(withdrawSwapProposal).toHaveBeenCalledWith("prop-2");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Sanki/ })).not.toBeInTheDocument();
  });

  it("keeps the dialog open with the server error when the withdraw fails", async () => {
    vi.mocked(getMyReservations).mockResolvedValue([
      reservation({ mode: "SWAP", status: "PROPOSED", reservation_id: null, proposal_id: "prop-1" }),
    ]);
    vi.mocked(withdrawSwapProposal).mockRejectedValue(
      new ApiError(409, "Conflict", { message: "Propozycja została już rozstrzygnięta." }),
    );

    renderView();

    fireEvent.click(await screen.findByRole("button", { name: "Wycofaj propozycję zamiany za Rowerek biegowy" }));
    const dialog = screen.getByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Wycofaj" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Propozycja została już rozstrzygnięta.");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows a POINTS row with its held points", async () => {
    vi.mocked(getMyReservations).mockResolvedValue([reservation({ mode: "POINTS", held_points: 40 })]);

    renderView();

    const bike = await screen.findByRole("link", { name: /^Rowerek biegowy/ });
    expect(bike).toHaveTextContent("Za punkty");
    expect(bike).toHaveTextContent("40 pkt zablokowane");
  });

  it("shows the empty state without reservations", async () => {
    vi.mocked(getMyReservations).mockResolvedValue([]);

    renderView();

    expect(await screen.findByRole("heading", { name: "Nic nie rezerwujesz" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Szukaj rzeczy" })).toHaveAttribute("href", "/search");
  });

  it("shows the server error", async () => {
    vi.mocked(getMyReservations).mockRejectedValue(
      new ApiError(500, "Internal Server Error", { message: "Serwer nie odpowiada" }),
    );

    renderView();

    expect(await screen.findByRole("alert")).toHaveTextContent("Serwer nie odpowiada");
  });
});
