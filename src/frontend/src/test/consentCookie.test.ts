import { describe, expect, it } from "vitest";
import { formatConsent, parseConsent } from "../features/consent/consentCookie";

const NOW = new Date("2026-12-16T23:30:00Z");

describe("consent cookie", () => {
  it.each([
    ["1.0.0.2026-12-16", "00"],
    ["1.1.0.2026-12-16", "10"],
    ["1.0.1.2026-12-16", "01"],
    ["1.1.1.2026-12-16", "11"],
  ])("parses %s as %s", (value, expected) => {
    expect(parseConsent(value, NOW)).toBe(expected);
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["three-part (old shape)", "1.1.2026-12-16"],
    ["five parts", "1.1.1.2026-12-16.x"],
    ["old version", "0.1.1.2026-12-16"],
    ["non-binary flag", "1.2.1.2026-12-16"],
    ["malformed date", "1.1.1.2026-13-40"],
    ["garbage", "abc"],
  ])("treats a %s value as undecided", (_label, value) => {
    expect(parseConsent(value, NOW)).toBe("undecided");
  });

  it("accepts a date of tomorrow (UTC) but not the day after, and never checks age", () => {
    expect(parseConsent("1.1.1.2026-12-17", NOW)).toBe("11");
    expect(parseConsent("1.1.1.2026-12-18", NOW)).toBe("undecided");
    expect(parseConsent("1.0.1.2020-01-01", NOW)).toBe("01");
  });

  it("formats the version, both flags and the UTC date", () => {
    expect(formatConsent({ maps: true, functional: false }, NOW)).toBe("1.1.0.2026-12-16");
    expect(formatConsent({ maps: false, functional: true }, new Date("2026-12-31T23:59:59+01:00"))).toBe(
      "1.0.1.2026-12-31",
    );
  });
});
