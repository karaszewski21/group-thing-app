import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parsePublicHost } from "../routing/subdomains";

const NOW = new Date("2026-12-16T10:00:00Z");
const YEAR_SECONDS = 365 * 24 * 60 * 60;

function clearCookies(): void {
  for (const part of document.cookie.split("; ")) {
    const name = part.split("=")[0];
    if (name) document.cookie = `${name}=; Path=/; Max-Age=0`;
  }
}

/** A fresh store per test; the host is set on the fresh module graph the store reads. */
async function loadStore({ subdomains = false } = {}) {
  vi.resetModules();
  if (subdomains) {
    const { setBrowserPublicHost } = await import("../routing/publicHostStore");
    setBrowserPublicHost({ config: parsePublicHost("https://gooo.pl"), currentLabel: null });
  }
  return import("../features/consent/consentStore");
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  clearCookies();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  clearCookies();
});

describe("consent store", () => {
  it("writes nothing on import and reads undecided without a cookie", async () => {
    const setter = vi.spyOn(document, "cookie", "set");
    const store = await loadStore();

    expect(setter).not.toHaveBeenCalled();
    expect(store.readConsent()).toBe("undecided");
    expect(store.hasFunctionalConsent()).toBe(false);
  });

  it("saves the choice, notifies subscribers and stops after unsubscribe", async () => {
    const store = await loadStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribeConsent(listener);

    store.saveConsent({ maps: false, functional: true });
    expect(store.readConsent()).toBe("01");
    expect(store.hasFunctionalConsent()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    store.saveConsent({ maps: true, functional: true });
    expect(store.readConsent()).toBe("11");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("writes Path, a one-year Max-Age, SameSite and the shared Domain after expiring both older copies", async () => {
    const setter = vi.spyOn(document, "cookie", "set").mockImplementation(() => {});
    const store = await loadStore({ subdomains: true });

    store.saveConsent({ maps: true, functional: true });

    expect(setter.mock.calls.map(([value]) => value)).toEqual([
      "gooo_consent=; Path=/; SameSite=Lax; Max-Age=0",
      "gooo_consent=; Path=/; Domain=gooo.pl; SameSite=Lax; Max-Age=0",
      `gooo_consent=1.1.1.2026-12-16; Path=/; Domain=gooo.pl; SameSite=Lax; Max-Age=${YEAR_SECONDS}`,
    ]);
  });

  it("replaces a domain copy left from when subdomains were on, so the new choice is the only one read", async () => {
    const dom = (globalThis as unknown as { jsdom: { reconfigure(options: { url: string }): void } }).jsdom;
    const originalUrl = window.location.href;
    dom.reconfigure({ url: "http://gooo.pl/" });
    try {
      document.cookie = "gooo_consent=1.1.1.2026-12-01; Path=/; Domain=gooo.pl";
      document.cookie = "gooo_consent=1.1.1.2026-12-01; Path=/";
      const store = await loadStore();
      expect(store.readConsent()).toBe("11");
      const setter = vi.spyOn(document, "cookie", "set");

      store.saveConsent({ maps: false, functional: false });

      // Browsers such as Chrome keep a host-only and a Domain copy side by side,
      // so the Domain copy is expired explicitly before the new host-only write.
      expect(setter.mock.calls.map(([value]) => value)).toEqual([
        "gooo_consent=; Path=/; SameSite=Lax; Max-Age=0",
        "gooo_consent=; Path=/; Domain=gooo.pl; SameSite=Lax; Max-Age=0",
        `gooo_consent=1.0.0.2026-12-16; Path=/; SameSite=Lax; Max-Age=${YEAR_SECONDS}`,
        "recently_viewed=; Path=/; SameSite=Lax; Max-Age=0",
        "recently_viewed=; Path=/; Domain=gooo.pl; SameSite=Lax; Max-Age=0",
      ]);
      setter.mockRestore();
      expect(document.cookie.split("; ").filter((part) => part.startsWith("gooo_consent="))).toEqual([
        "gooo_consent=1.0.0.2026-12-16",
      ]);
      expect(store.readConsent()).toBe("00");
    } finally {
      document.cookie = "gooo_consent=; Path=/; Max-Age=0";
      document.cookie = "gooo_consent=; Path=/; Domain=gooo.pl; Max-Age=0";
      dom.reconfigure({ url: originalUrl });
    }
  });

  it("reads a malformed (undecodable) cookie as undecided", async () => {
    document.cookie = "gooo_consent=%E0%A4%A; Path=/";
    const store = await loadStore();

    expect(store.readConsent()).toBe("undecided");
    expect(store.hasFunctionalConsent()).toBe(false);
  });

  it("expires recently_viewed (both copies) before notifying when functional is off, and keeps it when on", async () => {
    const setter = vi.spyOn(document, "cookie", "set").mockImplementation(() => {});
    const store = await loadStore({ subdomains: true });
    let writesAtNotify: string[] = [];
    store.subscribeConsent(() => {
      writesAtNotify = setter.mock.calls.map(([value]) => value);
    });

    store.saveConsent({ maps: true, functional: false });
    expect(writesAtNotify).toEqual(
      expect.arrayContaining([
        "recently_viewed=; Path=/; SameSite=Lax; Max-Age=0",
        "recently_viewed=; Path=/; Domain=gooo.pl; SameSite=Lax; Max-Age=0",
      ]),
    );

    setter.mockClear();
    store.saveConsent({ maps: true, functional: true });
    expect(setter.mock.calls.some(([value]) => value.startsWith("recently_viewed="))).toBe(false);
  });

  it("re-reads when the tab becomes visible, and not while it is hidden", async () => {
    const store = await loadStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribeConsent(listener);
    const visibility = vi.spyOn(document, "visibilityState", "get");

    visibility.mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(listener).not.toHaveBeenCalled();

    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    document.dispatchEvent(new Event("visibilitychange"));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("tells the other tabs of the origin through a BroadcastChannel and notifies on their message", async () => {
    const store = await loadStore();
    const otherTab = new BroadcastChannel("gooo_consent");
    const received = new Promise<unknown>((resolve) => {
      otherTab.onmessage = (event) => resolve(event.data);
    });
    const listener = vi.fn();
    const unsubscribe = store.subscribeConsent(listener);

    store.saveConsent({ maps: true, functional: false });
    expect(await received).toBe("changed");
    expect(listener).toHaveBeenCalledTimes(1);

    otherTab.postMessage("changed");
    await vi.waitFor(() => expect(listener).toHaveBeenCalledTimes(2));
    unsubscribe();
    otherTab.close();
  });
});
