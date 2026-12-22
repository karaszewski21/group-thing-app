import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { extractProblemMessage } from "../api/problem";
import { deleteMyScene, getMyScenes, type MySceneListResponse } from "../api/scenes";
import { MY_SCENES_KEY } from "./myScenesKey";

const MY_SCENES_QUERY_KEY = [MY_SCENES_KEY] as const;
const NO_SCENES: MySceneListResponse = { scenes: [], max_scenes: 0 };

interface UseMyScenesResult {
  data: MySceneListResponse;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  /** Deletes an own scene; rejects with the server's message. */
  remove: (id: string) => Promise<void>;
}

/** The caller's own scenes with their usage, and the per-user limit; reads
 * nothing while not `enabled`. */
export function useMyScenes(enabled = true): UseMyScenesResult {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: MY_SCENES_QUERY_KEY, queryFn: getMyScenes, enabled });
  const { refetch: queryRefetch } = query;

  const refetch = useCallback(async () => {
    await queryRefetch();
  }, [queryRefetch]);

  const remove = useCallback(
    async (id: string) => {
      try {
        await deleteMyScene(id);
      } catch (err) {
        throw new Error(extractProblemMessage(err));
      }
      await queryClient.invalidateQueries({ queryKey: [MY_SCENES_KEY] });
    },
    [queryClient],
  );

  return {
    data: query.data ?? NO_SCENES,
    loading: enabled && query.isPending,
    error: query.error ? extractProblemMessage(query.error) : null,
    refetch,
    remove,
  };
}
