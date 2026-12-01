import { api } from "./client";
import type { PaymentMethod } from "./groups";
import type { LocationRefResponse, PublicLocationResponse } from "./locations";
import { pageParams, type Page } from "./pagination";
import type { SceneResponse } from "./scenes";

export interface TermResponse {
  id: string;
  group_id: string;
  /** ISO datetime — class date *and* wall-clock start time (`2026-03-12T17:30:00`). */
  occurs_on: string;
  description: string | null;
  created_at: string;
  updated_at: string;
  /** Non-withdrawn RSVPs — set only for the term's organizer, else `null`. */
  attendee_count: number | null;
  /** Sum of those RSVPs' `child_count` — `null` alongside `attendee_count`. */
  child_count: number | null;
  location?: LocationRefResponse | null;
  capacity?: number | null;
  /** Decimal string (`"25.50"`) zł, copied from the circle by value; `null` for a free term. */
  price: string | null;
  /** An https link; requires `price`. */
  payment_url: string | null;
  payment_method: PaymentMethod | null;
  /** The term's own pick; `null` means as in the group. */
  scene_template_id: string | null;
  /** Resolved: term → group → admin default; `null` when none applies. */
  scene: SceneResponse | null;
}

/** `GET /api/terms/moderation` (ADMIN-only) row — a Term of any Circle
 * with the Circle's name and its non-withdrawn signup counts. */
export interface ModerationTermResponse {
  id: string;
  group_id: string;
  group_name: string;
  occurs_on: string;
  description: string | null;
  created_at: string;
  attendee_count: number;
  child_count: number;
  location?: PublicLocationResponse | null;
  capacity?: number | null;
}

/** Omitted `location_id`/`capacity`/`price`/`payment_url` inherit the
 * group's defaults by value; an explicit `null` suppresses that, and an
 * explicit `price: null` with `payment_url` omitted gives a free term
 * without the circle's link. */
export interface CreateTermRequest {
  group_id: string;
  occurs_on: string;
  description?: string;
  location_id?: string | null;
  capacity?: number | null;
  /** Canonical decimal string (`"25.50"`); see `parsePrice`. */
  price?: string | null;
  payment_url?: string | null;
  /** One of the allowed attendance levels; omitted -> the lowest one. */
  attendance_points?: number;
  /** Omitted or `null` = as in the group. */
  scene_template_id?: string | null;
}

export interface NeededItemResponse {
  id: string;
  term_id: string;
  name: string;
  description: string | null;
  /** An active (non-withdrawn) pledge exists — "ktoś przyniesie". */
  claimed: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreateNeededItemRequest {
  term_id: string;
  name: string;
  description?: string;
}

/** `upcoming`: from the start of today on, earliest first; `past`: before it, latest first. */
export type TermPeriod = "upcoming" | "past";

/** `led`: circles the caller leads; `member`: PRIVATE circles the caller or their family belongs to. */
export type MyTermRole = "led" | "member";

/** `GET /groups/mine/terms` row — only what a `/meetings` card shows;
 * `attendee_count`/`child_count` are set for led terms. */
export interface MyTermResponse
  extends Pick<
    TermResponse,
    "id" | "group_id" | "occurs_on" | "description" | "attendee_count" | "child_count" | "price" | "payment_url" | "payment_method"
  > {
  group_name: string;
  organizer_slug: string;
  location: LocationRefResponse | null;
  capacity: number | null;
}

/** One page of a circle's terms in `period`. */
export function getGroupTerms(
  groupId: string,
  period: TermPeriod,
  page: number,
  size?: number,
): Promise<Page<TermResponse>> {
  const params = new URLSearchParams([["period", period], ...pageParams(page, size)]);
  return api.get(`/groups/${encodeURIComponent(groupId)}/terms?${params}`);
}

/** One page of the caller's led or member terms, latest date first. */
export function getMyTerms(role: MyTermRole, page: number, size?: number): Promise<Page<MyTermResponse>> {
  const params = new URLSearchParams([["role", role], ...pageParams(page, size)]);
  return api.get(`/groups/mine/terms?${params}`);
}

export function getTerm(id: string): Promise<TermResponse> {
  return api.get(`/terms/${id}`);
}

export function createTerm(request: CreateTermRequest): Promise<TermResponse> {
  return api.post("/terms", request);
}

/** Omitted fields keep their value; `null` clears `location_id`/`capacity`/`price`/`payment_url`
 * (a resulting link without a price is a 400). */
export interface UpdateTermRequest {
  occurs_on?: string;
  description?: string;
  location_id?: string | null;
  capacity?: number | null;
  price?: string | null;
  payment_url?: string | null;
  /** Sent only when changed; a different level after the close is a 409. */
  attendance_points?: number;
  /** Sent only when changed; `null` = as in the group. */
  scene_template_id?: string | null;
}

export function updateTerm(id: string, request: UpdateTermRequest): Promise<TermResponse> {
  return api.patch(`/terms/${id}`, request);
}

/** The backend's cap on `term_id`s per `GET /needed-items`. */
const NEEDED_ITEMS_TERM_IDS_LIMIT = 100;

/** The live needs of several terms, one request per 100 terms; terms that
 * are gone (a deleted circle) are skipped. */
export async function getNeededItemsForTerms(termIds: readonly string[]): Promise<NeededItemResponse[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < termIds.length; i += NEEDED_ITEMS_TERM_IDS_LIMIT) {
    chunks.push(termIds.slice(i, i + NEEDED_ITEMS_TERM_IDS_LIMIT));
  }
  const pages = await Promise.all(
    chunks.map((chunk) =>
      api.get<NeededItemResponse[]>(`/needed-items?${chunk.map((id) => `term_id=${encodeURIComponent(id)}`).join("&")}`),
    ),
  );
  return pages.flat();
}

export function getNeededItem(id: string): Promise<NeededItemResponse> {
  return api.get(`/needed-items/${id}`);
}

export function createNeededItem(request: CreateNeededItemRequest): Promise<NeededItemResponse> {
  return api.post("/needed-items", request);
}

export interface UpdateNeededItemRequest {
  name?: string;
  description?: string;
}

export function updateNeededItem(
  id: string,
  request: UpdateNeededItemRequest,
): Promise<NeededItemResponse> {
  return api.patch(`/needed-items/${id}`, request);
}

export function deleteNeededItem(id: string): Promise<void> {
  return api.delete(`/needed-items/${id}`);
}

export function getTermsForModeration(page: number): Promise<Page<ModerationTermResponse>> {
  return api.get(`/terms/moderation?${new URLSearchParams(pageParams(page))}`);
}
