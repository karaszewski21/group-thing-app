import type { EventDetailResponse } from "../../api/events";
import { eventPath } from "../../routing/paths";

/** `?saved=1`: set by the create flow, whose target may be on another host;
 * the event page shows its toast once and drops it. */
export const SAVED_PARAM = "saved";

export type EventViewState =
  | { kind: "loading" }
  | { kind: "redirect"; to: string }
  | { kind: "notFound" }
  | { kind: "error"; message: string }
  /** Data fetched for a different token (in-page login, or logout):
   * read-only sections only, until the refetch lands or fails (`error`). */
  | { kind: "refreshing"; event: EventDetailResponse; error: string | null }
  | { kind: "author"; event: EventDetailResponse }
  | { kind: "attendee"; event: EventDetailResponse; ended: boolean }
  | { kind: "visitor"; event: EventDetailResponse; ended: boolean; isLoggedIn: boolean };

/** The views that show the event itself. */
export type EventContentView = Extract<EventViewState, { event: EventDetailResponse }>;

interface EventPageState {
  data: EventDetailResponse | null;
  loading: boolean;
  notFound: boolean;
  error: string | null;
  isStale: boolean;
  isLoggedIn: boolean;
  /** The URL's owner slug; the author's slug replaces any other. */
  slug: string;
  /** The current query string, kept across the redirect. */
  search: string;
}

/** The one screen the event page shows. A 404 always wins (the event was
 * deleted); a slug other than the author's is replaced by theirs (on their
 * host); stale data is shown read-only; otherwise a failed refresh keeps the
 * event already on screen. */
export function resolveEventView({
  data,
  loading,
  notFound,
  error,
  isStale,
  isLoggedIn,
  slug,
  search,
}: EventPageState): EventViewState {
  if (notFound) return { kind: "notFound" };
  if (data) {
    if (data.author_slug !== slug) return { kind: "redirect", to: eventPath(data.author_slug, data.id) + search };
    if (isStale) return { kind: "refreshing", event: data, error };
    if (data.is_author) return { kind: "author", event: data };
    if (data.is_attending) return { kind: "attendee", event: data, ended: data.has_ended };
    return { kind: "visitor", event: data, ended: data.has_ended, isLoggedIn };
  }
  if (error) return { kind: "error", message: error };
  if (loading) return { kind: "loading" };
  return { kind: "notFound" };
}
