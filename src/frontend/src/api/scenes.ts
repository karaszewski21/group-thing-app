import type { BackgroundFit, SceneCategory, SceneLayout } from "../features/scenes/sceneLayout";
import { api } from "./client";
import { pageParams, type Page } from "./pagination";

export type { BackgroundFit, SceneCategory, SceneLayout };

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

/** A scene template as embedded in groups and terms and listed publicly;
 * `is_user_scene` marks a user's own scene, not a system template. */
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
  is_user_scene: boolean;
}

/** The published templates; `default_template_id` is the admin default, if any. */
export interface SceneTemplateListResponse {
  templates: SceneResponse[];
  default_template_id: string | null;
}

/** How many live groups and terms (past ones too) use a scene. */
export interface SceneUsage {
  groups: number;
  terms: number;
}

/** One of the caller's own scenes (`GET /api/scenes/{id}`): always
 * unpublished and `is_user_scene`. `updated_at` is the PUT token. */
export interface MySceneResponse extends SceneResponse {
  blocked: boolean;
  avatar_uploaded: boolean;
  usage: SceneUsage;
  created_at: string;
  updated_at: string;
}

/** `GET /api/scenes`: the caller's scenes and the per-user limit. */
export interface MySceneListResponse {
  scenes: MySceneResponse[];
  max_scenes: number;
}

/** A user scene in the admin list. */
export interface AdminUserSceneResponse {
  id: string;
  name: string;
  organizer_role: string | null;
  owner_party_id: string;
  owner_name: string;
  avatar: SceneAvatarResponse | null;
  usage: SceneUsage;
  blocked: boolean;
  created_at: string;
}

/** One page of the admin user-scene list, with the counts behind the filters. */
export interface AdminUserScenePage extends Page<AdminUserSceneResponse> {
  counts: { all: number; active: number; blocked: number };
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

export function getMyScenes(): Promise<MySceneListResponse> {
  return api.get("/scenes");
}

export function getMyScene(id: string): Promise<MySceneResponse> {
  return api.get(`/scenes/${encodeURIComponent(id)}`);
}

/** Deletes an own scene; groups and terms using it fall back to their group or default scene. */
export function deleteMyScene(id: string): Promise<void> {
  return api.delete(`/scenes/${encodeURIComponent(id)}`);
}

/** `GET /api/admin/user-scenes`: `blocked` null lists every user scene. */
export function getAdminUserScenes(blocked: boolean | null, page: number): Promise<AdminUserScenePage> {
  const query = new URLSearchParams(pageParams(page));
  if (blocked !== null) query.set("blocked", String(blocked));
  return api.get(`/admin/user-scenes?${query}`);
}

/** Deletes any user's scene; groups and terms using it fall back to their group or default scene. */
export function deleteUserScene(id: string): Promise<void> {
  return api.delete(`/admin/user-scenes/${encodeURIComponent(id)}`);
}

export function setUserSceneBlocked(id: string, blocked: boolean): Promise<AdminUserSceneResponse> {
  return api.put(`/admin/user-scenes/${encodeURIComponent(id)}/blocked`, { blocked });
}
