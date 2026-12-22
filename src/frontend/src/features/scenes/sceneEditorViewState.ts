import type { MySceneResponse } from "../../api/scenes";
import type { ResolvedExtensionPoint } from "../../plugins/resolveExtensionPoints";

export type SceneEditorView =
  | { kind: "loading" }
  | { kind: "notFound" }
  | { kind: "error"; message: string }
  | { kind: "blocked"; scene: MySceneResponse }
  | { kind: "limit" }
  | { kind: "noEditor" }
  | { kind: "editor"; point: ResolvedExtensionPoint };

export interface SceneEditorInputs {
  /** The first `scene.editor` extension point, once the plugins are read. */
  point: ResolvedExtensionPoint | null;
  pluginsLoading: boolean;
  /** The scene the page edits: from the route, or adopted from the plugin. */
  sceneId: string | null;
  /** `sceneId` came from the plugin's `/mine/<id>` on a page opened at `/scenes/new`. */
  adopted: boolean;
  scene: MySceneResponse | null;
  notFound: boolean;
  /** A load error other than 404. */
  error: string | null;
  /** For a new scene: whether the own-scene limit still has room, `"loading"`
   * until known. Settled as `"free"` once the frame is up, because the draft
   * it creates may itself use up the limit. */
  room: "loading" | "free" | "full";
  /** The scene was deleted here; the page is leaving. */
  deleted: boolean;
}

/** Which screen the scene editor page shows. The editor stays up for a new
 * scene and for an id adopted from the plugin whatever its query is doing,
 * so the frame (and its one draft) is never remounted; only a loaded
 * blocked scene or a 404 replaces it. A deleted scene never reads as 404. */
export function resolveSceneEditorView(inputs: SceneEditorInputs): SceneEditorView {
  const { point, pluginsLoading, sceneId, adopted, scene, notFound, error, room, deleted } = inputs;
  if (deleted) return { kind: "loading" };
  if (notFound) return { kind: "notFound" };
  if (scene?.blocked) return { kind: "blocked", scene };
  if (sceneId === null && room === "full") return { kind: "limit" };
  if (sceneId === null && room === "loading") return { kind: "loading" };
  if (!point) return pluginsLoading ? { kind: "loading" } : { kind: "noEditor" };
  if (sceneId === null || adopted || scene) return { kind: "editor", point };
  if (error) return { kind: "error", message: error };
  return { kind: "loading" };
}
