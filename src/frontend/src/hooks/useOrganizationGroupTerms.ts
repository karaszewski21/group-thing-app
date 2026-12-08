import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import {
  getOrganizationGroupTerms,
  getPartyGroupTerms,
  type OrganizationGroupTermsResponse,
} from "../api/organizations";
import { extractProblemMessage, hasStatus } from "../api/problem";
import type { OwnerRef } from "./useOwnerItems";

export const ORGANIZATION_GROUP_TERMS_KEY = "organizationGroupTerms";

interface UseOrganizationGroupTermsResult {
  data: OrganizationGroupTermsResponse | null;
  loading: boolean;
  notFound: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

/** One public group of the owner with its upcoming terms, behind
 * `/:slug/group/:groupId/terms` (an Organization or, by party id, a person).
 * Not personalised, so the viewer is not in the key. */
export function useOrganizationGroupTerms(owner: OwnerRef, groupId: string): UseOrganizationGroupTermsResult {
  const query = useQuery({
    queryKey: [ORGANIZATION_GROUP_TERMS_KEY, owner, groupId],
    queryFn: () =>
      owner.kind === "organization"
        ? getOrganizationGroupTerms(owner.slug, groupId)
        : getPartyGroupTerms(owner.partyId, groupId),
  });
  const { refetch: refetchQuery } = query;
  const refetch = useCallback(async () => {
    await refetchQuery();
  }, [refetchQuery]);

  // A malformed group id is a 400, and just as missing.
  const notFound = hasStatus(query.error, 404) || hasStatus(query.error, 400);
  return {
    data: query.data ?? null,
    loading: query.isPending,
    notFound,
    error: query.error && !notFound ? extractProblemMessage(query.error) : null,
    refetch,
  };
}
