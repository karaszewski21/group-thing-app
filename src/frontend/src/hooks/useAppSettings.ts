import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import {
  deleteMeetingAvatar as deleteMeetingAvatarRequest,
  getAppSettings,
  updateAppSettings,
  uploadMeetingAvatar as uploadMeetingAvatarRequest,
  type AppSettingsResponse,
  type AppSettingsUpdateRequest,
} from "../api/settings";
import { extractProblemMessage } from "../api/problem";
import { MEETING_AVATAR_KEY } from "./useMeetingAvatar";

/** Query-key prefix of every app settings read. */
export const APP_SETTINGS_KEY = "app-settings";
const APP_SETTINGS_QUERY_KEY = [APP_SETTINGS_KEY] as const;

interface UseAppSettingsResult {
  data: AppSettingsResponse | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  /** Saves the settings; rejects with the server's message (e.g. the 409 on a stale `updated_at`). */
  update: (request: AppSettingsUpdateRequest) => Promise<AppSettingsResponse>;
  /** Replaces the system meeting avatar; rejects with the server's message. */
  uploadMeetingAvatar: (file: File) => Promise<AppSettingsResponse>;
  /** Removes the system meeting avatar; rejects with the server's message. */
  deleteMeetingAvatar: () => Promise<AppSettingsResponse>;
}

/** The admin app settings (ADMIN only), their save and the meeting avatar writes. */
export function useAppSettings(): UseAppSettingsResult {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: APP_SETTINGS_QUERY_KEY, queryFn: getAppSettings });
  const { refetch: queryRefetch } = query;

  const refetch = useCallback(async () => {
    await queryRefetch();
  }, [queryRefetch]);

  const update = useCallback(
    async (request: AppSettingsUpdateRequest) => {
      let saved: AppSettingsResponse;
      try {
        saved = await updateAppSettings(request);
      } catch (err) {
        throw new Error(extractProblemMessage(err));
      }
      await queryClient.invalidateQueries({ queryKey: [APP_SETTINGS_KEY] });
      return saved;
    },
    [queryClient],
  );

  const writeAvatar = useCallback(
    async (write: () => Promise<AppSettingsResponse>) => {
      let saved: AppSettingsResponse;
      try {
        saved = await write();
      } catch (err) {
        throw new Error(extractProblemMessage(err));
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [APP_SETTINGS_KEY] }),
        queryClient.invalidateQueries({ queryKey: [MEETING_AVATAR_KEY] }),
      ]);
      return saved;
    },
    [queryClient],
  );

  const uploadMeetingAvatar = useCallback(
    (file: File) => writeAvatar(() => uploadMeetingAvatarRequest(file)),
    [writeAvatar],
  );
  const deleteMeetingAvatar = useCallback(() => writeAvatar(deleteMeetingAvatarRequest), [writeAvatar]);

  return {
    data: query.data ?? null,
    loading: query.isPending,
    error: query.error ? extractProblemMessage(query.error) : null,
    refetch,
    update,
    uploadMeetingAvatar,
    deleteMeetingAvatar,
  };
}
