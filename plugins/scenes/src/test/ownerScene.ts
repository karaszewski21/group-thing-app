import { defaultLayout } from "../../../../src/frontend/src/features/scenes/sceneLayout.ts";
import type { ModerationStatus, OrganizerScene, OwnerMedia, OwnerSceneTemplate } from "../domain";

export type HostResponse = { status: number; headers: Record<string, string>; body: string };

export function reply(status: number, body: unknown): HostResponse {
  return { status, headers: {}, body: JSON.stringify(body) };
}

export function ownerMedia(status: ModerationStatus, name = "bg"): OwnerMedia {
  return {
    id: `${name}-id`,
    kind: name === "av" ? "SCENE_AVATAR" : "SCENE_BACKGROUND",
    status,
    url: `https://cdn/${name}/w1600.webp`,
    thumb_url: `https://cdn/${name}/w400.webp`,
    sort_order: 0,
  };
}

export function sceneTemplate(overrides: Partial<OwnerSceneTemplate> = {}): OwnerSceneTemplate {
  return {
    id: "tpl-1",
    name: "Boisko",
    organizer_role: null,
    layout: defaultLayout(),
    background: { url: "https://cdn/tpl/w1600.webp", thumb_url: "https://cdn/tpl/w400.webp" },
    background_fit: null,
    avatar: null,
    dark: false,
    ...overrides,
  };
}

export function ownerScene(overrides: Partial<OrganizerScene> = {}): OrganizerScene {
  const template = overrides.template === undefined ? sceneTemplate() : overrides.template;
  return {
    target: "group",
    inherits: false,
    template,
    layout: defaultLayout(),
    layout_customized: false,
    background: null,
    avatar: null,
    background_fit: null,
    background_dim: 30,
    scene_updated_at: null,
    own_template_id: template?.id ?? null,
    ...overrides,
  };
}

/** The host's `scene.editor` context for one group or term. */
export function setSceneContext(target: "group" | "term", id: string) {
  window.PluginSDK.thisPlugin.getContext = () => ({
    extensionPoint: "scene.editor",
    pluginId: "scenes",
    pluginName: "Sceny",
    hostOrigin: "",
    target,
    id,
  });
}
