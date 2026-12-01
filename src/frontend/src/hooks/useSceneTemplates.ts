import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { extractProblemMessage } from "../api/problem";
import { getSceneTemplates, type SceneTemplateListResponse } from "../api/scenes";

/** Query-key prefix of the public scene template list. */
export const SCENE_TEMPLATES_KEY = "scene-templates";
const SCENE_TEMPLATES_QUERY_KEY = [SCENE_TEMPLATES_KEY] as const;
const NO_TEMPLATES: SceneTemplateListResponse = { templates: [], default_template_id: null };

interface UseSceneTemplatesResult {
  data: SceneTemplateListResponse;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

/** The published scene templates and the admin default, for the pickers. */
export function useSceneTemplates(): UseSceneTemplatesResult {
  const query = useQuery({ queryKey: SCENE_TEMPLATES_QUERY_KEY, queryFn: getSceneTemplates });
  const { refetch: queryRefetch } = query;

  const refetch = useCallback(async () => {
    await queryRefetch();
  }, [queryRefetch]);

  return {
    data: query.data ?? NO_TEMPLATES,
    loading: query.isPending,
    error: query.error ? extractProblemMessage(query.error) : null,
    refetch,
  };
}
