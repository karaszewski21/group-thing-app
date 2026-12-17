import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as conversationsApi from "../api/conversations";
import * as plansApi from "../api/plans";
import * as pointsApi from "../api/points";
import { GuestAccountView } from "../features/account/GuestAccountView";
import { renderWithRoute } from "./renderWithRoute";

vi.mock("../api/points", () => ({ getMyPoints: vi.fn() }));
vi.mock("../api/plans", () => ({ getMyPlan: vi.fn() }));
vi.mock("../api/conversations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/conversations")>()),
  getChatBlocks: vi.fn(),
}));

function setConsentCookie(value: string): void {
  document.cookie = `gooo_consent=${value}.${new Date().toISOString().slice(0, 10)}; Path=/`;
}

function clearConsentCookie(): void {
  document.cookie = "gooo_consent=; Path=/; Max-Age=0";
}

function settingsRow(): HTMLElement {
  return screen.getByRole("button", { name: /^Ustawienia plików cookie/ });
}

describe("GuestAccountView", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    clearConsentCookie();
  });
  afterEach(clearConsentCookie);

  it("welcomes the guest with login and register links and calls no API", () => {
    renderWithRoute(<GuestAccountView />, { url: "/account" });

    expect(screen.getByRole("heading", { level: 1, name: "Konto" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Witaj w Gooo!" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Zaloguj się" })).toHaveAttribute("href", "/login");
    expect(screen.getByRole("link", { name: "Załóż konto" })).toHaveAttribute("href", "/login?mode=register");
    expect(pointsApi.getMyPoints).not.toHaveBeenCalled();
    expect(plansApi.getMyPlan).not.toHaveBeenCalled();
    expect(conversationsApi.getChatBlocks).not.toHaveBeenCalled();
  });

  it("lists the Informacje rows in order, named without their emoji", () => {
    renderWithRoute(<GuestAccountView />, { url: "/account" });

    const section = screen.getByRole("region", { name: "Informacje" });
    const links = within(section).getAllByRole("link");
    expect(links.map((link) => [link.textContent?.replace(/^\S+ /u, ""), link.getAttribute("href")])).toEqual([
      ["Pomoc", "/pomoc"],
      ["Regulamin", "/regulamin"],
      ["Polityka prywatności", "/privacy"],
      ["Polityka cookies", "/cookies"],
    ]);
    for (const name of ["Pomoc", "Regulamin", "Polityka prywatności", "Polityka cookies"]) {
      expect(within(section).getByRole("link", { name })).toBeInTheDocument();
    }
    const settings = within(section).getByRole("button", { name: /^Ustawienia plików cookie/ });
    expect(settings).toHaveAttribute("aria-haspopup", "dialog");
    expect(settings).toHaveTextContent("Nie wybrano");
    expect(settings.closest("li")?.previousElementSibling).toBe(links[3].closest("li"));
  });

  it.each([
    ["00", "Tylko niezbędne"],
    ["10", "Tylko mapy"],
    ["01", "Tylko ostatnio oglądane"],
    ["11", "Wszystkie włączone"],
  ])("shows the consent %s as „%s” on the settings row", (bits, meta) => {
    setConsentCookie(`1.${bits[0]}.${bits[1]}`);
    renderWithRoute(<GuestAccountView />, { url: "/account" });

    expect(settingsRow()).toHaveTextContent(meta);
  });

  it("opens the cookie settings sheet from the settings row", () => {
    renderWithRoute(<GuestAccountView />, { url: "/account" });

    fireEvent.click(settingsRow());

    expect(screen.getByRole("dialog", { name: "Ustawienia plików cookie" })).toBeInTheDocument();
  });
});
