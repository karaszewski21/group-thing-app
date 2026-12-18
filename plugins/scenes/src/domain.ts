import { getSDK } from "../../sdk";
import type { PluginSDKType } from "../../sdk";
import type { BackgroundFit, SceneCategory, SceneLayout } from "../../../src/frontend/src/features/scenes/sceneLayout.ts";

export const MESSAGES = {
  loadFailed: "Nie udało się wczytać scen.",
  templateLoadFailed: "Nie udało się wczytać szablonu.",
  ownLoadFailed: "Nie udało się wczytać sceny.",
  conflict: "Ktoś inny zmienił tę scenę.",
  templateCreateFailed: "Nie udało się utworzyć szablonu.",
  templateDeleteFailed: "Nie udało się usunąć szablonu.",
  createFailed: "Nie udało się utworzyć sceny.",
  blocked: "Ta scena jest zablokowana przez administratora.",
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

/** What both editors edit; `updated_at` is the next PUT's token. */
export interface EditableScene {
  id: string;
  name: string;
  category: SceneCategory;
  organizer_role: string | null;
  layout: SceneLayout;
  background: SceneImage | null;
  background_fit: BackgroundFit | null;
  avatar: SceneAvatar | null;
  dark: boolean;
  avatar_uploaded: boolean;
  created_at: string;
  updated_at: string;
}

/** `SceneTemplateAdminResponse`. */
export interface SceneTemplate extends EditableScene {
  is_published: boolean;
  sort_order: number;
  is_default: boolean;
}

/** `MySceneResponse`: the caller's own scene; `is_published` is always false. */
export interface OwnScene extends EditableScene {
  is_published: boolean;
  is_user_scene: boolean;
  blocked: boolean;
  usage: { groups: number; terms: number };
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
    MESSAGES.templateCreateFailed,
  );
}

export function getTemplate(id: string): Promise<SceneTemplate> {
  return templateRequest(() => getSDK().hostApp.fetch(templateUrl(id)), 200, MESSAGES.templateLoadFailed);
}

/** Groups and terms using it fall back to their group or default scene; the default template is a 409. */
export async function deleteTemplate(id: string): Promise<void> {
  await request(() => getSDK().hostApp.fetch(templateUrl(id), { method: "DELETE" }), 204, MESSAGES.templateDeleteFailed);
}

/** The fields both PUTs replace, trimmed; a blank role is none. */
function editableFields(scene: EditableScene) {
  const role = (scene.organizer_role ?? "").trim();
  return {
    name: scene.name.trim(),
    category: scene.category,
    organizer_role: role === "" ? null : role,
    layout: scene.layout,
    background_fit: scene.background_fit,
    dark: scene.dark,
  };
}

/** The PUT body: a full replace guarded by the `updated_at` the client read. */
export function toUpdateRequest(template: SceneTemplate, token: string) {
  return { ...editableFields(template), is_published: template.is_published, sort_order: template.sort_order, updated_at: token };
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

const OWN_BASE = "/api/scenes";
const ownSceneUrl = (id: string) => `${OWN_BASE}/${encodeURIComponent(id)}`;

function isOwnScene(value: unknown): value is OwnScene {
  return isTemplate(value) && typeof (value as { blocked?: unknown }).blocked === "boolean";
}

async function ownSceneRequest(run: () => Promise<HostResponse>, ok: number, fallback: string): Promise<OwnScene> {
  const body = await request(run, ok, fallback);
  if (!isOwnScene(body)) throw new ApiError(0, fallback);
  return body;
}

/** A new draft of the caller's own scene; a 409 is the per-user limit. */
export function createOwnScene(name: string, category: SceneCategory, layout: SceneLayout): Promise<OwnScene> {
  return ownSceneRequest(
    () => getSDK().hostApp.fetch(OWN_BASE, jsonRequest("POST", { name, category, layout })),
    201,
    MESSAGES.createFailed,
  );
}

export function getOwnScene(id: string): Promise<OwnScene> {
  return ownSceneRequest(() => getSDK().hostApp.fetch(ownSceneUrl(id)), 200, MESSAGES.ownLoadFailed);
}

/** The own-scene PUT body: no `is_published` or `sort_order` (the server rejects them). */
export function toOwnUpdateRequest(scene: OwnScene, token: string) {
  return { ...editableFields(scene), updated_at: token };
}

/** The own-scene editor's queue: PUT, uploads and the avatar DELETE under `/api/scenes/{id}`. */
export function ownSceneAutosave(id: string): SceneAutosaveAdapter<OwnScene, OwnScene, "avatar"> {
  return {
    save: (scene, token) =>
      ownSceneRequest(
        () => getSDK().hostApp.fetch(ownSceneUrl(id), jsonRequest("PUT", toOwnUpdateRequest(scene, token ?? scene.updated_at))),
        200,
        MESSAGES.saveFailed,
      ),
    upload: (slot, file) =>
      ownSceneRequest(() => getSDK().hostApp.uploadImage(`${ownSceneUrl(id)}/${slot}`, file), 200, MESSAGES.saveFailed),
    clear: () =>
      ownSceneRequest(() => getSDK().hostApp.fetch(`${ownSceneUrl(id)}/avatar`, { method: "DELETE" }), 200, MESSAGES.saveFailed),
    tokenOf: (scene) => scene.updated_at,
    afterMedia: (draft, saved) => ({ ...draft, background_fit: saved.background_fit }),
  };
}

/** The host refuses other files outright; this names the reason first. */
export function validateUpload(file: File): string | null {
  if (!UPLOAD_MIME_TYPES.includes(file.type)) return MESSAGES.uploadInvalid;
  if (file.size > UPLOAD_MAX_BYTES) return MESSAGES.uploadTooLarge;
  return null;
}
