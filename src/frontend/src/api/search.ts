import { api } from "./client";
import type { ExchangeMode } from "./groups";
import type { ItemCondition } from "./inventories";
import type { SceneAvatarResponse } from "./scenes";
import { pageParams, type Page } from "./pagination";

/** `items` searches offered items, `events` the meetings (terms, events,
 * groups and organizations, in one list). */
export type SearchMode = "items" | "events";
/** `mine` keeps to the viewer's groups; a guest always gets `all`. */
export type SearchScope = "mine" | "all";

/** The per-mode filters: `category`, `condition` and `offer_type` apply to
 * items only, `date_from` and `date_to` (ISO dates) to meetings only.
 * `locality` (a SIMC id) with `radius` (km around it, `null` = that locality
 * alone) applies to both modes. */
export interface SearchFilters {
  category: string | null;
  condition: ItemCondition | null;
  offer_type: ExchangeMode | null;
  date_from: string | null;
  date_to: string | null;
  locality: string | null;
  radius: number | null;
}

export interface SearchQuery {
  q: string;
  mode: SearchMode;
  scope: SearchScope;
  filters: SearchFilters;
}

interface SearchResultBase {
  id: string;
  title: string;
  subtitle: string | null;
  href: string;
}

export interface ProductSearchResult extends SearchResultBase {
  kind: "product";
  meta: {
    mode: ExchangeMode;
    /** The owner's price; set exactly for a POINTS listing. */
    points_price: number | null;
    condition: ItemCondition;
    thumb_url: string | null;
    /** An open reservation holds it; pending swap proposals do not count. */
    reserved: boolean;
    /** The term's or event's start of the newest open reservation; `null`
     * for a personal pickup or an available item. */
    reserved_until: string | null;
    /** The listing's pending swap proposals (PROPOSED). */
    pending_proposals: number;
    /** The viewer has a pending swap proposal on it; `false` for anonymous. */
    proposed_by_me: boolean;
  };
}

export interface TermSearchResult extends SearchResultBase {
  kind: "term";
  /** `attendance_points`: the term's points for attendance, 0 when none.
   * `scene_avatar`: the resolved scene's tile image (term → group → default). */
  meta: {
    starts_at: string;
    place: string | null;
    in_my_groups: boolean;
    attendance_points: number;
    scene_avatar: SceneAvatarResponse | null;
  };
}

export interface EventSearchResult extends SearchResultBase {
  kind: "event";
  /** `banner_thumb_url`: the approved banner's w400 image, else `null`. */
  meta: { starts_at: string; place: string | null; banner_thumb_url: string | null };
}

export interface GroupSearchResult extends SearchResultBase {
  kind: "group";
  /** `next_starts_at` is set when `href` is the group's nearest upcoming term. */
  meta: {
    description: string | null;
    next_starts_at: string | null;
    in_my_groups: boolean;
    scene_avatar: SceneAvatarResponse | null;
  };
}

export interface OrganizationSearchResult extends SearchResultBase {
  kind: "organization";
  /** The w400 images of the approved logo and cover, else `null`. */
  meta: { slug: string; logo_thumb_url: string | null; cover_thumb_url: string | null };
}

export type SearchResult =
  | ProductSearchResult
  | TermSearchResult
  | EventSearchResult
  | GroupSearchResult
  | OrganizationSearchResult;

/** One page of one mode, plus how many results the other mode has for the
 * same `q` and scope, without filters. */
export interface SearchPage extends Page<SearchResult> {
  other_mode_count: number;
}

/** `GET /api/public/search`: only the filters of the searched mode are sent, plus the locality. */
export function searchPublic({ q, mode, scope, filters }: SearchQuery, page: number, size?: number): Promise<SearchPage> {
  const params = new URLSearchParams({ q, mode, scope });
  const modeFilters =
    mode === "items"
      ? { category: filters.category, condition: filters.condition, offer_type: filters.offer_type }
      : { date_from: filters.date_from, date_to: filters.date_to };
  for (const [key, value] of Object.entries(modeFilters)) {
    if (value) params.set(key, value);
  }
  if (filters.locality) {
    params.set("locality", filters.locality);
    if (filters.radius) params.set("radius", String(filters.radius));
  }
  for (const [key, value] of pageParams(page, size)) params.set(key, value);
  return api.get(`/public/search?${params}`);
}
