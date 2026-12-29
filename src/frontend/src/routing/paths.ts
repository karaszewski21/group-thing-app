/** The panel sections with a fixed URL; `viewPath()` builds it. Sections
 * with an id in the path have their own builders below. */
export type View =
  | "home"
  | "meetings"
  | "groups"
  | "groups/new"
  | "items"
  | "items/reserved"
  | "profile"
  | "places"
  | "places/new"
  | "family"
  | "family/new"
  | "family/edit"
  | "family/members/new"
  | "account"
  | "settings"
  | "plan"
  | "search"
  | "wanted"
  | "add"
  | "add/product"
  | "add/term"
  | "add/event"
  | "add/wanted"
  | "messages"
  | "organization"
  | "organization/stats"
  | "scenes";

/** The URL of a panel view: `/` for home, `/<view>` otherwise. */
export function viewPath(view: View): string {
  return view === "home" ? "/" : `/${view}`;
}

/** The public page that explains points and reputation. */
export const ABOUT_POINTS_PATH = "/about/points";

/** The public privacy policy, linked from Konto → Informacje and the sign-up notices. */
export const PRIVACY_PATH = "/privacy";

/** The public help page (FAQ by topic). */
export const HELP_PATH = "/pomoc";

/** The public terms of service (`/terms` holds the meeting dates). */
export const TERMS_OF_SERVICE_PATH = "/regulamin";

/** The public cookie policy with the cookie settings. */
export const COOKIES_PATH = "/cookies";

/** The query parameter that opens the owner's "Zmień design" sheet on their page. */
export const DESIGN_SHEET_PARAM = "design";

/** A public page (`/<slug>` or `/<party-id>`) with its owner's "Zmień design" sheet open. */
export function designPath(slug: string): string {
  return `/${slug}?${DESIGN_SHEET_PARAM}=1`;
}

/** `/<slug>/appearance`, the old editor address that now opens the page's
 * design sheet, needs a session too, though no prefix covers it. */
export function isAppearancePath(pathname: string): boolean {
  return /^\/[^/]+\/appearance\/?$/.test(pathname);
}

export function groupDetailsPath(groupId: string): string {
  return `/groups/${groupId}`;
}

/** The organizer's stats of a group; `#term-{id}` highlights one meeting. */
export function groupStatsPath(groupId: string): string {
  return `/groups/${groupId}/stats`;
}

export function termAttendeesPath(termId: string): string {
  return `/terms/${termId}/attendees`;
}

export function groupEditPath(groupId: string): string {
  return `/groups/${groupId}/edit`;
}

/** The editor of a new own scene; the plugin creates the draft. */
export const SCENE_NEW_PATH = "/scenes/new";

/** The editor of one of the caller's own scenes. */
export function scenePath(sceneId: string): string {
  return `/scenes/${sceneId}`;
}

export function placeEditPath(locationId: string): string {
  return `/places/${locationId}/edit`;
}

/** One want's match list. */
export function wantPath(wantId: string): string {
  return `/wanted/${wantId}`;
}

export function wantEditPath(wantId: string): string {
  return `/wanted/${wantId}/edit`;
}

const PARTY_ID =/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A UUID-shaped first path segment is a party id (a person), never an
 * Organization slug: the backend keeps slugs from looking like UUIDs. */
export function isPartyId(segment: string): boolean {
  return PARTY_ID.test(segment);
}

/** An owner's public page: their Organization's, else their person profile. */
export function ownerPagePath(owner: { slug: string | null; party_id: string }): string {
  return `/${owner.slug ?? owner.party_id}`;
}

/** The public event page, under the author's organizer slug (`EventResponse.author_slug`). */
/** The Organization's list of public groups. */
export function organizationGroupsPath(organizerSlug: string): string {
  return `/${organizerSlug}/groups`;
}

/** A public group's page with its upcoming terms. */
export function groupTermsPath(organizerSlug: string, groupId: string): string {
  return `/${organizerSlug}/group/${groupId}/terms`;
}

export function eventPath(organizerSlug: string, eventId: string): string {
  return `/${organizerSlug}/event/${eventId}`;
}

export function eventEditPath(eventId: string): string {
  return `/events/${eventId}/edit`;
}

export function termEditPath(termId: string): string {
  return `/terms/${termId}/edit`;
}

export function familyMemberEditPath(familyMembershipId: string): string {
  return `/family/members/${familyMembershipId}/edit`;
}

/** The URL the app works with: the `/home` rewrite target of `/` (for
 * session holders) reads as `/`, every other pathname is unchanged. */
export function normalizeAppPath(pathname: string): string {
  return pathname === "/home" ? "/" : pathname;
}

export interface PathMatch {
  params: Record<string, string>;
}

/** Matches a route pattern (`/a/:id`, an optional trailing `/*` splat kept as
 * `params["*"]`) against a pathname, segment by segment; a trailing slash
 * on the pathname is ignored. */
export function matchPath(pattern: string, pathname: string): PathMatch | null {
  const patternSegments = pattern.split("/").filter(Boolean);
  const pathSegments = pathname.split("/").filter(Boolean);
  const splat = patternSegments.at(-1) === "*";
  if (splat) patternSegments.pop();
  if (splat ? pathSegments.length < patternSegments.length : pathSegments.length !== patternSegments.length) {
    return null;
  }
  const params: Record<string, string> = {};
  for (const [i, segment] of patternSegments.entries()) {
    const value = decodeURIComponent(pathSegments[i]);
    if (segment.startsWith(":")) params[segment.slice(1)] = value;
    else if (segment !== value) return null;
  }
  if (splat) params["*"] = pathSegments.slice(patternSegments.length).map(decodeURIComponent).join("/");
  return { params };
}

/** The form screens (`FormScreen`): new group, item, term and event, event edit, new and edited want. They
 * bring their own top bar and submit bar, with no panel padding around them. */
export function isFormScreenPath(pathname: string): boolean {
  return (
    pathname === viewPath("groups/new") ||
    pathname === viewPath("add/product") ||
    pathname === viewPath("add/term") ||
    pathname === viewPath("add/event") ||
    pathname === viewPath("add/wanted") ||
    matchPath(eventEditPath(":eventId"), pathname) !== null ||
    matchPath(wantEditPath(":id"), pathname) !== null
  );
}

/** Pages that take the whole phone screen, without the app's top and bottom
 * bars below 900 px: the scene editor and the form screens. */
export function isPhoneFullScreenPath(pathname: string): boolean {
  return matchPath(scenePath(":id"), pathname) !== null || isFormScreenPath(pathname);
}

/** Path prefixes that need a session; each matches on a segment boundary
 * (`/add/` and `/account/` with their slash, so `/add` and `/account`
 * themselves stay public). `/search` is
 * public: a guest searches everywhere. */
export const PROTECTED_PREFIXES: readonly string[] = [
  "/home",
  "/meetings",
  "/groups",
  "/items",
  "/profile",
  "/places",
  "/family",
  "/account/",
  "/settings",
  "/plan",
  "/wanted",
  "/add/",
  "/events/",
  "/terms/",
  "/messages",
  "/organization",
  "/scenes",
  "/oauth2/authorize",
  "/admin",
];
