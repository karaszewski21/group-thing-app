import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { authPath } from "../auth/authPaths";
import { resolveProxy } from "../proxy";
import { ARCHIVE_PATH, BLOCKED_PATH, INBOX_PATH, threadPath } from "../routing/messagesPaths";
import {
  COOKIES_PATH,
  eventEditPath,
  eventPath,
  familyMemberEditPath,
  groupDetailsPath,
  groupEditPath,
  groupStatsPath,
  HELP_PATH,
  ownerPagePath,
  placeEditPath,
  PRIVACY_PATH,
  termAttendeesPath,
  termEditPath,
  TERMS_OF_SERVICE_PATH,
  viewPath,
  wantEditPath,
  wantPath,
  type View,
} from "../routing/paths";
import { APP_DIR, appPages, pageFor } from "./appRoutes";

const PANEL = [
  "/home",
  "/meetings",
  "/groups",
  "/groups/new",
  "/items",
  "/items/:id/edit",
  "/items/reserved",
  "/profile",
  "/places",
  "/places/new",
  "/family",
  "/family/new",
  "/family/edit",
  "/family/members/new",
  "/account",
  "/settings",
  "/points",
  "/plan",
  "/wanted",
  "/wanted/:id",
  "/wanted/:id/edit",
  "/add",
  "/add/product",
  "/add/term",
  "/add/event",
  "/add/wanted",
  "/groups/:groupId/edit",
  "/places/:locationId/edit",
  "/family/members/:familyMembershipId/edit",
  "/events/:eventId/edit",
  "/terms/:termId/edit",
  "/terms/:termId/attendees",
  "/groups/:groupId",
  "/groups/:groupId/stats",
  "/messages",
  "/messages/:conversationId",
  "/messages/archive",
  "/messages/blocked",
  "/organization",
  "/organization/stats",
  "/scenes",
  "/scenes/new",
  "/scenes/:id",
];

const ADMIN = [
  "/admin",
  "/admin/analytics",
  "/admin/products",
  "/admin/products/new",
  "/admin/products/:id",
  "/admin/products/:id/edit",
  "/admin/categories",
  "/admin/categories/new",
  "/admin/categories/:id/edit",
  "/admin/groups",
  "/admin/terms",
  "/admin/photos",
  "/admin/points",
  "/admin/plans",
  "/admin/settings",
  "/admin/user-scenes",
  "/admin/users",
  "/admin/chat-reports",
  "/admin/chat-bans",
  "/admin/plugins",
  "/admin/plugins/new",
  "/admin/plugins/:pluginId/detail",
  "/admin/plugins/:pluginId/edit",
  "/admin/plugins/:pluginId/*",
];

const INVENTORY = [
  "/",
  "/login",
  "/reset-password",
  "/verify-email",
  "/unsubscribe",
  "/about/points",
  "/privacy",
  "/pomoc",
  "/regulamin",
  "/cookies",
  "/search",
  ...PANEL,
  "/:slug",
  "/:slug/items",
  "/:slug/appearance",
  "/:slug/meetings",
  "/:slug/groups",
  "/:slug/group/:groupId/terms",
  "/:slug/product",
  "/:slug/product/:id",
  "/:slug/event/:eventId",
  "/:slug/group/:groupId/term/:termId",
  "/oauth2/authorize",
  ...ADMIN,
];

const PARTY_ID = "0b6c4a8e-1f2d-4c3b-9a7e-5d6f8a9b0c1d";

