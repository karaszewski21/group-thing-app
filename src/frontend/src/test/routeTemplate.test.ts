import { describe, expect, it } from "vitest";
import { classifyRoute, type ClassifiedRoute } from "../features/analytics/routeTemplate";
import { appPages } from "./appRoutes";

const ID = "5f0c2a7e-3b1d-4e6a-9c8f-0000000000a5";
const ID2 = "1c2d3e4f-5a6b-4c7d-8e9f-0000000000c1";
const ROUTE_PATTERN = /^\/[a-z0-9[\]/_-]*$/;

function none(route: string): ClassifiedRoute {
  return { route, entityType: null, entityId: null, entitySlug: null };
}

describe("classifyRoute", () => {
  it.each<[string, ClassifiedRoute]>([
    ["/", none("/")],
    ["/home", none("/")],
    ["/search", none("/search")],
    ["/login", none("/login")],
    [`/zielony-krag/product/${ID}`, { route: "/[slug]/product/[id]", entityType: "item", entityId: ID, entitySlug: null }],
    [
      `/zielony-krag/group/${ID}/term/${ID2}`,
      { route: "/[slug]/group/[id]/term/[id]", entityType: "term", entityId: ID2, entitySlug: null },
    ],
    [`/zielony-krag/group/${ID}`, { route: "/[slug]/group/[id]", entityType: "group", entityId: ID, entitySlug: null }],
    [
      `/zielony-krag/group/${ID}/terms`,
      { route: "/[slug]/group/[id]/terms", entityType: "group", entityId: ID, entitySlug: null },
    ],
    [`/zielony-krag/event/${ID}`, { route: "/[slug]/event/[id]", entityType: "event", entityId: ID, entitySlug: null }],
    ["/zielony-krag", { route: "/[slug]", entityType: "organization", entityId: null, entitySlug: "zielony-krag" }],
    [
      "/zielony-krag/items",
      { route: "/[slug]/items", entityType: "organization", entityId: null, entitySlug: "zielony-krag" },
    ],
    [
      "/zielony-krag/meetings",
      { route: "/[slug]/meetings", entityType: "organization", entityId: null, entitySlug: "zielony-krag" },
    ],
    [
      "/zielony-krag/groups",
      { route: "/[slug]/groups", entityType: "organization", entityId: null, entitySlug: "zielony-krag" },
    ],
    [`/${ID}`, { route: "/[slug]", entityType: "party", entityId: ID, entitySlug: null }],
    [`/${ID}/items`, { route: "/[slug]/items", entityType: "party", entityId: ID, entitySlug: null }],
    [`/items/${ID}/edit`, none("/items/[id]/edit")],
    ["/groups/new", none("/groups/new")],
    ["/messages/archive", none("/messages/archive")],
  ])("maps %s", (path, expected) => {
    expect(classifyRoute(path)).toEqual(expected);
  });

  it("lowercases the path and turns unknown later segments into [x]", () => {
    expect(classifyRoute(`/Zielony-Krag/PRODUCT/${ID.toUpperCase()}`)).toEqual({
      route: "/[slug]/product/[id]",
      entityType: "item",
      entityId: ID,
      entitySlug: null,
    });
    expect(classifyRoute("/groups/Some%20Thing/x.y")).toEqual(none("/groups/[x]/[x]"));
    expect(classifyRoute("/zielony-krag/product/not-a-uuid")).toEqual(none("/[slug]/product/[x]"));
    expect(classifyRoute("/Zażółć.gęślą/items")?.entitySlug).toBeNull();
  });

  it("classifies every page of the route tree into a route the backend accepts", () => {
    const pages = appPages();
    expect(pages.length).toBeGreaterThan(20);
    for (const { pattern } of pages) {
      const path = pattern
        .replace(/^\/:slug(?=\/|$)/, "/zielony-krag")
        .replace(/:[A-Za-z]+/g, ID)
        .replace("*", "a/b");
      const expected = pattern === "/home"
        ? "/"
        : pattern
            .replace(/^\/:slug(?=\/|$)/, "/[slug]")
            .replace(/:[A-Za-z]+/g, "[id]")
            .replace("*", "[x]/[x]");
      const result = classifyRoute(path);
      expect(result?.route, pattern).toBe(expected);
      expect(result?.route, pattern).toMatch(ROUTE_PATTERN);
    }
  });
});
