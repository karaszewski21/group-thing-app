import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getOpenSheetCount } from "../components/shared/openSheets";
import { CookieConsentBox } from "../features/consent/CookieConsentBox";
import { renderWithRoute } from "./renderWithRoute";

function clearConsentCookie(): void {
  document.cookie = "gooo_consent=; Path=/; Max-Age=0";
}

function consentCookie(): string | undefined {
  return document.cookie
    .split("; ")
    .find((part) => part.startsWith("gooo_consent="))
    ?.slice("gooo_consent=".length);
}

function renderBox() {
  return renderWithRoute(<CookieConsentBox />, { url: "/" });
}

beforeEach(clearConsentCookie);
afterEach(clearConsentCookie);

describe("CookieConsentBox", () => {
  it("shows for an undecided visitor without a provider, naming the maps and the recently viewed items", () => {
    renderBox();

    const box = screen.getByRole("region", { name: "Dbamy o Twoją prywatność" });
    expect(box).toHaveTextContent("mapy Google");
    expect(box).toHaveTextContent("ostatnio oglądane rzeczy");
    expect(box).not.toHaveTextContent("tylko niezbędnych");
    expect(within(box).getByRole("link", { name: "Polityce cookies" })).toHaveAttribute("href", "/cookies");
    expect(box).not.toHaveClass("-translate-x-1/2");
  });

  it("is absent once a consent cookie exists", () => {
    document.cookie = `gooo_consent=1.0.0.${new Date().toISOString().slice(0, 10)}; Path=/`;
    renderBox();

    expect(screen.queryByRole("region", { name: "Dbamy o Twoją prywatność" })).not.toBeInTheDocument();
  });

  it.each([
    ["Akceptuję", /^1\.1\.1\./],
    ["Odrzuć", /^1\.0\.0\./],
  ])("%s saves the choice and hides the box", (label, value) => {
    renderBox();

    fireEvent.click(screen.getByRole("button", { name: label }));

    expect(consentCookie()).toMatch(value);
    expect(screen.queryByRole("region", { name: "Dbamy o Twoją prywatność" })).not.toBeInTheDocument();
  });

  it("counts as an open sheet and opens the settings sheet outside its region", () => {
    const before = getOpenSheetCount();
    const { unmount } = renderBox();
    expect(getOpenSheetCount()).toBe(before + 1);

    const settings = screen.getByRole("button", { name: "Ustawienia" });
    expect(settings).toHaveAttribute("aria-haspopup", "dialog");
    fireEvent.click(settings);

    const dialog = screen.getByRole("dialog", { name: "Ustawienia plików cookie" });
    expect(screen.getByRole("region", { name: "Dbamy o Twoją prywatność" })).not.toContainElement(dialog);

    unmount();
    expect(getOpenSheetCount()).toBe(before);
  });

  it("a choice saved in the settings sheet closes the sheet and the box together", () => {
    renderBox();
    fireEvent.click(screen.getByRole("button", { name: "Ustawienia" }));

    fireEvent.click(screen.getByRole("button", { name: "Akceptuj wszystkie" }));

    expect(consentCookie()).toMatch(/^1\.1\.1\./);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Dbamy o Twoją prywatność" })).not.toBeInTheDocument();
  });
});
