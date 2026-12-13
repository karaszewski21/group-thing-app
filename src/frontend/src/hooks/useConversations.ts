import { useInfiniteQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { chatErrorMessage, getConversations, type InboxRow, type InboxView } from "../api/conversations";
import { useAuth } from "../auth/AuthContext";

export const CONVERSATIONS_KEY = ["conversations"] as const;

/** Same cadence as the unread badge, so an open inbox shows what it counts. */
const INBOX_POLL_MS = 20_000;

const NO_CONVERSATIONS: InboxRow[] = [];

interface UseConversationsResult {
  /** Every loaded page, flattened. */
  data: InboxRow[];
  /** The archive setting from the server, `null` until the first page loads. */
  archiveAfterDays: number | null;
  hasMore: boolean;
  loadMore: () => Promise<void>;
  loadingMore: boolean;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

/** One inbox view (active or archived): conversations with at least one
 * message, newest activity first, 20 per page. Polls every 20 s, only while
 * the tab is visible and only while just the first page is loaded: an
 * infinite query refetches every loaded page, so after „Wczytaj więcej” the
 * list stops polling until a write invalidates it or the page remounts. */
export function useConversations(view: InboxView): UseConversationsResult {
  const { token, username } = useAuth();
  const query = useInfiniteQuery({
    queryKey: [...CONVERSATIONS_KEY, username, view],
    queryFn: ({ pageParam }) => getConversations(view, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    enabled: token !== null,
    refetchInterval: (query) => ((query.state.data?.pages.length ?? 0) > 1 ? false : INBOX_POLL_MS),
    refetchIntervalInBackground: false,
  });
  const { refetch: queryRefetch, fetchNextPage } = query;
  const refetch = useCallback(async () => {
    await queryRefetch();
  }, [queryRefetch]);
  const loadMore = useCallback(async () => {
    await fetchNextPage();
  }, [fetchNextPage]);

  const data = useMemo(
    () => (query.data ? query.data.pages.flatMap((page) => page.items) : NO_CONVERSATIONS),
    [query.data],
  );
  return {
    data,
    archiveAfterDays: query.data?.pages[0]?.archive_after_days ?? null,
    hasMore: query.hasNextPage,
    loadMore,
    loadingMore: query.isFetchingNextPage,
    loading: query.isPending,
    error: query.error ? chatErrorMessage(query.error, "Nie udało się wczytać wiadomości") : null,
    refetch,
  };
}
