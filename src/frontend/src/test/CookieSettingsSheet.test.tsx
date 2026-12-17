import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CookieSettingsCard } from "../features/consent/CookieSettingsCard";
import { CookieSettingsSheet } from "../features/consent/CookieSettingsSheet";
import { renderWithRoute } from "./renderWithRoute";

const INTRO = "Wybierz, na co się zgadzasz. Zmienisz to w każdej chwili w Konto → Informacje.";

function clearConsentCookie(): void {
  document.cookie = "gooo_consent=; Path=/; Max-Age=0";
}

function seedConsent(flags: string): void {
  document.cookie = `gooo_consent=1.${flags}.${new Date().toISOString().slice(0, 10)}; Path=/`;
}

function consentCookie(): string | undefined {
  return document.cookie
    .split("; ")
    .find((part) => part.startsWith("gooo_consent="))
    ?.slice("gooo_consent=".length);
}

function renderSheet() {
  const onClose = vi.fn();
  renderWithRoute(<CookieSettingsSheet onClose={onClose} />, { url: "/" });
  return onClose;
}

beforeEach(clearConsentCookie);
afterEach(clearConsentCookie);

describe("CookieSettingsSheet", () => {
  it("puts the intro in a wrapping paragraph and lists three categories, the first locked on", () => {
    renderSheet();

    const intro = screen.getByText(INTRO);
    expect(intro.tagName).toBe("P");
    expect(intro).not.toHaveClass("truncate");
    const switches = screen.getAllByRole("switch");
    expect(switches).toHaveLength(3);
    expect(switches[0]).toHaveAccessibleName("Niezbędne Zawsze włączone");
    expect(switches[0]).toHaveAttribute("aria-checked", "true");
    expect(switches[0]).toHaveAttribute("aria-disabled", "true");
    expect(switches[1]).toHaveAccessibleName("Mapy i treści zewnętrzne (Google)");
    expect(switches[1]).toHaveAttribute("aria-checked", "false");
    expect(switches[2]).toHaveAccessibleName("Funkcjonalne");
    expect(switches[2]).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("link", { name: "Polityka cookies" })).toHaveAttribute("href", "/cookies");
  });

  it("Zapisz wybór saves both switches as set and closes", () => {
    const onClose = renderSheet();

    fireEvent.click(screen.getByRole("switch", { name: "Niezbędne Zawsze włączone" }));
    fireEvent.click(screen.getByRole("switch", { name: "Mapy i treści zewnętrzne (Google)" }));
    fireEvent.click(screen.getByRole("button", { name: "Zapisz wybór" }));

    expect(consentCookie()).toMatch(/^1\.1\.0\./);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("starts from the saved choice, and Akceptuj wszystkie turns both on", () => {
    seedConsent("0.1");
    const onClose = renderSheet();

    expect(screen.getByRole("switch", { name: "Funkcjonalne" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("button", { name: "Akceptuj wszystkie" }));

    expect(consentCookie()).toMatch(/^1\.1\.1\./);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Esc closes without a decision", () => {
    const onClose = renderSheet();

    fireEvent.click(screen.getByRole("switch", { name: "Funkcjonalne" }));
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Ustawienia plików cookie" }), { key: "Escape" });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(consentCookie()).toBeUndefined();
  });
});

describe("CookieSettingsCard", () => {
  it("shows both categories following the consent and opens the settings sheet", () => {
    seedConsent("1.0");
    renderWithRoute(<CookieSettingsCard />, { url: "/cookies" });

    expect(screen.getByText(/Mapy i treści zewnętrzne \(Google\):/)).toHaveTextContent(
      "Mapy i treści zewnętrzne (Google): włączone.",
    );
    expect(screen.getByText(/Ostatnio oglądane rzeczy:/)).toHaveTextContent("Ostatnio oglądane rzeczy: wyłączone.");
    expect(screen.queryByText("Nie wybrano jeszcze ustawień.")).not.toBeInTheDocument();

    const button = screen.getByRole("button", { name: "Ustawienia plików cookie" });
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    fireEvent.click(button);
    expect(screen.getByRole("dialog", { name: "Ustawienia plików cookie" })).toBeInTheDocument();
  });
});
