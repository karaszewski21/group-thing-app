import type { QueryClient } from "@tanstack/react-query";
import { MY_SCENES_KEY } from "../../hooks/myScenesKey";
import { GROUP_KEY } from "../../hooks/useGroupDetails";
import { GROUP_TERMS_KEY } from "../../hooks/useNearestGroupTerm";
import { ORGANIZATION_GROUP_TERMS_KEY } from "../../hooks/useOrganizationGroupTerms";
import { ORGANIZATION_LAYOUT_KEY } from "../../hooks/useOrganizationLayout";
import { SEARCH_KEY } from "../../hooks/useSearch";
import { TERM_KEY } from "../../hooks/useTerm";
import { GROUP_ACCESS_KEY } from "../../hooks/useTermAccess";

/** The own scenes and every query whose data shows a group's or a term's scene. */
const SCENE_QUERY_PREFIXES = [
  MY_SCENES_KEY,
  TERM_KEY,
  GROUP_ACCESS_KEY,
  GROUP_TERMS_KEY,
  ORGANIZATION_GROUP_TERMS_KEY,
  ORGANIZATION_LAYOUT_KEY,
  GROUP_KEY,
  SEARCH_KEY,
];

/** Refreshes everything that shows a scene after an own scene changed or
 * was deleted: the scene-bearing queries, then the panel data with a silent `load`. */
export async function invalidateSceneQueries(
  queryClient: QueryClient,
  load: (options?: { silent?: boolean }) => Promise<void>,
): Promise<void> {
  await Promise.all(SCENE_QUERY_PREFIXES.map((prefix) => queryClient.invalidateQueries({ queryKey: [prefix] })));
  await load({ silent: true });
}
