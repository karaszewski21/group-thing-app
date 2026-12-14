import { act, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PageViewTracker } from "../features/analytics/PageViewTracker";
import { setBrowserPublicHost } from "../routing/publicHostStore";
import { DISABLED_PUBLIC_HOST, parsePublicHost } from "../routing/subdomains";
import { getTestRouter, renderWithRoute } from "./renderWithRoute";

const ID = "5f0c2a7e-3b1d-4e6a-9c8f-0000000000a5";

let fetchMock: ReturnType<typeof vi.fn>;

function setReferrer(value: string) {
  Object.defineProperty(document, "referrer", { value, configurable: true });
}

function sentBodies(): Record<string, unknown>[] {
  return fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string));
}

async function go(to: string) {
  await act(async () => {
    getTestRouter().navigate(to);
  });
}

beforeEach(() => {
  fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
  vi.stubGlobal("fetch", fetchMock);
  localStorage.clear();
  sessionStorage.clear();
  setReferrer("");
});

afterEach(() => {
  vi.unstubAllGlobals();
  setBrowserPublicHost({ config: DISABLED_PUBLIC_HOST, currentLabel: null });
  Reflect.deleteProperty(navigator, "webdriver");
});

describe("PageViewTracker", () => {
  it("sends one page view per path change and none on a query change", async () => {
    renderWithRoute(<PageViewTracker />, { url: "/search?q=wozek&utm_source=FB&utm_campaign=grudzien" });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    await go("/search?q=rower");
    await go(`/zielony-krag/product/${ID}`);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/visits");
    expect(init).toMatchObject({ method: "POST", keepalive: true });
    expect((init.headers as Record<string, string>)["X-Visit-Id"]).toMatch(/^[0-9a-f-]{36}$/);
    const [landing, next] = sentBodies();
    expect(landing).toEqual({
      name: "page_view",
      visit_id: (init.headers as Record<string, string>)["X-Visit-Id"],
      route: "/search",
      entity_type: null,
      entity_id: null,
      entity_slug: null,
      landing: true,
      utm_source: "FB",
      utm_campaign: "grudzien",
    });
    expect(next).toMatchObject({ route: "/[slug]/product/[id]", entity_type: "item", entity_id: ID, landing: false });
    expect(next).not.toHaveProperty("utm_source");
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(document.cookie).toBe("");
  });

  it("marks a foreign referrer as a landing and keeps only its origin", async () => {
    setReferrer("https://m.facebook.com/story.php?id=1");
    renderWithRoute(<PageViewTracker />, { url: "/zielony-krag" });

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(sentBodies()[0]).toMatchObject({ landing: true, referrer: "https://m.facebook.com", entity_slug: "zielony-krag" });
  });

  it.each([
    ["the page's own host", "http://localhost/login"],
    ["a subdomain of the public host", "https://acme.gooo.pl/items"],
  ])("treats a referrer from %s as a continuation without referrer or UTM", async (_label, referrer) => {
    setBrowserPublicHost({ config: parsePublicHost("https://gooo.pl"), currentLabel: null });
    setReferrer(referrer);
    renderWithRoute(<PageViewTracker />, { url: "/?utm_source=fb" });

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [body] = sentBodies();
    expect(body).toMatchObject({ route: "/", landing: false });
    expect(body).not.toHaveProperty("referrer");
    expect(body).not.toHaveProperty("utm_source");
  });

  it("skips admin pages and automated browsers", async () => {
    renderWithRoute(<PageViewTracker />, { url: "/admin/categories" });
    await go("/plugins/scenes");
    Object.defineProperty(navigator, "webdriver", { value: true, configurable: true });
    await go("/search");

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("swallows a network error", async () => {
    fetchMock.mockImplementation(() => Promise.reject(new TypeError("offline")));
    renderWithRoute(<PageViewTracker />, { url: "/search" });

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await go("/login");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
