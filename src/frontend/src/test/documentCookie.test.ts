import { afterEach, describe, expect, it, vi } from "vitest";
import { expireDocumentCookie, sharedCookieDomain, writeDocumentCookie } from "../lib/documentCookie";
import { setBrowserPublicHost } from "../routing/publicHostStore";
import { DISABLED_PUBLIC_HOST, parsePublicHost } from "../routing/subdomains";

afterEach(() => {
  setBrowserPublicHost({ config: DISABLED_PUBLIC_HOST, currentLabel: null });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function captureWrites(): () => string[] {
  const setter = vi.spyOn(document, "cookie", "set").mockImplementation(() => {});
  return () => setter.mock.calls.map(([value]) => value);
}

describe("document cookie helpers", () => {
  it("writes Path, Domain, SameSite, Max-Age and Secure on https", () => {
    vi.stubGlobal("location", { protocol: "https:" });
    const writes = captureWrites();
    writeDocumentCookie("x", "a b", 60, "gooo.pl");

    expect(writes()).toEqual(["x=a%20b; Path=/; Domain=gooo.pl; SameSite=Lax; Max-Age=60; Secure"]);
  });

  it("shares the cookie domain only with subdomains on, and expires both copies", () => {
    expect(sharedCookieDomain()).toBeNull();
    setBrowserPublicHost({ config: parsePublicHost("https://gooo.pl"), currentLabel: null });
    expect(sharedCookieDomain()).toBe("gooo.pl");

    const writes = captureWrites();
    expireDocumentCookie("recently_viewed");

    expect(writes()).toEqual([
      "recently_viewed=; Path=/; SameSite=Lax; Max-Age=0",
      "recently_viewed=; Path=/; Domain=gooo.pl; SameSite=Lax; Max-Age=0",
    ]);
  });
});
