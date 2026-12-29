import { api } from "./client";
import type { LocationRefResponse, PublicLocationResponse } from "./locations";
import { pageParams, type Page } from "./pagination";
import type { SceneResponse } from "./scenes";

/** Mirrors `app.groups.models.GroupVisibility` — `PUBLIC` (anyone RSVPs
 * per-term, optionally without an account) vs `PRIVATE` (only standing
 * members/organizer may RSVP; new members join by entering the organizer's
 * access code, which creates standing membership). */
export type GroupVisibility = "PUBLIC" | "PRIVATE";

/** Mirrors `app.groups.models.PaymentMethod` — derived by the server from the
 * payment URL (`EXTERNAL_LINK` when there is one); `PLATFORM` is reserved for
 * an own gateway and nothing sets it yet. Never sent by the client. */
export type PaymentMethod = "EXTERNAL_LINK" | "PLATFORM";

/** Mirrors `app.groups.models.PaymentStatus` — one attendance's payment, marked by the organizer. */
export type PaymentStatus = "UNPAID" | "PAID";

export interface GroupResponse {
  id: string;
  party_id: string;
  name: string;
  /** Shown on the group terms page and in search; set on every group response. */
  description: string | null;
  organizer_slug: string | null;
  visibility: GroupVisibility;
  created_at: string;
  updated_at: string;
  default_location?: LocationRefResponse | null;
  default_capacity?: number | null;
  /** Money is a decimal string (`"25.50"` zł); `null` means new terms are free. */
  default_price: string | null;
  /** An https link; requires `default_price`. */
  default_payment_url: string | null;
  default_payment_method: PaymentMethod | null;
  /** Every term of the circle; set only by `GET /groups/{id}`. */
  term_count?: number | null;
  /** The organizer's pick; `null` means the admin default. */
  scene_template_id: string | null;
  /** Resolved: the group's pick, else the admin default, else `null`. */
  scene: SceneResponse | null;
}

export interface CreateCircleRequest {
  name: string;
  visibility?: GroupVisibility;
  /** ≤500 characters after trim; blank → `null`. */
  description?: string | null;
}

/** `POST /groups/mine/new` only — `/mine` ignores the defaults. */
export interface CreateAdditionalCircleRequest extends CreateCircleRequest {
  default_location_id?: string | null;
  default_capacity?: number | null;
  /** Canonical decimal string (`"25.50"`); see `parsePrice`. */
  default_price?: string | null;
  default_payment_url?: string | null;
  /** A published system scene or one of the caller's own; `null` = the admin default. */
  scene_template_id?: string | null;
}

/** `PATCH /groups/{id}`: `name` is required; an omitted `visibility`
 * keeps its value, and the two defaults and `description` are kept when omitted and cleared by `null`. */
export interface UpdateGroupRequest {
  name: string;
  description?: string | null;
  visibility?: GroupVisibility;
  default_location_id?: string | null;
  default_capacity?: number | null;
  /** Canonical decimal string (`"25.50"`); a URL without a price is a 400. */
  default_price?: string | null;
  default_payment_url?: string | null;
  /** Omitted = unchanged; `null` = the admin default; an unpublished id other than the current one is a 400. */
  scene_template_id?: string | null;
}

/** `GET /api/groups/moderation` (ADMIN-only) row — every Circle with its
 * current organizer (if any) and aggregated member/term counts. The
 * `deleted_*` fields are set only in the `deleted=true` listing. */
export interface ModerationGroupResponse {
  id: string;
  name: string;
  created_at: string;
  organizer_name: string | null;
  organizer_email: string | null;
  member_count: number;
  term_count: number;
  deleted_at: string | null;
  deleted_by_name: string | null;
}

/** `organizer_party_id` is denormalized by the backend — no second lookup
 * through `GroupRoleResponse` needed just to find out who this is. */
export interface LeadershipResponse {
  id: string;
  from_role_id: string;
  to_group_id: string;
  organizer_party_id: string;
  valid_from: string;
  valid_to: string | null;
}

/** `member_party_id` is denormalized the same way as
 * `LeadershipResponse.organizer_party_id`. */
export interface MembershipResponse {
  id: string;
  from_role_id: string;
  to_group_id: string;
  member_party_id: string;
  valid_from: string;
  valid_to: string | null;
}

export function getGroups(): Promise<GroupResponse[]> {
  return api.get("/groups");
}

