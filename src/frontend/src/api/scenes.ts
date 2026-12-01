import type { BackgroundFit, SceneLayout } from "../features/scenes/sceneLayout";
import { api } from "./client";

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

/** A scene template as embedded in groups and terms and listed publicly. */
export interface SceneResponse {
  id: string;
  name: string;
  category: SceneCategory;
  organizer_role: string | null;
  layout: SceneLayout;
  background: SceneBackgroundResponse | null;
  background_fit: BackgroundFit | null;
  avatar: SceneAvatarResponse | null;
  dark: boolean;
  is_published: boolean;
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
