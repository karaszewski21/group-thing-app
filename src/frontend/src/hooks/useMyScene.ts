import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { ApiError } from "../api/client";
import { extractProblemMessage } from "../api/problem";
import { getMyScene, type MySceneResponse } from "../api/scenes";
import { MY_SCENES_KEY } from "./myScenesKey";

interface UseMySceneResult {
  data: MySceneResponse | null;
  /** No data yet for a known id. */
  loading: boolean;
  /** The server answered 404: missing, a system scene or someone else's. */
  notFound: boolean;
  /** Any other load error, with the server's message. */
  error: string | null;
  refetch: () => Promise<void>;
}

/** One of the caller's own scenes; reads nothing while `id` is `null`. */
export function useMyScene(id: string | null): UseMySceneResult {
  const query = useQuery({
    queryKey: [MY_SCENES_KEY, id],
    queryFn: () => getMyScene(id!),
    enabled: id !== null,
  });
  const { refetch: queryRefetch } = query;

  const refetch = useCallback(async () => {
    await queryRefetch();
  }, [queryRefetch]);

  const notFound = query.error instanceof ApiError && query.error.status === 404;
  return {
    data: query.data ?? null,
    loading: id !== null && query.isPending,
    notFound,
    error: query.error && !notFound ? extractProblemMessage(query.error) : null,
    refetch,
  };
}