/** Active Circles by default; `deleted` lists the soft-deleted ones instead. */
export function getGroupsForModeration(
  page: number,
  deleted = false,
): Promise<Page<ModerationGroupResponse>> {
  const params = new URLSearchParams(pageParams(page));
  if (deleted) params.set("deleted", "true");
  return api.get(`/groups/moderation?${params}`);
}

export function getGroup(id: string): Promise<GroupResponse> {
  return api.get(`/groups/${id}`);
}

/** Soft-deletes a Circle (organizer of it, or ADMIN). */
export function deleteGroup(id: string): Promise<void> {
  return api.delete(`/groups/${id}`);
}

/** ADMIN-only: brings a soft-deleted Circle back. */
export function restoreGroup(id: string): Promise<void> {
  return api.post(`/groups/${id}/restore`, undefined);
}

/** Non-idempotent — always creates a brand new Circle led by the caller
 * (the Panel's "+ Dodaj grupę" button). */
export function createAdditionalMyCircle(request: CreateAdditionalCircleRequest): Promise<GroupResponse> {
  return api.post("/groups/mine/new", request);
}

export function updateGroup(id: string, request: UpdateGroupRequest): Promise<GroupResponse> {
  return api.patch(`/groups/${encodeURIComponent(id)}`, request);
}

export function getCurrentLeadership(groupId: string): Promise<LeadershipResponse | null> {
  return api.get(`/groups/${groupId}/leadership`);
}

export function getLeadershipHistory(groupId: string): Promise<LeadershipResponse[]> {
  return api.get(`/groups/${groupId}/leaderships`);
}

export function getMembershipsForCircle(groupId: string): Promise<MembershipResponse[]> {
  return api.get(`/groups/${groupId}/memberships`);
}

export function endMembership(membershipId: string, validTo?: string): Promise<MembershipResponse> {
  const query = validTo ? `?valid_to=${validTo}` : "";
  return api.post(`/memberships/${membershipId}/end${query}`, undefined);
}

/* ------------------------------------------------------------------ */
/*  Organizer group stats (`/groups/:groupId/stats`)                    */
/* ------------------------------------------------------------------ */

/** One past meeting. `views`/`visits` are null for meetings dated before
 * page views were collected; `attended` is the live present count while the
 * attendance list is open and the frozen count once it is closed. */
export interface GroupStatsTerm {
  term_id: string;
  occurs_on: string;
  views: number | null;
  visits: number | null;
  rsvps: number;
  attended: number;
  attendance_closed: boolean;
  reserved: number;
  handovers: number;
}

export interface GroupStatsLast90Days {
  views: number | null;
  visits: number | null;
  rsvps: number;
  attended: number;
  returning_attendees: number;
  handovers: number;
}

export interface GroupStatsAllTime {
  views: number | null;
  rsvps: number;
  attended: number;
  handovers: number;
}

/** A source of visits; `bezposrednio` = no referrer, `inne` = the small ones. */
export interface GroupStatsSource {
  source: string;
  visits: number;
}

/** Everything but `enabled` is null while analytics is switched off;
 * `computed_at` is null until the first daily computation. */
export interface GroupStatsResponse {
  enabled: boolean;
  group: { id: string; name: string } | null;
  computed_at: string | null;
  /** The last 10 past meetings, newest first. */
  terms: GroupStatsTerm[] | null;
  last_90_days: GroupStatsLast90Days | null;
  all_time: GroupStatsAllTime | null;
  sources_90d: GroupStatsSource[] | null;
}

/** The group's stats for one of its active organizers (403 otherwise). */
export function getGroupStats(groupId: string): Promise<GroupStatsResponse> {
  return api.get(`/groups/${encodeURIComponent(groupId)}/stats`);
}

/* ------------------------------------------------------------------ */
/*  Public circle/term view + RSVP (unauthenticated, `/:slug/group/:id/term/:id`) */
/* ------------------------------------------------------------------ */

export interface PublicNeededItemResponse {
  id: string;
  name: string;
  description: string | null;
  /** Someone already declared they'll bring this (single-claim). */
  claimed: boolean;
  claimed_by_name: string | null;
  claimed_by_party_id: string | null;
}

/** A listed item's reserved badge (`app.groups.schemas.ReservedByResponse`).
 * `by_name` is who would receive the item, `null` for an anonymous viewer or
 * without a profile; `by_me` is true when that is the viewer. */
export interface ReservedByResponse {
  by_name: string | null;
  by_me: boolean;
}

