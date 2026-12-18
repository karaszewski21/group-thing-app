import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { extractProblemMessage } from "../api/problem";
import {
  deleteUserScene,
  getAdminUserScenes,
  setUserSceneBlocked,
  type AdminUserScenePage,
  type AdminUserSceneResponse,
} from "../api/scenes";

const ADMIN_USER_SCENES_KEY = "admin-user-scenes";
const NO_PAGE: AdminUserScenePage = {
  items: [],
  total: 0,
  page: 1,
  size: 0,
  counts: { all: 0, active: 0, blocked: 0 },
};

interface UseAdminUserScenesResult {
  data: AdminUserScenePage;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  /** Blocks or unblocks a user scene; rejects with the server's message. */
  setBlocked: (id: string, blocked: boolean) => Promise<AdminUserSceneResponse>;
  /** Deletes a user scene; rejects with the server's message. */
  remove: (id: string) => Promise<void>;
}

/** One page of user scenes, newest first; `blocked` null means all. The
 * previous page stays shown while the next one loads. A block change or a
 * delete refreshes every filter and page, since the scene moves between them. */
export function useAdminUserScenes(blocked: boolean | null, page: number): UseAdminUserScenesResult {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: [ADMIN_USER_SCENES_KEY, blocked, page],
    queryFn: () => getAdminUserScenes(blocked, page),
    placeholderData: keepPreviousData,
  });
  const { refetch: queryRefetch } = query;

  const refetch = useCallback(async () => {
    await queryRefetch();
  }, [queryRefetch]);

  const setBlocked = useCallback(
    async (id: string, value: boolean) => {
      let scene: AdminUserSceneResponse;
      try {
        scene = await setUserSceneBlocked(id, value);
      } catch (err) {
        throw new Error(extractProblemMessage(err));
      }
      await queryClient.invalidateQueries({ queryKey: [ADMIN_USER_SCENES_KEY] });
      return scene;
    },
    [queryClient],
  );

  const remove = useCallback(
    async (id: string) => {
      try {
        await deleteUserScene(id);
      } catch (err) {
        throw new Error(extractProblemMessage(err));
      }
      await queryClient.invalidateQueries({ queryKey: [ADMIN_USER_SCENES_KEY] });
    },
    [queryClient],
  );

  return {
    data: query.data ?? NO_PAGE,
    loading: query.isPending,
    error: query.error ? extractProblemMessage(query.error) : null,
    refetch,
    setBlocked,
    remove,
  };
}
