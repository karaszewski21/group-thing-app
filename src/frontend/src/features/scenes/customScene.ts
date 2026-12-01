import type { OrganizerSceneResponse, SceneTemplateListResponse } from "../../api/scenes";

/** The name of a custom scene without a template. */
export const OWN_SCENE_NAME = "własna scena";

/** The owner has its own layout or an own image; an inheriting term never has. */
export function isCustomScene(scene: OrganizerSceneResponse | null): scene is OrganizerSceneResponse {
  return (
    scene !== null &&
    !scene.inherits &&
    (scene.layout_customized || scene.background !== null || scene.avatar !== null)
  );
}

/** A template change replaces this owner's own layout (R6.1, R6.2). */
export function replacesOwnLayout(scene: OrganizerSceneResponse | null): boolean {
  return scene !== null && !scene.inherits && scene.layout_customized;
}

/** The name of a picked template; `null` is the admin default. */
export function templateNameFor(list: SceneTemplateListResponse, id: string | null): string {
  const scene = list.templates.find((t) => t.id === (id ?? list.default_template_id));
  return scene?.name ?? OWN_SCENE_NAME;
}

export function templateChangeBody(templateName: string): string {
  return `Twoje ustawienie miejsc zostanie zastąpione układem szablonu „${templateName}”. Własne tło i awatar zostają.`;
}
