import type { PaymentStatus, PublicCircleResponse } from "../../api/groups";
import type { TermAccessState } from "../../hooks/useTermAccess";
import { organizerTermPath } from "../organization-public/organizerHelpers";

export const TERM_LOAD_ERROR = "Nie udało się wczytać zajęć.";

/** The one screen the term page shows, derived from the `/access` state:
 * - `loading`: first load, or a private gate resolved for another token
 *   while the current token's answer is pending.
 * - `redirect`: the URL's slug is not the organizer's, so their URL (on
 *   their host) replaces it, query kept; a group without an organizer slug
 *   stays where it is.
 * - `notFound`: no such circle / term (both are the same 404), handed to the
 *   route's `not-found.tsx`.
 * - `error`: the first load failed otherwise, handed to the route's `error.tsx`.
 * - `content`: the caller may see the term (PUBLIC group, member, organizer).
 * - `loginRequired`: PRIVATE group, anonymous visitor.
 * - `enterCode`: PRIVATE group, logged-in non-member.
 * - `refreshFailed`: the gate was resolved for another token and the fetch
 *   for the current one failed, so only a retry is offered.
 * The `content` flags come from the server: `isAttending` (an active
 * attendance — a withdrawn viewer is not attending) picks the sign-up or the
 * payment footer, `paymentStatus` is the viewer's own payment (`null` without
 * an attendance record), `viewerPartyId` is the caller's own party (`null`
 * when anonymous) so the scene seats their sign-up, the others gate the chat
 * buttons. */
export type TermViewState =
  | { kind: "loading" }
  | { kind: "redirect"; to: string }
  | { kind: "notFound" }
  | { kind: "error" }
  | {
      kind: "content";
      group: PublicCircleResponse;
      isAttending: boolean;
      isOrganizer: boolean;
      isMember: boolean;
      isActiveAttendee: boolean;
      paymentStatus: PaymentStatus | null;
      viewerPartyId: string | null;
    }
  | { kind: "loginRequired"; group: PublicCircleResponse; refreshError: string | null }
  | { kind: "enterCode"; group: PublicCircleResponse; refreshError: string | null }
  | { kind: "refreshFailed"; group: PublicCircleResponse };

export type TermContentView = Extract<TermViewState, { kind: "content" }>;
export type PrivateViewState = Extract<TermViewState, { kind: "loginRequired" | "enterCode" | "refreshFailed" }>;

/** The page's URL: its params and query string. */
export interface TermRoute {
  slug: string;
  groupId: string;
  termId: string;
  search: string;
}

/** `forToken` is the token the data was fetched with — not whether one exists
 * now — so data fetched anonymously never offers the code entry. */
export function resolveTermView(state: TermAccessState, isStale: boolean, route: TermRoute): TermViewState {
  if (state.status === "loading") return { kind: "loading" };
  if (state.status === "error") return { kind: state.notFound ? "notFound" : "error" };

  const { group, access } = state.data;
  if (group.organizer_slug !== null && group.organizer_slug !== route.slug) {
    return { kind: "redirect", to: organizerTermPath(group.organizer_slug, route.groupId, route.termId) + route.search };
  }
  if (access.can_view_content) {
    return {
      kind: "content",
      group,
      isAttending: access.is_attending,
      isOrganizer: access.is_organizer,
      isMember: access.is_member,
      isActiveAttendee: access.is_active_attendee,
      paymentStatus: access.payment_status,
      viewerPartyId: access.viewer_party_id,
    };
  }
  if (isStale) return state.refreshError === null ? { kind: "loading" } : { kind: "refreshFailed", group };
  const refreshError = state.refreshError;
  return state.forToken === null
    ? { kind: "loginRequired", group, refreshError }
    : { kind: "enterCode", group, refreshError };
}
