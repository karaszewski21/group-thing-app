import { api } from "./client";
import type { ExchangeMode } from "./groups";
import type { OwnerMedia, PublicMediaSet } from "./media";
import type { OwnerItemCard, OwnerItemsPageResponse, OwnerNearestDate } from "./ownerItems";
import type { SceneAvatarResponse } from "./scenes";

export interface OrganizationResponse {
  id: string;
  party_id: string;
  name: string;
  slug: string;
  primary_color: string | null;
  accent_color: string | null;
  page_layout: string;
  palette_preset: string | null;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface MyOrganizationResponse extends OrganizationResponse {
  media: OwnerMedia[];
}

export interface PublicOrganizationResponse extends PublicMediaSet {
  slug: string;
  name: string;
  primary_color: string | null;
  accent_color: string | null;
  page_layout: string;
  palette_preset: string | null;
  description: string | null;
}

export interface CreateOwnOrganizationRequest {
  name: string;
}

export interface UpdateOrganizationRequest {
  name?: string;
  page_layout?: string;
  palette_preset?: string | null;
  primary_color?: string | null;
  accent_color?: string | null;
  /** A blank value clears it, like `null`. */
  description?: string | null;
}

export function getMyOrganization(): Promise<MyOrganizationResponse> {
  return api.get("/organizations/mine");
}

export function createMyOrganization(
  request: CreateOwnOrganizationRequest,
): Promise<OrganizationResponse> {
  return api.post("/organizations/mine", request);
}

export function updateOrganization(
  id: string,
  request: UpdateOrganizationRequest,
): Promise<OrganizationResponse> {
  return api.patch(`/organizations/${encodeURIComponent(id)}`, request);
}

/** One count over the whole history and over the last 30 days. */
export interface StatPair {
  all_time: number;
  last_30_days: number;
}

/** Mirrors `OrganizationOwnerStatsResponse`: what happened at the owner's past
 * meetings and events. `has_past_meetings` false = nothing to show yet. */
export interface OrganizationOwnerStats {
  has_past_meetings: boolean;
  attendees: StatPair;
  returning: StatPair;
  items_given: StatPair;
  items_swapped: StatPair;
  /** The Organization page's last 90 days (to yesterday); null while
   * tracking is off or has not begun. */
  traffic: OrganizationTraffic | null;
}

/** One traffic source of the Organization page; `bezposrednio` = no referrer,
 * `inne` = the sources with fewer than 3 visits. */
export interface OrganizationTrafficSource {
  source: string;
  visits: number;
}

export interface OrganizationTraffic {
  page_views_90d: number;
  visits_90d: number;
  sources_90d: OrganizationTrafficSource[];
}

/** The caller's own Organization's stats; 404 without one. */
export function getMyOrganizationStats(): Promise<OrganizationOwnerStats> {
  return api.get("/organizations/mine/stats");
}

/** Any Organization's stats, for an ADMIN; 404 for an unknown slug. */
export function getAdminOrganizationStats(slug: string): Promise<OrganizationOwnerStats> {
  return api.get(`/admin/organizations/${encodeURIComponent(slug)}/stats`);
}

export function getPublicOrganization(slug: string): Promise<PublicOrganizationResponse> {
  return api.get(`/public/organizations/${encodeURIComponent(slug)}`);
}

/* ------------------------------------------------------------------ */
/*  Public page layouts (`/public/organizations/{slug}/layout/{layout}`) */
/* ------------------------------------------------------------------ */

/** Mirrors `PAGE_LAYOUT_KEYS` in `app/organizations/page_layouts.py`. */
export type PageLayoutKey = "CLASSIC" | "LINKS" | "SCHEDULE" | "EXCHANGE";

/** Counts only what the owner runs, never a date they merely attend. */
export interface OrganizationStats {
  /** PUBLIC groups the owner leads. */
  group_count: number;
  /** Listed PUBLIC items that are not reserved. */
  item_count: number;
  /** Upcoming terms of those groups plus upcoming events the owner authored. */
  meeting_count: number;
}

/** Available (not reserved) listed items per mode. */
export type OrganizationItemStats = Record<ExchangeMode, number>;

export interface OrganizationGroup {
  id: string;
  name: string;
  next_term: { id: string; occurs_on: string; attendee_count: number } | null;
  upcoming_term_count: number;
  /** The group's scene avatar (group → admin default), else `null`. */
  scene_avatar: SceneAvatarResponse | null;
}

export interface MeetingLink {
  kind: "TERM" | "EVENT";
  starts_at: string;
  path: string;
}

/** Mirrors `app.groups.schemas.OrganizationLayoutResponse`: each layout gets
 * the `stats` plus only the lists its blocks show. */
export type OrganizationLayoutResponse =
  | { layout: "CLASSIC"; stats: OrganizationStats; upcoming_terms: OwnerNearestDate[]; items: OwnerItemCard[] }
  | { layout: "LINKS"; stats: OrganizationStats }
  | {
      layout: "SCHEDULE";
      stats: OrganizationStats;
      upcoming_terms: OwnerNearestDate[];
      /** The owner's newest groups (up to 4). */
      groups: OrganizationGroup[];
      item_stats: OrganizationItemStats;
    }
  | { layout: "EXCHANGE"; stats: OrganizationStats; items: OwnerItemCard[]; term_links: MeetingLink[] };

export function getOrganizationLayout(slug: string, layout: PageLayoutKey): Promise<OrganizationLayoutResponse> {
  return api.get(`/public/organizations/${encodeURIComponent(slug)}/layout/${layout}`);
}

/** One card of `/<org-slug>/groups`: the group tile plus its description. */
export interface OrganizationGroupCard extends OrganizationGroup {
  description: string | null;
}

/** Mirrors `app.pages.schemas.OrganizationGroupsResponse`: every public group
 * the owner leads, newest first, at most 100. On a party URL `owner` is the
 * person's Organization when they own one (`slug` set: the client redirects),
 * else the person. */
export interface OrganizationGroupsResponse {
  owner: OwnerItemsPageResponse["owner"];
  groups: OrganizationGroupCard[];
}

/** `/<org-slug>/groups`: 404 for an unknown Organization. */
export function getOrganizationGroups(slug: string): Promise<OrganizationGroupsResponse> {
  return api.get(`/public/organizations/${encodeURIComponent(slug)}/groups`);
}

/** `/<party-id>/groups`: 404 for an unknown party or one without an account. */
export function getPartyGroups(partyId: string): Promise<OrganizationGroupsResponse> {
  return api.get(`/public/parties/${encodeURIComponent(partyId)}/groups`);
}

export interface GroupTerm {
  id: string;
  occurs_on: string;
  description: string | null;
  location_name: string | null;
  attendee_count: number;
  path: string;
}

/** Mirrors `app.pages.schemas.OrganizationGroupTermsResponse`: one public
 * group of the owner and its upcoming terms, earliest first, at most 50.
 * `owner` follows the same rule as in `OrganizationGroupsResponse`. */
export interface OrganizationGroupTermsResponse {
  owner: OwnerItemsPageResponse["owner"];
  group: OrganizationGroup;
  /** The group's own description, shown in full only in this page's header. */
  description: string | null;
  terms: GroupTerm[];
}

/** `/<org-slug>/group/<group-id>/terms`: 404 for a group that is not one of
 * the Organization's public groups. */
export function getOrganizationGroupTerms(slug: string, groupId: string): Promise<OrganizationGroupTermsResponse> {
  return api.get(`/public/organizations/${encodeURIComponent(slug)}/groups/${encodeURIComponent(groupId)}/terms`);
}

/** `/<party-id>/group/<group-id>/terms`: 404 for a group that is not one of
 * the person's public groups. */
export function getPartyGroupTerms(partyId: string, groupId: string): Promise<OrganizationGroupTermsResponse> {
  return api.get(`/public/parties/${encodeURIComponent(partyId)}/groups/${encodeURIComponent(groupId)}/terms`);
}
