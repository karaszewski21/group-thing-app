import { describe, expect, it } from "vitest";
import { config, resolveProxy, type ProxyRequest } from "../proxy";
import { parsePublicHost, publicUrl, resolveHref } from "../routing/subdomains";

const BACKEND = "http://backend.test:8080";

function request(overrides: Partial<ProxyRequest>): ProxyRequest {
  return { method: "GET", pathname: "/", search: "", hasSession: false, ...overrides };
}

describe("proxy", () => {
  it("redirects a direct /home visit to / keeping the search", () => {
    expect(resolveProxy(request({ pathname: "/home", search: "?tab=1", hasSession: true }), BACKEND)).toEqual({
      kind: "redirect",
      location: "/?tab=1",
    });
  });

  it("moves the old /points page to /about/points for guests and cookie holders, keeping the search", () => {
    for (const hasSession of [false, true]) {
      expect(resolveProxy(request({ pathname: "/points", search: "?a=1", hasSession }), BACKEND)).toEqual({
        kind: "redirect",
        location: "/about/points?a=1",
        status: 301,
      });
    }
  });

  it("rewrites / to /home for a cookie holder and lets anonymous / through", () => {
    expect(resolveProxy(request({ search: "?x=1", hasSession: true }), BACKEND)).toEqual({
      kind: "rewrite",
      destination: "/home?x=1",
    });
    expect(resolveProxy(request({}), BACKEND)).toEqual({ kind: "next" });
  });

  it("rewrites POST /oauth2/authorize to the backend, while the GET page is only gated", () => {
    const post = request({ method: "POST", pathname: "/oauth2/authorize", search: "?client_id=c" });
    expect(resolveProxy(post, BACKEND)).toEqual({
      kind: "rewrite",
      destination: `${BACKEND}/oauth2/authorize?client_id=c`,
    });
    expect(
      resolveProxy(request({ pathname: "/oauth2/authorize", search: "?client_id=c", hasSession: true }), BACKEND),
    ).toEqual({ kind: "next" });
  });

  it("redirects a gated prefix without a cookie to /login with the authPath returnTo", () => {
    expect(resolveProxy(request({ pathname: "/meetings", search: "?a=b" }), BACKEND)).toEqual({
      kind: "redirect",
      location: "/login?returnTo=%2Fmeetings%3Fa%3Db",
    });
    expect(resolveProxy(request({ pathname: "/meetings", hasSession: true }), BACKEND)).toEqual({ kind: "next" });
  });

  it("redirects the removed /:slug/terms agenda to the meetings, or with group_id to that group's page", () => {
    expect(resolveProxy(request({ pathname: "/rodzinny-grajdolek/terms" }), BACKEND)).toEqual({
      kind: "redirect",
      location: "/rodzinny-grajdolek/meetings",
    });
    expect(
      resolveProxy(request({ pathname: "/rodzinny-grajdolek/terms/", search: "?group_id=g-1&page=2" }), BACKEND),
    ).toEqual({ kind: "redirect", location: "/rodzinny-grajdolek/group/g-1/terms" });
    expect(resolveProxy(request({ pathname: "/rodzinny-grajdolek/group/g-1/terms" }), BACKEND)).toEqual({
      kind: "next",
    });
    expect(resolveProxy(request({ pathname: "/terms/t-1/edit", hasSession: true }), BACKEND)).toEqual({
      kind: "next",
    });
  });

  it("leaves /add public and gates /add/product", () => {
    expect(resolveProxy(request({ pathname: "/add" }), BACKEND)).toEqual({ kind: "next" });
    expect(resolveProxy(request({ pathname: "/add/product" }), BACKEND)).toEqual({
      kind: "redirect",
      location: "/login?returnTo=%2Fadd%2Fproduct",
    });
  });

  it("leaves /account public and gates its sub-paths", () => {
    expect(resolveProxy(request({ pathname: "/account" }), BACKEND)).toEqual({ kind: "next" });
    expect(resolveProxy(request({ pathname: "/account/x" }), BACKEND)).toEqual({
      kind: "redirect",
      location: "/login?returnTo=%2Faccount%2Fx",
    });
  });

  it("leaves /search public for guests", () => {
    expect(resolveProxy(request({ pathname: "/search", search: "?q=klocki" }), BACKEND)).toEqual({ kind: "next" });
  });

  it.each(["/groupsx", "/login", "/product/123", "/some-org", "/some-org/event/1"])(
    "does not gate %s",
    (pathname) => {
      expect(resolveProxy(request({ pathname }), BACKEND)).toEqual({ kind: "next" });
    },
  );

  it.each(["/muzyczne-skrzaty/appearance", "/0b6f3c1e-9a7d-4c2e-8f1a-2d3e4f5a6b7c/appearance"])(
    "gates the page editor %s without a cookie and keeps its tab in returnTo",
    (pathname) => {
      expect(resolveProxy(request({ pathname, search: "?tab=name" }), BACKEND)).toEqual({
        kind: "redirect",
        location: `/login?returnTo=${encodeURIComponent(`${pathname}?tab=name`)}`,
      });
      expect(resolveProxy(request({ pathname, hasSession: true }), BACKEND)).toEqual({ kind: "next" });
    },
  );

  it.each(["/muzyczne-skrzaty/appearances", "/muzyczne-skrzaty/appearance/x", "/muzyczne-skrzaty/items"])(
    "does not gate the owner page path %s",
    (pathname) => {
      expect(resolveProxy(request({ pathname }), BACKEND)).toEqual({ kind: "next" });
    },
  );

  it("gates /settings without a cookie", () => {
    expect(resolveProxy(request({ pathname: "/settings" }), BACKEND)).toEqual({
      kind: "redirect",
      location: "/login?returnTo=%2Fsettings",
    });
    expect(resolveProxy(request({ pathname: "/settings", hasSession: true }), BACKEND)).toEqual({ kind: "next" });
  });

  it.each(["/verify-email", "/reset-password", "/unsubscribe"])("leaves the e-mail link page %s public", (pathname) => {
    expect(resolveProxy(request({ pathname, search: "?token=abc" }), BACKEND)).toEqual({ kind: "next" });
  });

  it.each(["/scenes", "/scenes/new", "/scenes/6a1f2e3d-4c5b-4a69-8877-665544332211"])(
    "gates the scene library page %s without a cookie",
    (pathname) => {
      expect(resolveProxy(request({ pathname }), BACKEND)).toEqual({
        kind: "redirect",
        location: `/login?returnTo=${encodeURIComponent(pathname)}`,
      });
      expect(resolveProxy(request({ pathname, hasSession: true }), BACKEND)).toEqual({ kind: "next" });
    },
  );

  it("gates nested paths of a prefix on a segment boundary", () => {
    expect(resolveProxy(request({ pathname: "/groups/42/members" }), BACKEND)).toEqual({
      kind: "redirect",
      location: "/login?returnTo=%2Fgroups%2F42%2Fmembers",
    });
  });

  it("matcher skips the backend, Next internals and static files", () => {
    const matcher = new RegExp(`^${config.matcher}$`);
    for (const skipped of [
      "/api/items",
      "/_next/static/chunk.js",
      "/assets/plugin-sdk.js",
      "/.well-known/openid-configuration",
      "/favicon.ico",
      "/icons.svg",
      "/icons/logo.svg",
    ]) {
      expect(matcher.test(skipped), skipped).toBe(false);
    }
    for (const matched of ["/", "/home", "/meetings", "/oauth2/authorize", "/apiary"]) {
      expect(matcher.test(matched), matched).toBe(true);
    }
  });
});

