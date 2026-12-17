import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CookiePolicyView } from "../features/legal/CookiePolicyView";
import { renderWithRoute } from "./renderWithRoute";

describe("CookiePolicyView", () => {
  it("has 9 numbered anchor sections, the first holding the live settings and their button", () => {
    renderWithRoute(<CookiePolicyView />, { url: "/cookies" });

    expect(screen.getByRole("heading", { level: 1, name: "Polityka cookies" })).toBeInTheDocument();
    const headings = screen.getAllByRole("heading", { level: 2 });
    expect(headings).toHaveLength(9);
    headings.forEach((heading, index) => {
      expect(heading.textContent).toMatch(new RegExp(`^${index + 1}\\. `));
      const section = document.getElementById(`cookies-${index + 1}`);
      expect(section?.tagName).toBe("SECTION");
      expect(section).toHaveClass("scroll-mt-20");
      expect(section).toHaveAccessibleName(heading.textContent ?? "");
    });
    expect(headings[3]).toHaveTextContent("4. Funkcjonalne pliki cookie");

    const settings = within(document.getElementById("cookies-1")!);
    expect(settings.getByText(/Mapy i treści zewnętrzne \(Google\):/)).toBeInTheDocument();
    expect(settings.getByRole("button", { name: "Ustawienia plików cookie" })).toHaveAttribute(
      "aria-haspopup",
      "dialog",
    );
  });

  it("lists the real cookies in code cells of scrollable tables", () => {
    renderWithRoute(<CookiePolicyView />, { url: "/cookies" });

    const names = Array.from(document.querySelectorAll("td code"), (code) => code.textContent);
    expect(names).toEqual(
      expect.arrayContaining(["auth_token", "aj_google_nonce", "g_state", "gooo_consent", "recently_viewed", "search-scroll"]),
    );
    const tables = screen.getAllByRole("table");
    expect(tables).toHaveLength(3);
    for (const table of tables) expect(table.parentElement).toHaveClass("overflow-x-auto");
    expect(within(document.getElementById("cookies-4")!).getByText("recently_viewed")).toBeInTheDocument();
  });

  it("keeps the placeholders and links Google's policy in a new tab", () => {
    renderWithRoute(<CookiePolicyView />, { url: "/cookies" });

    const text = document.body.textContent ?? "";
    expect(text).toContain("[E-MAIL]");
    expect(text).toContain("[DATA OSTATNIEJ ZMIANY]");
    const google = screen.getByRole("link", { name: /policies\.google\.com\/privacy/ });
    expect(google).toHaveAttribute("href", "https://policies.google.com/privacy");
    expect(google).toHaveAttribute("target", "_blank");
    expect(google).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByRole("link", { name: "Polityka prywatności" })).toHaveAttribute("href", "/privacy");
  });
});
