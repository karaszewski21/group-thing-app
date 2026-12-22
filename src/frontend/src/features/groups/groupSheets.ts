import type { UpdateGroupRequest } from "../../api/groups";
import type { PickedLocationState, PickedSceneState } from "../../utils/appHelpers";

/** The settings changed in place on the group page, each in its own sheet. */
export type GroupSheet = "scene" | "text" | "place" | "capacity" | "entry" | "visibility";

/** One sheet's change; the page adds the required name. */
export type GroupPatch = Partial<UpdateGroupRequest>;

/** The picker names that „Utwórz scenę” and „+ Nowe miejsce” come back with. */
export const SCENE_PICKER = "group-page-scene";
export const PLACE_PICKER = "group-page-place";

export type GroupPageReturn = Partial<PickedSceneState & PickedLocationState>;

/** The sheet to reopen after a trip to the scene editor or the new place, with what was created there. */
export function returnedSheet(state: GroupPageReturn | null): { sheet: GroupSheet; returned: string | null } | null {
  if (state?.pickedScene?.picker === SCENE_PICKER) return { sheet: "scene", returned: state.pickedScene.sceneId };
  if (state?.pickedLocation?.picker === PLACE_PICKER) {
    return { sheet: "place", returned: state.pickedLocation.locationId };
  }
  return null;
}
