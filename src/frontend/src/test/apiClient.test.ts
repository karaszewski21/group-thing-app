import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "../api/client";
import { CONSENT_COOKIE } from "../features/consent/consentCookie";
import { saveConsent } from "../features/consent/consentStore";
import { clearRecentlyViewed, recordView } from "../features/home/recentlyViewedStore";
import { setBrowserPublicHost } from "../routing/publicHostStore";
import { DISABLED_PUBLIC_HOST, parsePublicHost } from "../routing/subdomains";

function unauthorized(): Response {
  return new Response(JSON.stringify({ status: 401 }), { status: 401, statusText: "Unauthorized" });
}

function stubLocation(pathname: string, search: string, origin = "") {
  const location = { pathname, search, href: `${origin}${pathname}${search}` };
  vi.stubGlobal("location", location);
  return location;
}

describe("api client 401 handling", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(unauthorized()));
    localStorage.setItem("auth_token", "expired");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    setBrowserPublicHost({ config: DISABLED_PUBLIC_HOST, currentLabel: null });
  });

  it("request_unauthorizedOnSubdomain_redirectsToApexLoginWithAbsoluteReturnTo", async () => {
    setBrowserPublicHost({ config: parsePublicHost("https://gooo.pl"), currentLabel: "acme" });
    const location = stubLocation("/event/e-1", "?tab=rzeczy", "https://acme.gooo.pl");

    await expect(api.get("/public/events/e-1")).rejects.toBeInstanceOf(ApiError);

    expect(location.href).toBe(
      `https://gooo.pl/login?returnTo=${encodeURIComponent("https://acme.gooo.pl/event/e-1?tab=rzeczy")}`,
    );
    expect(localStorage.getItem("auth_token")).toBeNull();
  });

  it("request_unauthorized_redirectsToLoginWithEncodedReturnTo", async () => {
    const location = stubLocation("/org/group/5/term/7", "?tab=rzeczy");

    await expect(api.get("/public/groups/5/access")).rejects.toBeInstanceOf(ApiError);

    expect(location.href).toBe(`/login?returnTo=${encodeURIComponent("/org/group/5/term/7?tab=rzeczy")}`);
    expect(localStorage.getItem("auth_token")).toBeNull();
  });

  it("request_unauthorizedWithToken_clearsRecentlyViewed", async () => {
    saveConsent({ maps: false, functional: true });
    recordView("4f1c2b3a-5d6e-4f70-8a9b-0c1d2e3f4a5b");
    stubLocation("/", "");
    try {
      expect(document.cookie).toContain("recently_viewed=");

      await expect(api.get("/notifications/mine")).rejects.toBeInstanceOf(ApiError);

      expect(document.cookie).not.toContain("recently_viewed=");
    } finally {
      clearRecentlyViewed();
      document.cookie = `${CONSENT_COOKIE}=; Path=/; Max-Age=0`;
    }
  });

  it("request_unauthorizedOnLoginPage_doesNotRedirect", async () => {
    const location = stubLocation("/login", "?returnTo=%2Fpanel");

    await expect(api.post("/auth/login", {})).rejects.toBeInstanceOf(ApiError);

    expect(location.href).toBe("/login?returnTo=%2Fpanel");
  });

  it("request_unauthorizedWithoutToken_doesNotRedirect", async () => {
    localStorage.clear();
    const location = stubLocation("/", "");

    await expect(api.get("/notifications/mine")).rejects.toBeInstanceOf(ApiError);

    expect(location.href).toBe("/");
  });
});

describe("api client empty success replies", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("request_emptyAccepted_resolvesUndefinedWithoutParsing", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 202, statusText: "Accepted" })));

    await expect(api.post("/auth/password-reset", { email: "ania@example.pl" })).resolves.toBeUndefined();
  });

  it("request_acceptedWithJsonBody_parsesIt", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ queued: 1 }), { status: 202 })));

    await expect(api.post("/x", {})).resolves.toEqual({ queued: 1 });
  });

  it("request_emptyOkBody_resolvesUndefined", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 200 })));

    await expect(api.put("/x", {})).resolves.toBeUndefined();
  });

  it("request_jsonBody_parsesIt", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 })));

    await expect(api.get("/x")).resolves.toEqual({ ok: true });
  });
});

describe("api client visit header", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("request_inBrowser_sendsVisitIdHeader", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await api.post("/x", {}, { headers: { "X-Extra": "1" } });

    const headers = (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
    expect(headers["X-Visit-Id"]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(headers["X-Extra"]).toBe("1");
  });

  it("request_visitIdCannotBeBuilt_stillRunsWithoutHeader", async () => {
    vi.stubGlobal("crypto", {
      randomUUID: () => {
        throw new Error("boom");
      },
    });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.resetModules();
    const { api: freshApi } = await import("../api/client");

    await expect(freshApi.get("/x")).resolves.toEqual({ ok: true });

    const headers = (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
    expect(headers).not.toHaveProperty("X-Visit-Id");
  });
});
