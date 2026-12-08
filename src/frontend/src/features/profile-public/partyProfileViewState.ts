import type { PartyProfileResponse } from "../../api/ownerItems";

export const PARTY_PROFILE_LOAD_ERROR = "Nie udało się wczytać profilu.";

/** The one screen `/:partyId` shows. `notFound` and `error` are handed to
 * the route's `not-found.tsx` and `error.tsx`; `redirect` sends a visitor
 * to the Organization the person owns. */
export type PartyProfileView =
  | { kind: "loading" }
  | { kind: "redirect"; to: string }
  /** `hasTerms`: a public term or event is coming up; `hasItems`: anything
   * is listed to give away or swap. The empty boxes follow from these. */
  | { kind: "content"; profile: PartyProfileResponse; hasTerms: boolean; hasItems: boolean }
  | { kind: "notFound" }
  | { kind: "error"; message: string };

interface PartyProfilePageState {
  data: PartyProfileResponse | null;
  loading: boolean;
  notFound: boolean;
  error: string | null;
  /** The current query string, kept across the redirect. */
  search: string;
}

/** First match wins: a 404 (nothing public), the loaded profile (a failed
 * refresh keeps it on screen), then a failed first read and loading. Visitors
 * of a person who owns an Organization are redirected to it; the owner keeps
 * their own profile and its editor. */
export function resolvePartyProfileView({
  data,
  loading,
  notFound,
  error,
  search,
}: PartyProfilePageState): PartyProfileView {
  if (notFound) return { kind: "notFound" };
  if (data) {
    if (data.organization && !data.is_me) return { kind: "redirect", to: `/${data.organization.slug}${search}` };
    return {
      kind: "content",
      profile: data,
      hasTerms: data.nearest !== null,
      hasItems: data.counts.GIFT + data.counts.SWAP > 0,
    };
  }
  if (error) return { kind: "error", message: PARTY_PROFILE_LOAD_ERROR };
  if (loading) return { kind: "loading" };
  return { kind: "notFound" };
}