describe("App Router route manifest", () => {
  it("has exactly the inventoried page patterns", () => {
    const patterns = appPages().map((page) => page.pattern);
    expect(patterns).toHaveLength(INVENTORY.length);
    expect([...patterns].sort()).toEqual([...INVENTORY].sort());
  });

  it("renders every panel section through the panel layout", () => {
    const panelPatterns = appPages()
      .filter((page) => page.dir.startsWith("(public)/(panel)/"))
      .map((page) => page.pattern);
    expect(panelPatterns.sort()).toEqual([...PANEL].sort());
  });

  it("serves every path helper's URL from a page", () => {
    const views = (
      [
        "home",
        "meetings",
        "groups",
        "groups/new",
        "items",
        "profile",
        "places",
        "places/new",
        "family",
        "family/new",
        "family/edit",
        "family/members/new",
        "account",
        "settings",
        "points",
        "plan",
        "search",
        "wanted",
        "add",
        "add/product",
        "add/term",
        "add/event",
        "add/wanted",
        "messages",
        "organization",
        "scenes",
      ] satisfies View[]
    ).map(viewPath);
    const urls = [
      ...views,
      groupEditPath("g-1"),
      placeEditPath("l-1"),
      familyMemberEditPath("fm-1"),
      eventEditPath("ev-1"),
      termEditPath("t-1"),
      groupDetailsPath("g-1"),
      groupStatsPath("g-1"),
      termAttendeesPath("t-1"),
      wantPath("w-1"),
      wantEditPath("w-1"),
      ownerPagePath({ slug: "zielony-krag", party_id: PARTY_ID }),
      ownerPagePath({ slug: null, party_id: PARTY_ID }),
      eventPath("zielony-krag", "ev-1"),
      "/zielony-krag/appearance",
      INBOX_PATH,
      threadPath("c-1"),
      ARCHIVE_PATH,
      BLOCKED_PATH,
      authPath("login").split("?")[0],
      PRIVACY_PATH,
      HELP_PATH,
      TERMS_OF_SERVICE_PATH,
      COOKIES_PATH,
    ];
    for (const url of urls) expect(pageFor(url), url).not.toBeNull();
  });

  it("serves the wants pages and no longer /add/hunting, not even as a redirect", () => {
    expect(pageFor("/wanted")?.dir).toBe("(public)/(panel)/wanted");
    expect(pageFor(wantPath("w-1"))?.dir).toBe("(public)/(panel)/wanted/[id]");
    expect(pageFor(wantEditPath("w-1"))?.dir).toBe("(public)/(panel)/wanted/[id]/edit");
    expect(pageFor("/add/wanted")?.dir).toBe("(public)/(panel)/add/wanted");
    expect(appPages().map((page) => page.pattern)).not.toContain("/add/hunting");
    expect(existsSync(resolve(APP_DIR, "(public)/(panel)/add/hunting"))).toBe(false);
  });

  it("serves the group stats as a panel page behind the login gate", () => {
    expect(pageFor(groupStatsPath("g-1"))?.dir).toBe("(public)/(panel)/groups/[groupId]/stats");
    expect(
      resolveProxy({ method: "GET", pathname: groupStatsPath("g-1"), search: "", hasSession: false }, "http://backend")
        .kind,
    ).not.toBe("next");
  });

  it("opens only /account and /add of the panel to guests, each with its own PanelGate branch", () => {
    const open = PANEL.filter((pattern) => !pattern.includes(":")).filter(
      (pathname) =>
        resolveProxy({ method: "GET", pathname, search: "", hasSession: false }, "http://backend").kind === "next",
    );
    expect(open).toEqual(["/account", "/add"]);
    const gate = readFileSync(resolve(APP_DIR, "../features/panel/PanelGate.tsx"), "utf8");
    expect(gate).toContain('pathname === viewPath("add")');
    expect(gate).toContain('pathname === viewPath("account")');
  });

  it.each(["/verify-email", "/reset-password", "/unsubscribe"])(
    "serves %s as a public page outside the panel, open to guests and sessions alike",
    (pathname) => {
      const page = pageFor(pathname);
      expect(page?.dir).toBe(`(public)${pathname}`);
      for (const hasSession of [false, true]) {
        expect(resolveProxy({ method: "GET", pathname, search: "?token=t", hasSession }, "http://backend").kind).toBe(
          "next",
        );
      }
      // A server page: the route keeps its metadata (no-referrer for the mailed token).
      const source = readFileSync(resolve(APP_DIR, page?.dir ?? "", "page.tsx"), "utf8");
      expect(source).not.toMatch(/^["']use client["']/);
      expect(source).toContain('referrer: "no-referrer"');
    },
  );

  it("keeps /settings a panel page behind the login gate", () => {
    expect(pageFor("/settings")?.dir).toBe("(public)/(panel)/settings");
    expect(
      resolveProxy({ method: "GET", pathname: "/settings", search: "", hasSession: false }, "http://backend").kind,
    ).not.toBe("next");
  });

  it("never puts a server redirect() page under a layout that withholds its children", () => {
    // Such a layout renders nothing (or something else) on the server, so the
    // redirect would only run in the browser and the response would be a 200.
    const withholding = /\b(ClientOnly|AuthGuard|PanelGate)\b/;
    const redirectPages = appPages().filter((page) =>
      readFileSync(resolve(APP_DIR, page.dir, "page.tsx"), "utf8").includes("redirect("),
    );
    expect(redirectPages.map((page) => page.pattern).sort()).toEqual(
      ["/:slug/appearance", "/:slug/product"].sort(),
    );
    for (const page of redirectPages) {
      const source = readFileSync(resolve(APP_DIR, page.dir, "page.tsx"), "utf8");
      expect(source, page.dir).not.toMatch(/^["']use client["']/);
      const segments = page.dir.split("/");
      for (let depth = 0; depth <= segments.length; depth++) {
        const layout = resolve(APP_DIR, ...segments.slice(0, depth), "layout.tsx");
        if (!existsSync(layout)) continue;
        expect(readFileSync(layout, "utf8"), `${layout} above ${page.dir}`).not.toMatch(withholding);
      }
    }
  });
});
