import { describe, expect, it } from "vitest";
import { planRow } from "../features/account/planUsage";

describe("planUsage", () => {
  it.each([
    { usage: 1, limit: 3, expected: { label: "Grupy", text: "1 z 3", atLimit: false, disabled: false, percent: 33 } },
    { usage: 3, limit: 3, expected: { label: "Grupy", text: "3 z 3", atLimit: true, disabled: false, percent: 100 } },
    { usage: 5, limit: 3, expected: { label: "Grupy", text: "5 z 3", atLimit: true, disabled: false, percent: 100 } },
    { usage: 0, limit: 0, expected: { label: "Grupy", text: "wyłączone", atLimit: false, disabled: true, percent: 0 } },
    { usage: 2, limit: 0, expected: { label: "Grupy", text: "wyłączone", atLimit: false, disabled: true, percent: 0 } },
  ])("planRow($usage, $limit)", ({ usage, limit, expected }) => {
    expect(planRow("Grupy", usage, limit)).toEqual(expected);
  });
});