const GOOO = parsePublicHost("https://gooo.pl");
const LVH = parsePublicHost("http://lvh.me:5174");
const EVENT_ID = "0b6f3c1e-9a7d-4c2e-8f1a-2d3e4f5a6b7c";
const LONG_SLUG = "a".repeat(70);

function on(host: string, path: string, overrides: Partial<ProxyRequest> = {}): ProxyRequest {
  const [pathname, query] = path.split("?");
  return request({ host, pathname, search: query === undefined ? "" : `?${query}`, ...overrides });
}

const rewrite = (destination: string) => ({ kind: "rewrite", destination });
const moved = (location: string) => ({ kind: "redirect", location, status: 301 });

describe("proxy on Organization subdomains", () => {
  it.each([
    ["acme.gooo.pl", "/", rewrite("/acme")],
    ["acme.gooo.pl", "/groups?x=1", rewrite("/acme/groups?x=1")],
    ["acme.gooo.pl", "/items", rewrite("/acme/items")],
    ["acme.gooo.pl", "/meetings", rewrite("/acme/meetings")],
    ["acme.gooo.pl", `/event/${EVENT_ID}`, rewrite(`/acme/event/${EVENT_ID}`)],
    ["acme.gooo.pl", "/group/g-1/term/t-1", rewrite("/acme/group/g-1/term/t-1")],
    ["acme.gooo.pl", "/group/g-1/terms", rewrite("/acme/group/g-1/terms")],
    ["acme.gooo.pl", "/product/p-1", rewrite("/acme/product/p-1")],
    ["acme.gooo.pl", "/acme/items?x", moved("https://acme.gooo.pl/items?x")],
    ["acme.gooo.pl", "/acme", moved("https://acme.gooo.pl/")],
    ["acme.gooo.pl", "/terms?group_id=g", moved("https://acme.gooo.pl/group/g/terms")],
    ["acme.gooo.pl", "/terms/", moved("https://acme.gooo.pl/meetings")],
    ["acme.gooo.pl", "/search?q=a", moved("https://gooo.pl/search?q=a")],
    ["acme.gooo.pl", "/events", moved("https://gooo.pl/events")],
    ["acme.gooo.pl", "/oauth2/authorize", moved("https://gooo.pl/oauth2/authorize")],
    ["acme.gooo.pl", "/home", moved("https://gooo.pl/home")],
    ["acme.gooo.pl", "/terms/t-1/edit", moved("https://gooo.pl/terms/t-1/edit")],
    ["ACME.gooo.pl:443", "/", rewrite("/acme")],
  ])("%s %s", (host, path, expected) => {
    expect(resolveProxy(on(host, path), BACKEND, GOOO)).toEqual(expected);
  });

  it("rewrites the subdomain / for a cookie holder too, never to /home", () => {
    expect(resolveProxy(on("acme.gooo.pl", "/", { hasSession: true }), BACKEND, GOOO)).toEqual(rewrite("/acme"));
  });

  it("serves /appearance with a session and sends a guest to the apex login with an absolute returnTo", () => {
    expect(resolveProxy(on("acme.gooo.pl", "/appearance", { hasSession: true }), BACKEND, GOOO)).toEqual(
      rewrite("/acme/appearance"),
    );
    expect(resolveProxy(on("acme.gooo.pl", "/appearance?tab=name"), BACKEND, GOOO)).toEqual({
      kind: "redirect",
      location: `https://gooo.pl/login?returnTo=${encodeURIComponent("https://acme.gooo.pl/appearance?tab=name")}`,
      status: 302,
    });
  });

  it.each([
    ["www.gooo.pl", "/x?y=1", moved("https://gooo.pl/x?y=1")],
    ["mail.gooo.pl", "/x", moved("https://gooo.pl/")],
    ["a.b.gooo.pl", "/x", moved("https://gooo.pl/")],
    [`${EVENT_ID}.gooo.pl`, "/x", moved("https://gooo.pl/")],
  ])("sends the label host %s%s to the apex", (host, path, expected) => {
    expect(resolveProxy(on(host, path), BACKEND, GOOO)).toEqual(expected);
  });

  it.each([
    ["GET", "/acme/groups?x=1", moved("https://acme.gooo.pl/groups?x=1")],
    ["HEAD", "/acme", moved("https://acme.gooo.pl/")],
    ["GET", "/acme/appearance", moved("https://acme.gooo.pl/appearance")],
    ["GET", "/acme/terms?group_id=g", moved("https://acme.gooo.pl/terms?group_id=g")],
    ["POST", "/acme/groups", { kind: "next" }],
    ["GET", "/mail/groups", { kind: "next" }],
    ["GET", `/${LONG_SLUG}`, { kind: "next" }],
    ["GET", `/${EVENT_ID}/items`, { kind: "next" }],
  ])("apex %s %s", (method, path, expected) => {
    expect(resolveProxy(on("gooo.pl", path, { method }), BACKEND, GOOO)).toEqual(expected);
  });

  it("builds the apex's own redirects from the configured origin", () => {
    expect(resolveProxy(on("gooo.pl", "/home?tab=1", { hasSession: true }), BACKEND, GOOO)).toEqual({
      kind: "redirect",
      location: "https://gooo.pl/?tab=1",
    });
    expect(resolveProxy(on("gooo.pl:443", "/meetings?a=b"), BACKEND, GOOO)).toEqual({
      kind: "redirect",
      location: "https://gooo.pl/login?returnTo=%2Fmeetings%3Fa%3Db",
    });
    expect(resolveProxy(on("gooo.pl", "/", { hasSession: true }), BACKEND, GOOO)).toEqual(rewrite("/home"));
  });

  it("keeps the configured port on the dev base", () => {
    expect(resolveProxy(on("acme.lvh.me:5174", "/"), BACKEND, LVH)).toEqual(rewrite("/acme"));
    expect(resolveProxy(on("lvh.me:5174", "/acme"), BACKEND, LVH)).toEqual(moved("http://acme.lvh.me:5174/"));
  });

  it.each(["", "http://localhost:5174", "http://127.0.0.1"])(
    "keeps today's decisions with the base %j",
    (base) => {
      const off = parsePublicHost(base);
      for (const [host, path, overrides] of [
        ["acme.localhost:5174", "/", {}],
        ["127.0.0.1", "/acme/groups?x=1", {}],
        ["localhost:5174", "/home?tab=1", { hasSession: true }],
        ["localhost:5174", "/meetings", {}],
        ["acme.gooo.pl", "/search", {}],
      ] as const) {
        const req = on(host, path, overrides);
        expect(resolveProxy(req, BACKEND, off)).toEqual(resolveProxy(req, BACKEND));
      }
    },
  );

  it.each(["/", "/groups?x=1", `/event/${EVENT_ID}`, "/group/g-1/term/t-1", "/product/p-1?from=search"])(
    "the facade links back to the browser path %s that the subdomain rewrite served",
    (path) => {
      const decision = resolveProxy(on("acme.gooo.pl", path), BACKEND, GOOO);
      if (decision.kind !== "rewrite") throw new Error(`expected a rewrite, got ${decision.kind}`);
      expect(resolveHref(decision.destination, { config: GOOO, currentLabel: "acme" })).toEqual({ href: path, crossHost: false });
    },
  );

  it.each(["/acme", "/acme/groups?x=1", `/acme/event/${EVENT_ID}`, "/zielony-krag/product/p-1?from=search"])(
    "sends an apex %s to the same URL the share and e-mail links use",
    (path) => {
      const decision = resolveProxy(on("gooo.pl", path), BACKEND, GOOO);
      expect(decision).toEqual(moved(publicUrl(path, GOOO)));
    },
  );

  it("keeps today's decisions for an unrelated host while the feature is on", () => {
    const req = on("other.example", "/meetings");
    expect(resolveProxy(req, BACKEND, GOOO)).toEqual(resolveProxy(req, BACKEND));
  });
});
