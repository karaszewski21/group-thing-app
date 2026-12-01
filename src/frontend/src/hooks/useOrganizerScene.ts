import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { extractProblemMessage } from "../api/problem";
import {
  getOrganizerScene,
  restoreOrganizerScene,
  type OrganizerSceneResponse,
  type SceneTarget,
} from "../api/scenes";
import { useAppData } from "../features/panel/appDataStore";
import { invalidateSceneQueries } from "../features/scenes/invalidateSceneQueries";
import { ORGANIZER_SCENE_KEY } from "./organizerSceneKey";

interface UseOrganizerSceneResult {
  data: OrganizerSceneResponse | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  /** Drops the custom scene back to its template; rejects with the server's message. */
  restore: () => Promise<void>;
}

/** The group's or term's own scene, for its active organizer on an edit
 * screen (`enabled` false skips the read). Panel-only: the restore reloads
 * the panel data. */
export function useOrganizerScene(target: SceneTarget, id: string, enabled: boolean): UseOrganizerSceneResult {
  const queryClient = useQueryClient();
  const { load } = useAppData();
  const query = useQuery({
    queryKey: [ORGANIZER_SCENE_KEY, target, id],
    queryFn: () => getOrganizerScene(target, id),
    enabled,
  });
  const { refetch: queryRefetch } = query;

  const refetch = useCallback(async () => {
    await queryRefetch();
  }, [queryRefetch]);

  const restore = useCallback(async () => {
    try {
      await restoreOrganizerScene(target, id);
    } catch (err) {
      throw new Error(extractProblemMessage(err));
    }
    await invalidateSceneQueries(queryClient, load);
  }, [target, id, queryClient, load]);

  return {
    data: query.data ?? null,
    loading: query.isPending,
    error: query.error ? extractProblemMessage(query.error) : null,
    refetch,
    restore,
  };
}
