import type { BackgroundFit, SceneLayout } from "../features/scenes/sceneLayout";
import { api } from "./client";
import type { OwnerMedia } from "./media";

export type { BackgroundFit, SceneLayout };

export type SceneCategory = "BASIC" | "SPORT" | "PARTY" | "SCHOOL" | "PUBLIC" | "HOLIDAYS" | "TRIP";

export interface SceneBackgroundResponse {
  url: string;
  thumb_url: string;
}

/** The tile image: the uploaded avatar (`fit` null), else the background with its fit. */
export interface SceneAvatarResponse {
  url: string;
  thumb_url: string;
  fit: BackgroundFit | null;
}

/** A resolved scene as embedded in groups and terms, or a template as listed
 * publicly. `id`, `name` and `category` are null only for a custom scene
 * without a template; `background_dim` (0–60) applies to an own background. */
export interface SceneResponse {
  id: string | null;
  name: string | null;
  category: SceneCategory | null;
  organizer_role: string | null;
  layout: SceneLayout;
  background: SceneBackgroundResponse | null;
  background_fit: BackgroundFit | null;
  avatar: SceneAvatarResponse | null;
  dark: boolean;
  is_published: boolean;
  background_dim: number;
  /** A custom layout, or an own image shown. */
  customized: boolean;
}

export type SceneTarget = "group" | "term";

/** `GET /api/{groups|terms}/{id}/scene`: the organizer's editable scene state. */
export interface OrganizerSceneResponse {
  target: SceneTarget;
  /** A term that does not own its scene: the group's scene is shown. */
  inherits: boolean;
  /** The effective template alone, without custom data. */
  template: SceneResponse | null;
  layout: SceneLayout | null;
  layout_customized: boolean;
  background: OwnerMedia | null;
  avatar: OwnerMedia | null;
  background_fit: BackgroundFit | null;
  background_dim: number;
  /** The target row's change token; null before the first write. */
  scene_updated_at: string | null;
  /** The target row's own template id; null on a term that inherits its group's template. */
  own_template_id: string | null;
}

/** The published templates; `default_template_id` is the admin default, if any. */
export interface SceneTemplateListResponse {
  templates: SceneResponse[];
  default_template_id: string | null;
}

/** The admin's system meeting avatar, shown on tiles without a scene. */
export interface MeetingAvatarResponse {
  url: string;
  thumb_url: string;
}

export function getSceneTemplates(): Promise<SceneTemplateListResponse> {
  return api.get("/public/scene-templates");
}

/** `null` when no avatar is uploaded (the server answers a JSON `null`). */
export async function getMeetingAvatar(): Promise<MeetingAvatarResponse | null> {
  return (await api.get<MeetingAvatarResponse | null>("/public/settings/meeting-avatar")) ?? null;
}

function organizerScenePath(target: SceneTarget, id: string): string {
  return `/${target === "group" ? "groups" : "terms"}/${encodeURIComponent(id)}/scene`;
}

export function getOrganizerScene(target: SceneTarget, id: string): Promise<OrganizerSceneResponse> {
  return api.get(organizerScenePath(target, id));
}

/** „Przywróć szablon”: clears the custom layout, crop, dim and own images. */
export function restoreOrganizerScene(target: SceneTarget, id: string): Promise<OrganizerSceneResponse> {
  return api.delete(`${organizerScenePath(target, id)}/custom`);
}
