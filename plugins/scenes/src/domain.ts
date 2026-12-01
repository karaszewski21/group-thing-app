import { getSDK } from "../../sdk";
import type { PluginSDKType } from "../../sdk";
import type { BackgroundFit, SceneCategory, SceneLayout } from "../../../src/frontend/src/features/scenes/sceneLayout.ts";

export const MESSAGES = {
  loadFailed: "Nie udało się wczytać scen.",
  templateLoadFailed: "Nie udało się wczytać szablonu.",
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

/** The host refuses other files outright; this names the reason first. */
export function validateUpload(file: File): string | null {
  if (!UPLOAD_MIME_TYPES.includes(file.type)) return MESSAGES.uploadInvalid;
  if (file.size > UPLOAD_MAX_BYTES) return MESSAGES.uploadTooLarge;
  return null;
}
