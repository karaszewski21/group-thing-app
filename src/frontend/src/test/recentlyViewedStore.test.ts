import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { saveConsent } from "../features/consent/consentStore";
import {
  clearRecentlyViewed,
  recordView,
  useRecentlyViewedIds,
} from "../features/home/recentlyViewedStore";
import { setBrowserPublicHost } from "../routing/publicHostStore";
import { DISABLED_PUBLIC_HOST, parsePublicHost } from "../routing/subdomains";

const SUBDOMAINS_ON = { config: parsePublicHost("https://gooo.pl"), currentLabel: null };
const SUBDOMAINS_OFF = { config: DISABLED_PUBLIC_HOST, currentLabel: null };

function uuid(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

/** A cookie jar keyed by (domain, name), so host-only and domain copies of
 * `recently_viewed` can coexist as in a browser (jsdom rejects a foreign
 * `Domain`). Every write is kept for attribute assertions. */
function installCookieJar() {
  const jar = new Map<string, string>();
  const writes: string[] = [];
  Object.defineProperty(document, "cookie", {
    configurable: true,
    get: () =>
      [...jar.entries()].map(([key, value]) => `${key.slice(key.indexOf("|") + 1)}=${value}`).join("; "),
    set: (cookie: string) => {
      writes.push(cookie);
      const [pair, ...attributes] = cookie.split("; ");
      const name = pair.slice(0, pair.indexOf("="));
      const value = pair.slice(pair.indexOf("=") + 1);
      const domain = attributes.find((part) => part.startsWith("Domain="))?.slice("Domain=".length) ?? "";
      const key = `${domain}|${name}`;
      if (attributes.includes("Max-Age=0")) jar.delete(key);
      else jar.set(key, value);
    },
  });
  return { jar, writes };
}

function grantFunctionalConsent(): void {
  saveConsent({ maps: false, functional: true });
}

function viewedEntries(jar: Map<string, string>): [string, string][] {
  return [...jar.entries()].filter(([key]) => key.endsWith("|recently_viewed"));
}

beforeEach(() => {
  clearRecentlyViewed();
  grantFunctionalConsent();
});

afterEach(() => {
  Reflect.deleteProperty(document, "cookie");
  setBrowserPublicHost(SUBDOMAINS_OFF);
});

describe("recentlyViewedStore", () => {
  it("keeps the newest first, moves a repeated view to the front and caps the list at 20", () => {
    const { result } = renderHook(() => useRecentlyViewedIds());
    act(() => {
      for (let n = 1; n <= 22; n += 1) recordView(uuid(n));
      recordView(uuid(10));
    });

    expect(result.current).toHaveLength(20);
    expect(result.current.slice(0, 3)).toEqual([uuid(10), uuid(22), uuid(21)]);
    expect(new Set(result.current).size).toBe(20);
    expect(result.current).not.toContain(uuid(2));
  });

  it("drops garbage and invalid ids on read", () => {
    document.cookie = `recently_viewed=${uuid(1)}.nope.${uuid(1)}.1234.${uuid(2)}; Path=/`;
    const { result, unmount } = renderHook(() => useRecentlyViewedIds());
    expect(result.current).toEqual([uuid(1), uuid(2)]);
    unmount();

    document.cookie = "recently_viewed=%3Cscript%3E.x.y; Path=/";
    expect(renderHook(() => useRecentlyViewedIds()).result.current).toEqual([]);
  });

  it("writes the 90-day cookie for the whole domain when subdomains are on", () => {
    const { writes } = installCookieJar();
    grantFunctionalConsent();
    recordView(uuid(1));
    expect(writes.at(-1)).toBe(`recently_viewed=${uuid(1)}; Path=/; SameSite=Lax; Max-Age=7776000`);

    setBrowserPublicHost(SUBDOMAINS_ON);
    recordView(uuid(2));
    expect(writes.at(-2)).toBe("recently_viewed=; Path=/; SameSite=Lax; Max-Age=0");
    expect(writes.at(-1)).toBe(
      `recently_viewed=${uuid(2)}.${uuid(1)}; Path=/; Domain=gooo.pl; SameSite=Lax; Max-Age=7776000`,
    );
  });

  it("clears the host-only and the domain cookie", () => {
    const { jar, writes } = installCookieJar();
    setBrowserPublicHost(SUBDOMAINS_ON);
    grantFunctionalConsent();
    jar.set("|recently_viewed", uuid(1));
    jar.set("gooo.pl|recently_viewed", uuid(2));
    const { result } = renderHook(() => useRecentlyViewedIds());

    act(() => clearRecentlyViewed());

    expect(writes.slice(-2)).toEqual([
      "recently_viewed=; Path=/; SameSite=Lax; Max-Age=0",
      "recently_viewed=; Path=/; Domain=gooo.pl; SameSite=Lax; Max-Age=0",
    ]);
    expect(viewedEntries(jar)).toEqual([]);
    expect(result.current).toEqual([]);
  });

  it("returns the same array while the cookie is unchanged", () => {
    recordView(uuid(1));
    const { result, rerender } = renderHook(() => useRecentlyViewedIds());
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);

    act(() => recordView(uuid(2)));
    expect(result.current).not.toBe(first);
    expect(result.current).toEqual([uuid(2), uuid(1)]);
  });

  it("re-reads the cookie on window focus", () => {
    const { result } = renderHook(() => useRecentlyViewedIds());
    expect(result.current).toEqual([]);

    document.cookie = `recently_viewed=${uuid(7)}; Path=/`;
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });

    expect(result.current).toEqual([uuid(7)]);
  });

  it("re-reads the cookie when the tab becomes visible", () => {
    const { result } = renderHook(() => useRecentlyViewedIds());

    document.cookie = `recently_viewed=${uuid(8)}.${uuid(9)}; Path=/`;
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(result.current).toEqual([uuid(8), uuid(9)]);
  });

  it("ignores an id that is not a UUID", () => {
    recordView(uuid(1));
    const { result } = renderHook(() => useRecentlyViewedIds());

    act(() => recordView("../admin"));

    expect(result.current).toEqual([uuid(1)]);
  });

  it("expires a host-only copy beside the shared cookie and leaves one entry after a write", () => {
    const { jar } = installCookieJar();
    setBrowserPublicHost(SUBDOMAINS_ON);
    grantFunctionalConsent();
    jar.set("|recently_viewed", uuid(1));
    jar.set("gooo.pl|recently_viewed", uuid(2));

    const { result } = renderHook(() => useRecentlyViewedIds());
    expect(result.current).toEqual([uuid(2)]);
    expect(jar.has("|recently_viewed")).toBe(false);

    jar.set("|recently_viewed", uuid(1));
    act(() => recordView(uuid(3)));

    expect(viewedEntries(jar)).toEqual([["gooo.pl|recently_viewed", `${uuid(3)}.${uuid(2)}`]]);
    expect(result.current).toEqual([uuid(3), uuid(2)]);
  });

  it("records nothing and shows nothing without functional consent", () => {
    saveConsent({ maps: true, functional: false });
    const { result } = renderHook(() => useRecentlyViewedIds());

    act(() => recordView(uuid(1)));
    expect(document.cookie).not.toContain("recently_viewed=");
    expect(result.current).toEqual([]);

    document.cookie = `recently_viewed=${uuid(2)}; Path=/`;
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(result.current).toEqual([]);
  });

  it("empties the list at once when functional consent is withdrawn", () => {
    recordView(uuid(1));
    const { result } = renderHook(() => useRecentlyViewedIds());
    expect(result.current).toEqual([uuid(1)]);

    act(() => saveConsent({ maps: false, functional: false }));

    expect(result.current).toEqual([]);
    expect(document.cookie).not.toContain("recently_viewed=");
  });

  it("clears the list without consent", () => {
    recordView(uuid(1));
    saveConsent({ maps: false, functional: false });
    document.cookie = `recently_viewed=${uuid(1)}; Path=/`;

    clearRecentlyViewed();

    expect(document.cookie).not.toContain("recently_viewed=");
  });
});
