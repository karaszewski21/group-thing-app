import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { getOrganizationGroups, getPartyGroups, type OrganizationGroupsResponse } from "../api/organizations";
import { extractProblemMessage, hasStatus } from "../api/problem";
import type { OwnerRef } from "./useOwnerItems";

export const ORGANIZATION_GROUPS_KEY = "organizationGroups";

interface UseOrganizationGroupsResult {
  data: OrganizationGroupsResponse | null;
  loading: boolean;
  notFound: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

/** Every public group of the owner, behind `/:slug/groups` (an Organization)
 * or `/:partyId/groups` (a person). Not personalised, so the viewer is not
 * in the key. */
export function useOrganizationGroups(owner: OwnerRef): UseOrganizationGroupsResult {
  const query = useQuery({
    queryKey: [ORGANIZATION_GROUPS_KEY, owner],
    queryFn: () => (owner.kind === "organization" ? getOrganizationGroups(owner.slug) : getPartyGroups(owner.partyId)),
  });
  const { refetch: refetchQuery } = query;
  const refetch = useCallback(async () => {
    await refetchQuery();
  }, [refetchQuery]);

  const notFound = hasStatus(query.error, 404);
  return {
    data: query.data ?? null,
    loading: query.isPending,
    notFound,
    error: query.error && !notFound ? extractProblemMessage(query.error) : null,
    refetch,
  };
}
