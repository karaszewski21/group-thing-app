import { describe, expect, it } from "vitest";
import { restoreBody, restoreTemplateName } from "../features/scenes/sceneCopy";

describe("sceneCopy restoreBody", () => {
  it.each([
    [
      "group",
      "Boisko",
      "Usuniemy własny układ miejsc, własne tło i własny awatar sceny. Grupa i terminy bez własnej sceny wrócą do szablonu „Boisko”.",
    ],
    [
      "group",
      null,
      "Usuniemy własny układ miejsc, własne tło i własny awatar sceny. Grupa wróci do sceny bez szablonu.",
    ],
    [
      "term",
      "Boisko",
      "Usuniemy własny układ miejsc, własne tło i własny awatar sceny tego terminu. Termin zostanie przy szablonie „Boisko”.",
    ],
    [
      "term",
      null,
      "Usuniemy własny układ miejsc, własne tło i własny awatar sceny tego terminu. Termin wróci do sceny grupy.",
    ],
  ] as const)("names what a %s restore with template %s goes back to", (target, templateName, body) => {
    expect(restoreBody(target, templateName)).toBe(body);
  });
});

describe("sceneCopy restoreTemplateName", () => {
  it.each([
    ["group", "s-1", "Boisko", "Boisko"],
    ["group", null, "Boisko", "Boisko"],
    ["group", null, null, null],
    ["term", "s-1", "Boisko", "Boisko"],
    ["term", null, "Boisko", null],
    ["term", null, null, null],
  ] as const)("a %s restore with own template %s and template %s keeps %s", (target, ownId, name, expected) => {
    expect(restoreTemplateName(target, ownId, name)).toBe(expected);
  });
});
