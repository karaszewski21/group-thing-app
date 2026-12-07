import type { OrganizationGroupsResponse, PublicOrganizationResponse } from "../../api/organizations";

export const ORGANIZATION_GROUPS_LOAD_ERROR = "Nie udało się wczytać grup.";

/** The one screen `/:slug/groups` shows. `notFound` and `error` are handed
 * to the route's `not-found.tsx` and `error.tsx`. */
export type OrganizationGroupsView =
  | { kind: "loading" }
  | { kind: "content"; organization: PublicOrganizationResponse; page: OrganizationGroupsResponse }
  | { kind: "notFound" }
  | { kind: "error"; message: string };

interface Read<T> {
  data: T | null;
  loading: boolean;
  notFound: boolean;
  error: string | null;
}

/** First match wins: a 404 of either read, both loaded (a failed refresh
 * keeps them on screen), then a failed first read, else loading. */
export function resolveOrganizationGroupsView({
  organization,
  groups,
}: {
  organization: Read<PublicOrganizationResponse>;
  groups: Read<OrganizationGroupsResponse>;
}): OrganizationGroupsView {
  if (organization.notFound || groups.notFound) return { kind: "notFound" };
  if (organization.data && groups.data) {
    return { kind: "content", organization: organization.data, page: groups.data };
  }
  if (organization.error || groups.error) return { kind: "error", message: ORGANIZATION_GROUPS_LOAD_ERROR };
  return { kind: "loading" };
}
