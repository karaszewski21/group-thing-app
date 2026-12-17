import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HelpView } from "../features/legal/HelpView";
import { renderWithRoute } from "./renderWithRoute";

const TOPICS = [
  ["Konto", "konto"],
  ["Rzeczy", "rzeczy"],
  ["Rezerwacje i wymiany", "rezerwacje"],
  ["Punkty", "punkty"],
  ["Grupy i spotkania", "grupy"],
  ["Wydarzenia", "wydarzenia"],
  ["Organizacje", "organizacje"],
  ["Bezpieczeństwo", "bezpieczenstwo"],
  ["Prywatność", "prywatnosc"],
] as const;

describe("HelpView", () => {
  it("has the heading and one labelled card per topic, each reached by its chip", () => {
    renderWithRoute(<HelpView />, { url: "/pomoc" });

    expect(screen.getByRole("heading", { level: 1, name: "Pomoc" })).toBeInTheDocument();
    expect(screen.queryByText(/Najczęstsze pytania o gooo/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual(
      TOPICS.map(([name]) => name),
    );

    const chips = within(screen.getByRole("navigation", { name: "Tematy" })).getAllByRole("link");
    expect(chips.map((chip) => [chip.textContent, chip.getAttribute("href")])).toEqual(
      TOPICS.map(([name, id]) => [name, `#${id}`]),
    );
    for (const [name, id] of TOPICS) {
      const section = document.getElementById(id);
      expect(section?.tagName, id).toBe("SECTION");
      expect(section, id).toHaveClass("scroll-mt-20");
      expect(section, id).toHaveAccessibleName(name);
    }
  });

  it("asks 34 questions in native details, only the first one open", () => {
    renderWithRoute(<HelpView />, { url: "/pomoc" });

    const questions = document.querySelectorAll("details");
    expect(questions).toHaveLength(34);
    expect(questions[0]).toHaveAttribute("open");
    expect(Array.from(questions).slice(1).filter((question) => question.hasAttribute("open"))).toEqual([]);
    expect(questions[0].querySelector("summary")?.textContent).toBe("Jak założyć konto?");
  });

  it("uses the app's mode labels and links the other documents", () => {
    renderWithRoute(<HelpView />, { url: "/pomoc" });

    const text = document.body.textContent ?? "";
    expect(text).toContain("Czym różni się „Oddam”, „Zamienię” i „Za punkty”?");
    expect(text).not.toContain("Wymienię");
    const hrefs = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(hrefs).toEqual(expect.arrayContaining(["/regulamin", "/privacy", "/cookies", "/about/points"]));
  });
});
