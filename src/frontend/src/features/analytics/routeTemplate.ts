import { RESERVED_SLUGS } from "../../routing/reservedSlugs";

export type PageEntityType = "item" | "term" | "group" | "event" | "organization" | "party";

/** A page view's route template and the entity it shows. An Organization is
 * sent by slug (the server resolves the id); every other entity by id. */
export interface ClassifiedRoute {
  route: string;
  entityType: PageEntityType | null;
  entityId: string | null;
  entitySlug: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SLUG = /^[a-z0-9-]{1,64}$/;
const MAX_ROUTE_LENGTH = 120;

/** The static segments below the first one in the route tree (`src/app`);
 * any other segment is sent as `[x]`, so no free text leaves the browser. */
const STATIC_SEGMENTS: ReadonlySet<string> = new Set([
  ...RESERVED_SLUGS,
  "analytics",
  "appearance",
  "archive",
  "attendees",
  "authorize",
  "blocked",
  "categories",
  "chat-bans",
  "chat-reports",
  "detail",
  "edit",
  "event",
  "group",
  "members",
  "new",
  "photos",
  "plans",
  "plugins",
  "points",
  "product",
  "products",
  "reserved",
  "stats",
  "term",
  "user-scenes",
  "users",
]);

/** Owner pages counted for the Organization (or the person) itself. */
const OWNER_PAGES: ReadonlySet<string> = new Set(["", "items", "meetings", "groups"]);

function none(route: string): ClassifiedRoute {
  return { route, entityType: null, entityId: null, entitySlug: null };
}

function template(segment: string): string {
  if (UUID.test(segment)) return "[id]";
  return STATIC_SEGMENTS.has(segment) ? segment : "[x]";
}

/** The entity of a `/[slug]/…` page, from its lowercased segments. */
function ownerPageEntity(segments: string[]): Omit<ClassifiedRoute, "route"> | null {
  const [slug, section = "", id, sub, subId] = segments;
  const rest = segments.length;
  if (OWNER_PAGES.has(section) && rest <= 2) {
    if (UUID.test(slug)) return { entityType: "party", entityId: slug, entitySlug: null };
    if (SLUG.test(slug)) return { entityType: "organization", entityId: null, entitySlug: slug };
    return null;
  }
  if (id === undefined || !UUID.test(id)) return null;
  if (section === "product" && rest === 3) return { entityType: "item", entityId: id, entitySlug: null };
  if (section === "event" && rest === 3) return { entityType: "event", entityId: id, entitySlug: null };
  if (section !== "group") return null;
  if (rest === 3 || (rest === 4 && sub === "terms")) return { entityType: "group", entityId: id, entitySlug: null };
  if (rest === 5 && sub === "term" && UUID.test(subId)) return { entityType: "term", entityId: subId, entitySlug: null };
  return null;
}

/** The route template of an internal app path (`/<slug>/…`, never a
 * subdomain's own path): reserved first segments and known static segments
 * kept, UUIDs → `[id]`, the owner slug → `[slug]`, anything else → `[x]`.
 * Every route matches the backend's `^/[a-z0-9\[\]/_-]*$`. */
export function classifyRoute(internalPath: string): ClassifiedRoute | null {
  if (!internalPath.startsWith("/")) return null;
  const segments = internalPath.toLowerCase().split("/").filter(Boolean);
  if (segments.length === 0 || (segments.length === 1 && segments[0] === "home")) return none("/");

  const [first, ...later] = segments;
  const ownerPage = !RESERVED_SLUGS.includes(first);
  const route = `/${[ownerPage ? "[slug]" : first, ...later.map(template)].join("/")}`;
  if (route.length > MAX_ROUTE_LENGTH) return null;
  const entity = ownerPage ? ownerPageEntity(segments) : null;
  return entity ? { route, ...entity } : none(route);
}
