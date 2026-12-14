import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PrivacyView } from "../features/privacy/PrivacyView";
import { renderWithRoute } from "./renderWithRoute";

describe("PrivacyView", () => {
  it("has the eight sections and the owner's placeholders", () => {
    renderWithRoute(<PrivacyView />, { url: "/privacy" });

    expect(screen.getByRole("heading", { level: 1, name: "Polityka prywatności" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(8);
    const text = document.body.textContent ?? "";
    for (const placeholder of [
      "[NAZWA ADMINISTRATORA]",
      "[ADRES]",
      "[E-MAIL]",
      "[OKRES]",
      "[DOSTAWCA HOSTINGU]",
      "[DATA OSTATNIEJ ZMIANY]",
    ]) {
      expect(text, placeholder).toContain(placeholder);
    }
  });

  it("states the phrase threshold per visit and the objection honestly, naming /api/visits", () => {
    renderWithRoute(<PrivacyView />, { url: "/privacy" });

    const text = document.body.textContent ?? "";
    expect(text).toContain("Fraza pojawia się w statystykach dopiero, gdy wystąpi w co najmniej 3 różnych wizytach.");
    expect(text).toContain(
      "Sprzeciw zgłoś mailem — usuniemy wszystkie pojedyncze zapisy z wizyt, w których korzystano z Twojego konta, łącznie z wyszukiwaniami.",
    );
    expect(text).toContain("/api/visits");
    expect(text).toContain("60 dni");
    expect(text).not.toMatch(/bez powiązania z kontem/);
    expect(text).not.toMatch(/co najmniej 3 osoby/);
  });
});