/** An exchange-mechanism offer on the public Term page, available or
 * reserved (see `app.groups.schemas.PublicItemListingResponse`). */
export interface PublicItemListingResponse {
  id: string;
  item_id: string;
  product_name: string;
  condition: string;
  offered_types: string[];
  lister_party_id: string;
  lister_display_name: string;
  /** Public CDN URL of the product's first approved photo. */
  thumb_url: string | null;
  /** When it was listed: naive UTC ISO, no offset (parse with `dayjs.utc`). */
  added_at: string;
  /** `null` while the item is available. */
  reservation: ReservedByResponse | null;
  /** The listing's pending swap proposals (PROPOSED). */
  pending_proposals: number;
  /** The viewer has a pending swap proposal on it; `false` for anonymous. */
  proposed_by_me: boolean;
  /** The owner featured it; the server lists featured items first. */
  is_featured: boolean;
}

export interface PublicTermResponse {
  id: string;
  occurs_on: string;
  description: string | null;
  needed_items: PublicNeededItemResponse[];
  item_listings: PublicItemListingResponse[];
  location?: PublicLocationResponse | null;
  capacity?: number | null;
  /** Non-withdrawn signups. */
  attendee_count?: number;
  /** Points for attendance, 0 when the term gives none. */
  attendance_points?: number;
  /** Decimal string (`"25.50"`) zł; `null` for a free term. */
  price: string | null;
  payment_url: string | null;
  payment_method: PaymentMethod | null;
  /** The term's own pick; `null` means as in the group. */
  scene_template_id: string | null;
  /** Resolved: term → group → admin default; `null` when none applies. */
  scene: SceneResponse | null;
}

export interface PublicGuardianResponse {
  party_id: string;
  display_name: string;
}

/** The organizer's stored Organization colors. */
export interface OrganizerTheme {
  primary_color: string | null;
  accent_color: string | null;
  palette_preset: string | null;
}

/** Mirrors `app.groups.schemas.PublicCircleOrganization` — the organizer's
 * own Organization; `null` on the circle when there is none. */
export interface PublicCircleOrganization extends OrganizerTheme {
  name: string;
}

/** Never carries a per-child field — see `app.groups.schemas.PublicCircleResponse`.
 * For a `PRIVATE` group, `term`/`guardians` come back empty/null even
 * when Terms exist — see that endpoint's reduced-response docstring. */
export interface PublicCircleResponse {
  id: string;
  name: string;
  /** The organizer's Organization name, else their profile name (as on
   * events and search tiles); `null` without a leadership. */
  organizer_display_name: string | null;
  organizer_slug: string | null;
  /** The organizer's person profile (`/<party-id>`), for a circle whose
   * organizer has no Organization; `null` without a leadership. */
  organizer_party_id: string | null;
  visibility: GroupVisibility;
  term: PublicTermResponse | null;
  guardians: PublicGuardianResponse[];
  organization: PublicCircleOrganization | null;
}

export interface CreateRsvpRequest {
  term_id: string;
  child_count?: number;
}

export interface RsvpResponse {
  id: string;
  term_id: string;
  user_profile_id: string;
  guardian_name: string;
  child_count: number;
}

export function getPublicCircle(
  groupId: string,
  termId?: string,
): Promise<PublicCircleResponse> {
  const query = termId !== undefined ? `?term_id=${termId}` : "";
  return api.get(`/public/groups/${groupId}${query}`);
}

/** The caller's server-resolved relationship to a Circle — mirrors
 * `app.groups.schemas.GroupAccessDetails`. Replaces client-side "any auth
 * token means the member view" heuristics: an authenticated visitor who
 * doesn't actually belong to this Circle gets `is_member`/`is_organizer`
 * both `false`, same as an anonymous one. */
export interface GroupAccessDetails {
  is_member: boolean;
  is_organizer: boolean;
  can_view_content: boolean;
  /** The caller has an active (non-withdrawn) `TermAttendance` on `group.term`. */
  is_attending: boolean;
  /** Also ignores withdrawn attendances (gates "Czat terminu"). */
  is_active_attendee: boolean;
  /** The caller's own payment on `group.term`; `null` without an active attendance. */
  payment_status: PaymentStatus | null;
  /** The caller's own party (`null` when anonymous): the scene seats their sign-up first. */
  viewer_party_id: string | null;
}

