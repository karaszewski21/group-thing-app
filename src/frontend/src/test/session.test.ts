import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { clearSession, reconcileSession, setSession } from "../auth/session";
import { setBrowserPublicHost } from "../routing/publicHostStore";
import { DISABLED_PUBLIC_HOST, parsePublicHost } from "../routing/subdomains";

const NOW_SECONDS = 1_800_000_000;

function fakeJwt(sub: string, exp: number): string {
  const payload = btoa(JSON.stringify({ sub, permissions: [], exp }));
  return `eyJhbGciOiJIUzI1NiJ9.${payload}.signature`;
}

function cookieToken(): string | null {
  const entry = document.cookie.split("; ").find((part) => part.startsWith("auth_token="));
  return entry ? decodeURIComponent(entry.slice("auth_token=".length)) : null;
}

function writeRawCookie(value: string): void {
  document.cookie = `auth_token=${encodeURIComponent(value)}; Path=/`;
}

/** Spies on cookie writes; the returned function gives the last one. */
function watchCookieWrites(): () => string | undefined {
  const setter = vi.spyOn(document, "cookie", "set");
  return () => setter.mock.calls.at(-1)?.[0];
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW_SECONDS * 1000);
  localStorage.clear();
});

afterEach(() => {
  setBrowserPublicHost({ config: DISABLED_PUBLIC_HOST, currentLabel: null });
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("auth session", () => {
  it("setSession writes localStorage and the auth_token cookie together", () => {
    const jwt = fakeJwt("anna", NOW_SECONDS + 3600);
    setSession(jwt);

    expect(localStorage.getItem("auth_token")).toBe(jwt);
    expect(cookieToken()).toBe(jwt);
  });

  it("derives the cookie Max-Age from the JWT exp, Lax and Path=/ without Secure on http", () => {
    const lastWrite = watchCookieWrites();
    setSession(fakeJwt("anna", NOW_SECONDS + 3600));

    expect(lastWrite()).toMatch(/; Path=\/; SameSite=Lax; Max-Age=3600$/);
  });

  it("adds Secure on https", () => {
    vi.stubGlobal("location", { protocol: "https:" });
    const lastWrite = watchCookieWrites();
    setSession(fakeJwt("anna", NOW_SECONDS + 60));

    expect(lastWrite()).toMatch(/; SameSite=Lax; Max-Age=60; Secure$/);
  });

  it("clearSession clears localStorage and the cookie", () => {
    setSession(fakeJwt("anna", NOW_SECONDS + 3600));
    clearSession();

    expect(localStorage.getItem("auth_token")).toBeNull();
    expect(cookieToken()).toBeNull();
  });

  const valid = fakeJwt("stored", NOW_SECONDS + 3600);
  const validCookie = fakeJwt("cookie", NOW_SECONDS + 3600);
  const expired = fakeJwt("old", NOW_SECONDS - 10);

  it.each([
    ["valid localStorage wins over the cookie", valid, validCookie, valid],
    ["cookie-only token is copied to localStorage", null, validCookie, validCookie],
    ["expired localStorage falls back to a valid cookie", expired, validCookie, validCookie],
    ["both invalid are cleared", expired, expired, null],
  ])("reconciliation: %s", (_label, stored, cookie, expected) => {
    if (stored) localStorage.setItem("auth_token", stored);
    if (cookie) writeRawCookie(cookie);

    expect(reconcileSession()).toBe(expected);
    expect(localStorage.getItem("auth_token")).toBe(expected);
    expect(cookieToken()).toBe(expected);
  });

  it("a 401 from the API client clears both", async () => {
    vi.stubGlobal("location", { protocol: "http:", pathname: "/login", search: "" });
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({}), { status: 401, statusText: "Unauthorized" }))),
    );
    setSession(fakeJwt("anna", NOW_SECONDS + 3600));

    await expect(api.get("/people/me")).rejects.toMatchObject({ status: 401 });

    expect(localStorage.getItem("auth_token")).toBeNull();
    expect(cookieToken()).toBeNull();
  });
});

