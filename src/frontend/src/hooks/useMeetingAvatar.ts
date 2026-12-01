import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { extractProblemMessage } from "../api/problem";
import { getMeetingAvatar, type MeetingAvatarResponse } from "../api/scenes";

/** Query-key prefix of the system meeting avatar; its admin writes invalidate it. */
export const MEETING_AVATAR_KEY = "meeting-avatar";
const MEETING_AVATAR_QUERY_KEY = [MEETING_AVATAR_KEY] as const;
// Documented staleTime exception: every scene-less tile on a page asks for
// the same rarely changed image, so it is read once per 5 minutes.
const MEETING_AVATAR_STALE_TIME_MS = 5 * 60_000;

interface UseMeetingAvatarResult {
  data: MeetingAvatarResponse | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

/** The admin's system meeting avatar, or `null` when none is uploaded.
 * `enabled` false skips the read (a tile that has its own avatar). */
export function useMeetingAvatar(enabled = true): UseMeetingAvatarResult {
  const query = useQuery({
    queryKey: MEETING_AVATAR_QUERY_KEY,
    queryFn: getMeetingAvatar,
    staleTime: MEETING_AVATAR_STALE_TIME_MS,
    enabled,
  });
  const { refetch: queryRefetch } = query;

  const refetch = useCallback(async () => {
    await queryRefetch();
  }, [queryRefetch]);

  return {
    data: query.data ?? null,
    loading: query.isPending,
    error: query.error ? extractProblemMessage(query.error) : null,
    refetch,
  };
}