/** Mirrors `app.groups.schemas.GroupAccessResponse` — `GET
 * /public/groups/{groupId}/access`. `group` is the same shape as
 * `getPublicCircle`'s response. */
export interface GroupAccessResponse {
  group: PublicCircleResponse;
  access: GroupAccessDetails;
}

export function getGroupAccess(groupId: string, termId: string): Promise<GroupAccessResponse> {
  const query = termId !== undefined ? `?term_id=${termId}` : "";
  return api.get(`/public/groups/${groupId}/access${query}`);
}

export function createRsvp(groupId: string, request: CreateRsvpRequest): Promise<RsvpResponse> {
  return api.post(`/groups/${groupId}/rsvp`, request);
}

export type ExchangeMode = "GIFT" | "SWAP" | "POINTS";

/* ------------------------------------------------------------------ */
/*  A term's attendee list (authenticated organizer read)               */
/* ------------------------------------------------------------------ */

/** One RSVP'd Term attendee, resolved for the organizer's attendee list —
 * `family_id`/`family_name` are `null` for an attendee with no real Family.
 * `children` holds only the birth years of that family's active children. */
export interface TermAttendeeResponse {
  party_id: string;
  display_name: string;
  child_count: number;
  family_id: string | null;
  family_name: string | null;
  children: { birth_year: number | null }[];
  /** Marked present by the organizer; frozen once the attendance is closed. */
  present: boolean;
  /** Leads the group: never earns attendance points nor counts toward the minimum. */
  is_organizer: boolean;
  payment_status: PaymentStatus;
  /** The row was withdrawn (before or after the close); a PAID one is a refund case. */
  withdrawn: boolean;
  /** Part of the attendance record (active while open, active at close once
   * closed) — drives the counts. A listed non-counted row is a withdrawn PAID one. */
  counted: boolean;
  /** The party signs in (not a guest profile), so the organizer can message them. */
  has_account: boolean;
}

export function getTermAttendees(
  groupId: string,
  termId: string,
): Promise<TermAttendeeResponse[]> {
  return api.get(`/groups/${groupId}/terms/${termId}/attendees`);
}

export type TermAttendanceState = "NOT_STARTED" | "OPEN" | "CLOSED";

/** The organizer's attendance read of one term. `present_count` and
 * `min_present` are live while open and frozen at close; `auto_close_on`
 * (naive Warsaw) is null once closed, `rewarded` and `closed_at` (naive UTC)
 * null until then. */
export interface TermAttendanceResponse {
  state: TermAttendanceState;
  attendance_points: number;
  allowed_levels: number[];
  attendee_count: number;
  present_count: number;
  min_present: number;
  auto_close_on: string | null;
  closed_at: string | null;
  rewarded: boolean | null;
}

export function getTermAttendance(groupId: string, termId: string): Promise<TermAttendanceResponse> {
  return api.get(`/groups/${groupId}/terms/${termId}/attendance`);
}

/** 409 before the term starts and after the close. */
export function setPresence(
  groupId: string,
  termId: string,
  partyId: string,
  present: boolean,
): Promise<void> {
  return api.put(`/groups/${groupId}/terms/${termId}/attendees/${partyId}/presence`, { present });
}

/** Organizer-only, in any attendance state; 404 for a party with no listed row. */
export function setPaymentStatus(
  groupId: string,
  termId: string,
  partyId: string,
  paid: boolean,
): Promise<void> {
  return api.put(`/groups/${groupId}/terms/${termId}/attendees/${partyId}/payment`, { paid });
}

/** 409 unless the attendance is open. */
export function closeAttendance(groupId: string, termId: string): Promise<TermAttendanceResponse> {
  return api.post(`/groups/${groupId}/terms/${termId}/attendance/close`, undefined);
}

/** One person who RSVP'd to at least one term of a group
 * (`GET /groups/{id}/members`) — visible to the group's organizer and its
 * standing members. `terms_attended` counts the group's terms they signed up
 * for; `last_term_on` is the most recent one (naive Warsaw wall-clock). */
export interface GroupMemberResponse {
  party_id: string;
  display_name: string;
  family_name: string | null;
  terms_attended: number;
  last_term_on: string;
}

export function getGroupMembers(groupId: string): Promise<GroupMemberResponse[]> {
  return api.get(`/groups/${groupId}/members`);
}

/* ------------------------------------------------------------------ */
/*  PRIVATE-group access code (organizer: `/groups/{id}/join-code`;    */
/*  visitor: `/groups/{id}/join-code/redeem`)                          */
/* ------------------------------------------------------------------ */