describe("auth session after Organization subdomains are switched off", () => {
  it("clearSession also expires a domain cookie left from when they were on", () => {
    vi.stubGlobal("location", { origin: "https://gooo.pl", protocol: "https:" });
    const setter = vi.spyOn(document, "cookie", "set").mockImplementation(() => {});
    clearSession();

    expect(setter.mock.calls.map(([value]) => value)).toEqual([
      "auth_token=; Path=/; SameSite=Lax; Max-Age=0; Secure",
      "auth_token=; Path=/; Domain=gooo.pl; SameSite=Lax; Max-Age=0; Secure",
    ]);
  });

  it("clearSession writes only the host-only expiry on localhost", () => {
    const setter = vi.spyOn(document, "cookie", "set").mockImplementation(() => {});
    clearSession();

    expect(setter.mock.calls.map(([value]) => value)).toEqual(["auth_token=; Path=/; SameSite=Lax; Max-Age=0"]);
  });
});

describe("auth session with Organization subdomains", () => {
  const HOST_ONLY_EXPIRY = "auth_token=; Path=/; SameSite=Lax; Max-Age=0";
  const DOMAIN_EXPIRY = "auth_token=; Path=/; Domain=gooo.pl; SameSite=Lax; Max-Age=0";

  beforeEach(() => {
    setBrowserPublicHost({ config: parsePublicHost("https://gooo.pl"), currentLabel: "acme" });
  });

  // jsdom on localhost drops a `Domain=gooo.pl` cookie, so the tests check
  // the cookie writes rather than the jar.
  it("setSession expires the host-only cookie first, then writes the domain cookie", () => {
    const setter = vi.spyOn(document, "cookie", "set").mockImplementation(() => {});
    const jwt = fakeJwt("anna", NOW_SECONDS + 3600);
    setSession(jwt);

    const writes = setter.mock.calls.map(([value]) => value);
    expect(writes).toEqual([
      HOST_ONLY_EXPIRY,
      `auth_token=${encodeURIComponent(jwt)}; Path=/; Domain=gooo.pl; SameSite=Lax; Max-Age=3600`,
    ]);
    expect(localStorage.getItem("auth_token")).toBe(jwt);
  });

  it("clearSession expires both the host-only and the domain cookie", () => {
    const setter = vi.spyOn(document, "cookie", "set").mockImplementation(() => {});
    localStorage.setItem("auth_token", fakeJwt("anna", NOW_SECONDS + 3600));
    clearSession();

    const writes = setter.mock.calls.map(([value]) => value);
    expect(writes).toEqual(expect.arrayContaining([HOST_ONLY_EXPIRY, DOMAIN_EXPIRY]));
    expect(writes).toHaveLength(2);
    expect(localStorage.getItem("auth_token")).toBeNull();
  });

  it("reconciliation with two auth_token cookies drops the host-only copy and adopts the domain cookie", () => {
    const hostOnly = fakeJwt("host-only", NOW_SECONDS + 3600);
    const domain = fakeJwt("domain", NOW_SECONDS + 3600);
    vi.spyOn(document, "cookie", "get")
      .mockReturnValueOnce(`auth_token=${hostOnly}; auth_token=${domain}`)
      .mockReturnValue(`auth_token=${domain}`);
    const setter = vi.spyOn(document, "cookie", "set").mockImplementation(() => {});
    localStorage.setItem("auth_token", fakeJwt("stored", NOW_SECONDS + 3600));

    expect(reconcileSession()).toBe(domain);

    expect(setter.mock.calls[0][0]).toBe(HOST_ONLY_EXPIRY);
    expect(localStorage.getItem("auth_token")).toBe(domain);
    expect(setter.mock.calls.at(-1)?.[0]).toContain("; Domain=gooo.pl;");
  });

  it("reconciliation without a cookie clears the stored token: the cookie is the source of truth", () => {
    vi.spyOn(document, "cookie", "get").mockReturnValue("");
    vi.spyOn(document, "cookie", "set").mockImplementation(() => {});
    localStorage.setItem("auth_token", fakeJwt("stored", NOW_SECONDS + 3600));

    expect(reconcileSession()).toBeNull();
    expect(localStorage.getItem("auth_token")).toBeNull();
  });
});
