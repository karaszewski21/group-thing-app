import type { OrganizationGroupsResponse, PublicOrganizationResponse } from "../../api/organizations";
import { organizationGroupsPath } from "../../routing/paths";

export const ORGANIZATION_GROUPS_LOAD_ERROR = "Nie udało się wczytać grup.";

/** The one screen `/:slug/groups` shows. `notFound` and `error` are handed
 * to the route's `not-found.tsx` and `error.tsx`. */
export type OrganizationGroupsView =
  | { kind: "loading" }
  | { kind: "redirect"; to: string }
  | { kind: "content"; organization: PublicOrganizationResponse | null; page: OrganizationGroupsResponse }
  | { kind: "notFound" }
  | { kind: "error"; message: string };

interface Read<T> {
  data: T | null;
  loading: boolean;
  notFound: boolean;
  error: string | null;
}

/** First match wins: a 404 of either read, a party URL whose owner has an
 * Organization (to its groups, keeping the query), both loaded (a failed
 * refresh keeps them on screen), then a failed first read, else loading. */
export function resolveOrganizationGroupsView({
  organization,
  groups,
  search,
}: {
  /** The Organization read for an Organization slug; `null` for a party id. */
  organization: Read<PublicOrganizationResponse> | null;
  groups: Read<OrganizationGroupsResponse>;
  search: string;
}): OrganizationGroupsView {
  if (organization?.notFound || groups.notFound) return { kind: "notFound" };
  const ownerSlug = groups.data?.owner.slug ?? null;
  if (organization === null && ownerSlug !== null) {
    return { kind: "redirect", to: organizationGroupsPath(ownerSlug) + search };
  }
  if (groups.data && (organization === null || organization.data)) {
    return { kind: "content", organization: organization?.data ?? null, page: groups.data };
  }
  if (organization?.error || groups.error) return { kind: "error", message: ORGANIZATION_GROUPS_LOAD_ERROR };
  return { kind: "loading" };
}