export interface JoinCodeResponse {
  /** 6 digits, may start with a zero. */
  code: string;
}

export interface RedeemJoinCodeResponse {
  /** `false` when the caller already was a member or the organizer. */
  created: boolean;
}

/** Organizer only; the code is created on the first read. */
export function getJoinCode(groupId: string): Promise<JoinCodeResponse> {
  return api.get(`/groups/${groupId}/join-code`);
}

/** Organizer only; the old code stops working. */
export function regenerateJoinCode(groupId: string): Promise<JoinCodeResponse> {
  return api.post(`/groups/${groupId}/join-code/regenerate`, undefined);
}

/** Joins the PRIVATE group as a standing member; 409 on a wrong code, 429
 * after too many attempts. */
export function redeemJoinCode(groupId: string, code: string): Promise<RedeemJoinCodeResponse> {
  return api.post(`/groups/${groupId}/join-code/redeem`, { code });
}

/* ------------------------------------------------------------------ */
/*  My attendances (authenticated, `GET /api/groups/mine/attendances`)  */
/* ------------------------------------------------------------------ */

/** One row of the caller's own Term RSVPs — enough to render a panel tile
 * (date, circle name, organizer) and rebuild the public-term link
 * (`organizer_slug` + `group_id` + `term_id`) with no second request. */
export interface MyAttendanceResponse {
  attendance_id: string;
  term_id: string;
  occurs_on: string;
  description: string | null;
  child_count: number;
  group_id: string;
  group_name: string;
  organizer_display_name: string | null;
  organizer_slug: string;
  location: PublicLocationResponse | null;
  capacity: number | null;
  /** Non-withdrawn signups for the term, the caller's own included. */
  attendee_count: number;
  /** Decimal string (`"25.50"`) zł; `null` for a free term. */
  price: string | null;
  payment_url: string | null;
  payment_method: PaymentMethod | null;
  payment_status: PaymentStatus;
}

export function getMyAttendances(): Promise<MyAttendanceResponse[]> {
  return api.get("/groups/mine/attendances");
}

/** Bare `TermAttendance` row returned by the withdraw endpoint —
 * `withdrawn_at` is the field callers check to confirm the (idempotent)
 * withdrawal. Deliberately not `MyAttendanceResponse` (which never exposes
 * `withdrawn_at` by design — see that interface's docstring). */
export interface WithdrawAttendanceResponse {
  id: string;
  term_id: string;
  party_id: string;
  child_count: number;
  withdrawn_at: string | null;
}

export function withdrawMyAttendance(attendanceId: string): Promise<WithdrawAttendanceResponse> {
  return api.post(`/groups/mine/attendances/${attendanceId}/withdraw`, undefined);
}

/* ------------------------------------------------------------------ */
/*  Group exchange summary (authenticated,                             */
/*  `GET /groups/{id}/exchange-summary`,                               */
/*  `GET /groups/{id}/families/{familyId}/exchange-offers`)            */
/* ------------------------------------------------------------------ */

/** One family's "udostępnia rzecz"/"przynosi na zajęcia" status marks for
 * the group's current Term — mirrors `app.groups.schemas.FamilyExchangeSummary`. */
export interface FamilyExchangeSummary {
  family_id: string;
  shares_item: boolean;
  brings_item: boolean;
}

export interface GroupExchangeSummaryResponse {
  families: FamilyExchangeSummary[];
}

export function getGroupExchangeSummary(groupId: string): Promise<GroupExchangeSummaryResponse> {
  return api.get(`/groups/${groupId}/exchange-summary`);
}

/** One active exchange-mechanism offer from any guardian of a family, for
 * the family card's "DO WYMIANY W GRUPIE" section — field shape reused 1:1
 * from `BrowseTermItemListingResponse`, mirroring
 * `app.groups.schemas.FamilyExchangeOffer`. */
export interface FamilyExchangeOffer {
  id: string;
  item_id: string;
  product_name: string;
  condition: string;
  offered_types: string[];
}

export interface FamilyExchangeDetailResponse {
  family_id: string;
  offers: FamilyExchangeOffer[];
}

export function getFamilyExchangeOffers(
  groupId: string,
  familyId: string,
): Promise<FamilyExchangeDetailResponse> {
  return api.get(`/groups/${groupId}/families/${familyId}/exchange-offers`);
}
