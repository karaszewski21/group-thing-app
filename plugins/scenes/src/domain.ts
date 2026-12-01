import { getSDK } from "../../sdk";
import type { PluginSDKType } from "../../sdk";
import type { BackgroundFit, SceneCategory, SceneLayout } from "../../../src/frontend/src/features/scenes/sceneLayout.ts";

export const MESSAGES = {
  loadFailed: "Nie udało się wczytać scen.",
  templateLoadFailed: "Nie udało się wczytać szablonu.",
  sceneLoadFailed: "Nie udało się wczytać sceny.",
  conflict: "Ktoś inny zmienił tę scenę.",
  createFailed: "Nie udało się utworzyć szablonu.",
  saveFailed: "Nie udało się zapisać",
  session: "Sesja wygasła — zaloguj się ponownie.",
  uploadInvalid: "Nieobsługiwany plik — dodaj zdjęcie JPG, PNG lub WebP.",
  uploadTooLarge: "Plik jest za duży (maks. 15 MB).",
} as const;

export const UPLOAD_MAX_BYTES = 15 * 1024 * 1024;
const UPLOAD_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];

export interface SceneImage {
  url: string;
  thumb_url: string;
}

export interface SceneAvatar extends SceneImage {
  fit: BackgroundFit | null;
}

/** `SceneTemplateAdminResponse`; `updated_at` is the next PUT's token. */
export interface SceneTemplate {
  id: string;
  name: string;
  category: SceneCategory;
  organizer_role: string | null;
  layout: SceneLayout;
  background: SceneImage | null;
  background_fit: BackgroundFit | null;
  avatar: SceneAvatar | null;
  dark: boolean;
  is_published: boolean;
  sort_order: number;
  avatar_uploaded: boolean;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export type MediaKind = "background" | "avatar";

/** What the autosave queue sends for one editor: the draft PUT, uploads and DELETEs. */
export interface SceneAutosaveAdapter<V, R, C extends string> {
  save(value: V, token: string | null): Promise<R>;
  upload(slot: MediaKind, file: File): Promise<R>;
  clear(slot: C): Promise<R>;
  /** The next PUT's token from any response. */
  tokenOf(result: R): string | null;
  /** The draft after an upload or a DELETE (a new or removed background resets the fit). */
  afterMedia(draft: V, result: R): V;
}

export type ModerationStatus = "PENDING" | "NEEDS_REVIEW" | "APPROVED" | "REJECTED";

/** `OwnerMediaResponse`: an organizer's own scene image in any moderation status. */
export interface OwnerMedia {
  id: string;
  kind: string;
  status: ModerationStatus;
  url: string;
  thumb_url: string;
  sort_order: number;
}

/** The effective template inside `OrganizerSceneResponse`, without custom data. */
export interface OwnerSceneTemplate {
  id: string | null;
  name: string | null;
  organizer_role: string | null;
  layout: SceneLayout;
  background: SceneImage | null;
  background_fit: BackgroundFit | null;
  avatar: SceneAvatar | null;
  dark: boolean;
}

/** `GET /api/{groups|terms}/{id}/scene`; `scene_updated_at` is the next PUT's token. */
export interface OrganizerScene {
  target: "group" | "term";
  /** A term that does not own its scene yet: the group's scene is shown and the first write copies it. */
  inherits: boolean;
  template: OwnerSceneTemplate | null;
  layout: SceneLayout | null;
  layout_customized: boolean;
  background: OwnerMedia | null;
  avatar: OwnerMedia | null;
  background_fit: BackgroundFit | null;
  background_dim: number;
  scene_updated_at: string | null;
  /** The target row's own template id; null on a term that inherits its group's template. */
  own_template_id: string | null;
}

/** What the organizer edits: the layout, the own background's crop and its dim. */
export interface OwnerSceneValue {
  layout: SceneLayout;
  fit: BackgroundFit | null;
  dim: number;
}

/** `custom` is „Przywróć szablon”. */
export type OwnerClearSlot = MediaKind | "custom";

/** A failed host call; `message` is the server's top-level text when it sent one. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type HostResponse = Awaited<ReturnType<PluginSDKType["hostApp"]["fetch"]>>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseBody(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

function isTemplate(value: unknown): value is SceneTemplate {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.updated_at === "string" &&
    isRecord(value.layout) &&
    Array.isArray(value.layout.seats)
  );
}

async function request(run: () => Promise<HostResponse>, ok: number, fallback: string): Promise<unknown> {
  let res: HostResponse;
  try {
    res = await run();
  } catch {
    throw new ApiError(0, fallback);
  }
  if (res.status === 401) throw new ApiError(401, MESSAGES.session);
  const body = parseBody(res.body);
  if (res.status !== ok) {
    const message = isRecord(body) && typeof body.message === "string" && body.message !== "" ? body.message : fallback;
    throw new ApiError(res.status, message);
  }
  return body;
}

function isOrganizerScene(value: unknown): value is OrganizerScene {
  return (
    isRecord(value) &&
    (value.target === "group" || value.target === "term") &&
    typeof value.inherits === "boolean" &&
    (value.scene_updated_at === null || typeof value.scene_updated_at === "string") &&
    (value.layout === null || (isRecord(value.layout) && Array.isArray(value.layout.seats)))
  );
}

async function templateRequest(run: () => Promise<HostResponse>, ok: number, fallback: string): Promise<SceneTemplate> {
  const body = await request(run, ok, fallback);
  if (!isTemplate(body)) throw new ApiError(0, fallback);
  return body;
}

function jsonRequest(method: string, payload: unknown) {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) };
}

const BASE = "/api/admin/scene-templates";
const templateUrl = (id: string) => `${BASE}/${encodeURIComponent(id)}`;

export async function listTemplates(): Promise<SceneTemplate[]> {
  const body = await request(() => getSDK().hostApp.fetch(BASE), 200, MESSAGES.loadFailed);
  if (!Array.isArray(body) || !body.every(isTemplate)) throw new ApiError(0, MESSAGES.loadFailed);
  return body;
}

export function createTemplate(name: string, category: SceneCategory, layout: SceneLayout): Promise<SceneTemplate> {
  return templateRequest(
    () => getSDK().hostApp.fetch(BASE, jsonRequest("POST", { name, category, layout })),
    201,
    MESSAGES.createFailed,
  );
}

export function getTemplate(id: string): Promise<SceneTemplate> {
  return templateRequest(() => getSDK().hostApp.fetch(templateUrl(id)), 200, MESSAGES.templateLoadFailed);
}

/** The PUT body: a full replace guarded by the `updated_at` the client read. */
export function toUpdateRequest(template: SceneTemplate, token: string) {
  const role = (template.organizer_role ?? "").trim();
  return {
    name: template.name.trim(),
    category: template.category,
    organizer_role: role === "" ? null : role,
    layout: template.layout,
    background_fit: template.background_fit,
    dark: template.dark,
    is_published: template.is_published,
    sort_order: template.sort_order,
    updated_at: token,
  };
}

export function updateTemplate(template: SceneTemplate, token: string): Promise<SceneTemplate> {
  return templateRequest(
    () => getSDK().hostApp.fetch(templateUrl(template.id), jsonRequest("PUT", toUpdateRequest(template, token))),
    200,
    MESSAGES.saveFailed,
  );
}

export function uploadMedia(id: string, kind: MediaKind, file: File): Promise<SceneTemplate> {
  return templateRequest(() => getSDK().hostApp.uploadImage(`${templateUrl(id)}/${kind}`, file), 200, MESSAGES.saveFailed);
}

export function clearAvatar(id: string): Promise<SceneTemplate> {
  return templateRequest(
    () => getSDK().hostApp.fetch(`${templateUrl(id)}/avatar`, { method: "DELETE" }),
    200,
    MESSAGES.saveFailed,
  );
}

/** The admin template editor's queue: PUT, uploads and the avatar DELETE of one template. */
export function templateAutosave(id: string): SceneAutosaveAdapter<SceneTemplate, SceneTemplate, "avatar"> {
  return {
    save: (template, token) => updateTemplate(template, token ?? template.updated_at),
    upload: (slot, file) => uploadMedia(id, slot, file),
    clear: () => clearAvatar(id),
    tokenOf: (template) => template.updated_at,
    afterMedia: (draft, saved) => ({ ...draft, background_fit: saved.background_fit }),
  };
}

/** `/api/groups/{id}/scene` or `/api/terms/{id}/scene`, from the host's `scene.editor` context. */
function ownerSceneUrl(): string {
  const { target, id } = getSDK().thisPlugin.getContext();
  if ((target !== "group" && target !== "term") || !id) throw new ApiError(0, MESSAGES.sceneLoadFailed);
  return `/api/${target === "group" ? "groups" : "terms"}/${encodeURIComponent(id)}/scene`;
}

async function ownerSceneRequest(run: (url: string) => Promise<HostResponse>, fallback: string): Promise<OrganizerScene> {
  const url = ownerSceneUrl();
  const body = await request(() => run(url), 200, fallback);
  if (!isOrganizerScene(body)) throw new ApiError(0, fallback);
  return body;
}

export function getOwnerScene(): Promise<OrganizerScene> {
  return ownerSceneRequest((url) => getSDK().hostApp.fetch(url), MESSAGES.sceneLoadFailed);
}

/** A full replace of the custom layout, crop and dim, guarded by the token the client read. */
export function putOwnerScene(value: OwnerSceneValue, token: string | null): Promise<OrganizerScene> {
  const payload = {
    layout: value.layout,
    background_fit: value.fit,
    background_dim: value.dim,
    scene_updated_at: token,
  };
  return ownerSceneRequest((url) => getSDK().hostApp.fetch(url, jsonRequest("PUT", payload)), MESSAGES.saveFailed);
}

export function uploadOwnerSceneImage(slot: MediaKind, file: File): Promise<OrganizerScene> {
  return ownerSceneRequest((url) => getSDK().hostApp.uploadImage(`${url}/${slot}`, file), MESSAGES.saveFailed);
}

/** „Usuń tło” / „Użyj tła sceny”; on an inheriting term the server copies the group's scene first. */
export function clearOwnerSceneImage(slot: MediaKind): Promise<OrganizerScene> {
  return ownerSceneRequest((url) => getSDK().hostApp.fetch(`${url}/${slot}`, { method: "DELETE" }), MESSAGES.saveFailed);
}

/** „Przywróć szablon”: clears the custom layout, crop, dim and own images. */
export function restoreOwnerScene(): Promise<OrganizerScene> {
  return ownerSceneRequest((url) => getSDK().hostApp.fetch(`${url}/custom`, { method: "DELETE" }), MESSAGES.saveFailed);
}

/** The organizer editor's queue over the `/scene` routes of the context's group or term. */
export const ownerSceneAutosave: SceneAutosaveAdapter<OwnerSceneValue, OrganizerScene, OwnerClearSlot> = {
  save: putOwnerScene,
  upload: uploadOwnerSceneImage,
  clear: (slot) => (slot === "custom" ? restoreOwnerScene() : clearOwnerSceneImage(slot)),
  tokenOf: (scene) => scene.scene_updated_at,
  afterMedia: (draft, scene) => ({ ...draft, fit: scene.background_fit }),
};

/** The host refuses other files outright; this names the reason first. */
export function validateUpload(file: File): string | null {
  if (!UPLOAD_MIME_TYPES.includes(file.type)) return MESSAGES.uploadInvalid;
  if (file.size > UPLOAD_MAX_BYTES) return MESSAGES.uploadTooLarge;
  return null;
}
