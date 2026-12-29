import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as pointsApi from "../api/points";
import { AboutPointsView } from "../features/points/AboutPointsView";
import { TermCard } from "../features/terms/components/TermCard";
import { withQueryClient } from "./queryClient";
import { renderWithRoute } from "./renderWithRoute";

const auth = { token: null as string | null };
vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ token: auth.token, username: null, permissions: [] }) }));
vi.mock("../api/points", () => ({ getMyPoints: vi.fn(), getMyPointsHistory: vi.fn() }));

function renderAbout() {
  return renderWithRoute(withQueryClient(<AboutPointsView />), { url: "/about/points" });
}

describe("AboutPointsView", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    auth.token = null;
    vi.mocked(pointsApi.getMyPoints).mockResolvedValue({ balance: 120, held: 30, reputation: 64 });
    vi.mocked(pointsApi.getMyPointsHistory).mockResolvedValue({ items: [], total: 0, page: 1, size: 20 });
  });

  it("explains points and reputation as two counters, spending and the rules", () => {
    renderAbout();

    expect(screen.getByRole("heading", { level: 1, name: "Punkty i reputacja" })).toBeInTheDocument();
    for (const name of [
      "Punkty",
      "Reputacja",
      "Jak wydać punkty",
      "Kiedy przychodzą punkty?",
      "Zacznij zbierać",
    ]) {
      expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
    }
    expect(screen.getByRole("region", { name: "Co daje co?" })).toBeInTheDocument();
  });

  it("shows that only giving for free raises reputation", () => {
    renderAbout();

    const gift = screen.getByRole("row", { name: /Oddajesz coś za darmo/ });
    expect(within(gift).getByText("+ tyle samo")).toBeInTheDocument();
    const swap = screen.getByRole("row", { name: /Wymieniasz się/ });
    expect(within(swap).getByText("bez zmian")).toBeInTheDocument();
    const spend = screen.getByRole("row", { name: /Odbierasz rzecz za punkty/ });
    expect(within(spend).getByText("− cena")).toBeInTheDocument();
  });

  it("offers a guest login back to this page and sign-up, and fetches no points", () => {
    renderAbout();

    expect(screen.getByRole("link", { name: "Zaloguj się" })).toHaveAttribute(
      "href",
      "/login?returnTo=%2Fabout%2Fpoints",
    );
    expect(screen.getByRole("link", { name: "Załóż konto" })).toHaveAttribute("href", "/login?mode=register");
    expect(screen.queryByRole("heading", { name: "Twoje punkty" })).not.toBeInTheDocument();
    expect(pointsApi.getMyPoints).not.toHaveBeenCalled();
    expect(pointsApi.getMyPointsHistory).not.toHaveBeenCalled();
  });

  it("puts the own points first for a logged-in visitor, without the sign-up links", async () => {
    auth.token = "tok";
    renderAbout();

    const own = screen.getByRole("region", { name: "Twoje punkty" });
    expect(own.compareDocumentPosition(screen.getByRole("heading", { level: 2, name: "Punkty" }))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(await within(own).findByText("120")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Załóż konto" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dodaj rzecz" })).toHaveAttribute("href", "/add");
    expect(screen.getByRole("link", { name: "Znajdź spotkanie" })).toHaveAttribute("href", "/search?mode=events");
  });
});

describe("TermCard points badge", () => {
  it("shows the attendance points with a link to /about/points", () => {
    renderWithRoute(<TermCard date="2026-11-25T18:00:00" capacity={null} attendancePoints={20} />, { url: "/" });

    expect(screen.getByText("+20 pkt za obecność")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Co to są punkty?" })).toHaveAttribute("href", "/about/points");
  });

  it("shows no badge for a term without points", () => {
    renderWithRoute(<TermCard date="2026-11-25T18:00:00" capacity={null} attendancePoints={0} />, { url: "/" });

    expect(screen.queryByText(/pkt za obecność/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Co to są punkty?" })).not.toBeInTheDocument();
  });
});
