// @vitest-environment node
import { getRedirectUrl, getRewrittenUrl, unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { config, proxy } from "../proxy";

const ORIGIN = "http://app.test";

function request(
  path: string,
  { method = "GET", cookie, origin = ORIGIN }: { method?: string; cookie?: string; origin?: string } = {},
): NextRequest {
  const headers: Record<string, string> = { host: new URL(origin).host };
  if (cookie !== undefined) headers.cookie = cookie;
  return new NextRequest(`${origin}${path}`, { method, headers });
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("proxy under Next", () => {
  it.each([
    ["/api/items", false],
    ["/api/items/i-1/photos", false],
    ["/_next/static/chunks/main.js", false],
    ["/_next/image", false],
    ["/assets/plugin-sdk.js", false],
    ["/.well-known/openid-configuration", false],
    ["/favicon.ico", false],
    ["/icons.svg", false],
    ["/icons/logo.svg", false],
    ["/", true],
    ["/home", true],
    ["/meetings?tab=past", true],
    ["/oauth2/authorize", true],
    ["/zielony-krag/event/ev-1", true],
  ])("Next's matcher runs the proxy on %s: %s", (url, expected) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(expected);
  });

  it("reads the cookie, rewrites and redirects on the request origin and posts the consent form to the backend", () => {
    vi.stubEnv("BACKEND_INTERNAL_URL", "http://backend.test:8080");

    expect(getRewrittenUrl(proxy(request("/?x=1", { cookie: "auth_token=abc" })))).toBe(`${ORIGIN}/home?x=1`);
    expect(getRewrittenUrl(proxy(request("/", { cookie: "auth_token=" })))).toBeNull();
    expect(getRedirectUrl(proxy(request("/messages", { cookie: "other=1" })))).toBe(
      `${ORIGIN}/login?returnTo=%2Fmessages`,
    );
    expect(getRewrittenUrl(proxy(request("/oauth2/authorize?client_id=c", { method: "POST" })))).toBe(
      "http://backend.test:8080/oauth2/authorize?client_id=c",
    );
  });

  it("routes by the Host header with the runtime APP_PUBLIC_BASE_URL and answers host moves with 301", () => {
    vi.stubEnv("APP_PUBLIC_BASE_URL", "https://gooo.pl");

    const subdomain = proxy(request("/groups?x=1", { origin: "http://acme.gooo.pl" }));
    expect(getRewrittenUrl(subdomain)).toBe("http://acme.gooo.pl/acme/groups?x=1");

    const apex = proxy(request("/acme/groups?x=1", { origin: "http://gooo.pl" }));
    expect(apex.status).toBe(301);
    expect(getRedirectUrl(apex)).toBe("https://acme.gooo.pl/groups?x=1");

    const login = proxy(request("/messages", { origin: "http://gooo.pl" }));
    expect(login.status).toBe(307);
    expect(getRedirectUrl(login)).toBe("https://gooo.pl/login?returnTo=%2Fmessages");
  });
});
