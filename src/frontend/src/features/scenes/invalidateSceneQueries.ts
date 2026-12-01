import type { QueryClient } from "@tanstack/react-query";
import { GROUP_KEY } from "../../hooks/useGroupDetails";
import { GROUP_TERMS_KEY } from "../../hooks/useNearestGroupTerm";
import { ORGANIZATION_GROUP_TERMS_KEY } from "../../hooks/useOrganizationGroupTerms";
import { ORGANIZER_SCENE_KEY } from "../../hooks/organizerSceneKey";
import { SEARCH_KEY } from "../../hooks/useSearch";
import { TERM_KEY } from "../../hooks/useTerm";
import { GROUP_ACCESS_KEY } from "../../hooks/useTermAccess";

/** Every query whose data shows a group's or a term's scene. */
const SCENE_QUERY_PREFIXES = [
  ORGANIZER_SCENE_KEY,
  TERM_KEY,
  GROUP_ACCESS_KEY,
  GROUP_TERMS_KEY,
  ORGANIZATION_GROUP_TERMS_KEY,
  GROUP_KEY,
  SEARCH_KEY,
];

/** Refreshes everything that shows a scene after the organizer changed one
 * (the editor closed, a restore): the scene-bearing queries, then the panel
 * data with a silent `load`. */
export async function invalidateSceneQueries(
  queryClient: QueryClient,
  load: (options?: { silent?: boolean }) => Promise<void>,
): Promise<void> {
  await Promise.all(SCENE_QUERY_PREFIXES.map((prefix) => queryClient.invalidateQueries({ queryKey: [prefix] })));
  await load({ silent: true });
}
