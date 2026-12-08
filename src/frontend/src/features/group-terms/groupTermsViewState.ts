import type { OrganizationGroupTermsResponse, PublicOrganizationResponse } from "../../api/organizations";
import { groupTermsPath } from "../../routing/paths";

export const GROUP_TERMS_LOAD_ERROR = "Nie udało się wczytać terminów grupy.";

/** The one screen `/:slug/group/:groupId/terms` shows. `notFound` and
 * `error` are handed to the route's `not-found.tsx` and `error.tsx`. */
export type GroupTermsView =
  | { kind: "loading" }
  | { kind: "redirect"; to: string }
  | { kind: "content"; organization: PublicOrganizationResponse | null; page: OrganizationGroupTermsResponse }
  | { kind: "notFound" }
  | { kind: "error"; message: string };

interface Read<T> {
  data: T | null;
  loading: boolean;
  notFound: boolean;
  error: string | null;
}

/** First match wins: a 404 of either read, a party URL whose owner has an
 * Organization (to its group page, keeping the query), both loaded (a failed
 * refresh keeps them on screen), then a failed first read, else loading. */
export function resolveGroupTermsView({
  organization,
  group,
  groupId,
  search,
}: {
  /** The Organization read for an Organization slug; `null` for a party id. */
  organization: Read<PublicOrganizationResponse> | null;
  group: Read<OrganizationGroupTermsResponse>;
  groupId: string;
  search: string;
}): GroupTermsView {
  if (organization?.notFound || group.notFound) return { kind: "notFound" };
  const ownerSlug = group.data?.owner.slug ?? null;
  if (organization === null && ownerSlug !== null) {
    return { kind: "redirect", to: groupTermsPath(ownerSlug, groupId) + search };
  }
  if (group.data && (organization === null || organization.data)) {
    return { kind: "content", organization: organization?.data ?? null, page: group.data };
  }
  if (organization?.error || group.error) return { kind: "error", message: GROUP_TERMS_LOAD_ERROR };
  return { kind: "loading" };
}
