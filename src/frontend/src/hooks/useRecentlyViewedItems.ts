import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { extractProblemMessage, hasStatus } from "../api/problem";
import { shouldRetry } from "../api/queryClient";
import { getItemsByIds } from "../api/recentlyViewed";
import type { ProductSearchResult } from "../api/search";

export const RECENTLY_VIEWED_KEY = "recently-viewed";

const NO_ITEMS: ProductSearchResult[] = [];

export interface UseRecentlyViewedItemsResult {
  data: ProductSearchResult[];
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

/** The recently viewed items still listed, in the order of `ids`. No ids asks
 * for nothing. `viewer` (the logged-in username, `null` for a guest) keys the
 * cache, so one account's items never show for another; the previous list
 * stays shown only while the same viewer's new list loads. */
export function useRecentlyViewedItems(
  ids: string[],
  viewer: string | null,
): UseRecentlyViewedItemsResult {
  const query = useQuery({
    queryKey: [RECENTLY_VIEWED_KEY, { ids, viewer }] as const,
    queryFn: () => getItemsByIds(ids),
    // A 503 is the backend's statement timeout: asking again reruns the same slow read.
    retry: (failureCount, error) => !hasStatus(error, 503) && shouldRetry(failureCount, error),
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1].viewer === viewer ? keepPreviousData(previous) : undefined,
    enabled: ids.length > 0,
  });
  const { refetch: refetchQuery } = query;
  const refetch = useCallback(async () => {
    await refetchQuery();
  }, [refetchQuery]);

  return {
    data: query.data ?? NO_ITEMS,
    loading: query.isPending,
    error: query.error ? extractProblemMessage(query.error) : null,
    refetch,
  };
}
