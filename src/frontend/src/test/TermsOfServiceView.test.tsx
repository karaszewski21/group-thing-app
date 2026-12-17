import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TermsOfServiceView } from "../features/legal/TermsOfServiceView";
import { renderWithRoute } from "./renderWithRoute";

describe("TermsOfServiceView", () => {
  it("has 14 numbered sections, each reached from the table of contents", () => {
    renderWithRoute(<TermsOfServiceView />, { url: "/regulamin" });

    expect(screen.getByRole("heading", { level: 1, name: "Regulamin" })).toBeInTheDocument();
    expect(screen.getByText("Zasady korzystania z gooo. Obowiązuje od [DATA WEJŚCIA W ŻYCIE].")).toBeInTheDocument();
    const headings = screen.getAllByRole("heading", { level: 2 });
    expect(headings).toHaveLength(14);
    headings.forEach((heading, index) => expect(heading.textContent).toMatch(new RegExp(`^${index + 1}\\. `)));

    const toc = within(screen.getByRole("navigation", { name: "Spis treści" })).getAllByRole("link");
    expect(toc.map((link) => link.getAttribute("href"))).toEqual(
      Array.from({ length: 14 }, (_, index) => `#regulamin-${index + 1}`),
    );
    toc.forEach((link, index) => {
      const section = document.getElementById(`regulamin-${index + 1}`);
      expect(section?.tagName).toBe("SECTION");
      expect(section).toHaveClass("scroll-mt-20");
      expect(section).toHaveAccessibleName(headings[index].textContent ?? "");
      expect(headings[index].textContent).toContain(link.textContent ?? "");
    });
  });

  it("keeps the owner's placeholders, drops lending and links the privacy and cookie policies", () => {
    renderWithRoute(<TermsOfServiceView />, { url: "/regulamin" });

    const text = document.body.textContent ?? "";
    for (const placeholder of [
      "[NAZWA ADMINISTRATORA]",
      "[ADRES]",
      "[NIP]",
      "[E-MAIL]",
      "[TERMIN USUNIĘCIA KONTA]",
      "[DATA WEJŚCIA W ŻYCIE]",
    ]) {
      expect(text, placeholder).toContain(placeholder);
    }
    expect(text).not.toMatch(/pożycz/i);
    expect(text).toContain("Punkty nie są pieniędzmi");
    expect(screen.getByRole("link", { name: "Polityka prywatności" })).toHaveAttribute("href", "/privacy");
    expect(screen.getByRole("link", { name: "Polityka cookies" })).toHaveAttribute("href", "/cookies");
  });
});
