import { api } from "./client";
import type { MeetingAvatarResponse } from "./scenes";

/** The admin-tunable app settings (`app_settings`). `updated_at` is the token
 * the PUT sends back; a stale one is a 409. */
export interface AppSettingsResponse {
  max_featured_items: number;
  /** A published scene template, or `null` for none. */
  default_scene_template_id: string | null;
  meeting_avatar: MeetingAvatarResponse | null;
  /** How many own scenes one user may create (0–100; 0 turns creation off). */
  max_user_scenes: number;
  updated_at: string;
}

/** The PUT body: exactly these keys (the server forbids extra ones), so the
 * read-only `meeting_avatar` is never sent. */
export interface AppSettingsUpdateRequest {
  max_featured_items: number;
  default_scene_template_id: string | null;
  max_user_scenes: number;
  updated_at: string;
}

export function getAppSettings(): Promise<AppSettingsResponse> {
  return api.get("/admin/settings");
}

/** A full replace; the body carries the `updated_at` the client read. */
export function updateAppSettings(request: AppSettingsUpdateRequest): Promise<AppSettingsResponse> {
  return api.put("/admin/settings", request);
}

/** Replaces the system meeting avatar; answers the settings with a new `updated_at`. */
export function uploadMeetingAvatar(file: File): Promise<AppSettingsResponse> {
  const body = new FormData();
  body.append("file", file);
  return api.upload("/admin/settings/meeting-avatar", body);
}

/** Removes the system meeting avatar (tiles fall back to the brand colour). */
export function deleteMeetingAvatar(): Promise<AppSettingsResponse> {
  return api.delete("/admin/settings/meeting-avatar");
}
