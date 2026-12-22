import { describe, expect, it } from "vitest";
import type { MySceneResponse } from "../api/scenes";
import { resolveSceneEditorView, type SceneEditorInputs, type SceneEditorView } from "../features/scenes/sceneEditorViewState";
import type { ResolvedExtensionPoint } from "../plugins/resolveExtensionPoints";
import { makeScene } from "./fixtures/scenes";

const POINT: ResolvedExtensionPoint = {
  type: "scene.editor",
  label: "Kreator sceny",
  path: "/mine",
  priority: 50,
  pluginId: "scenes",
  pluginName: "Sceny",
  pluginUrl: "http://plugins.test/plugins/scenes/",
};

function myScene(blocked: boolean): MySceneResponse {
  return {
    ...makeScene({ id: "s-1", name: "Ognisko", is_published: false, is_user_scene: true }),
    blocked,
    avatar_uploaded: false,
    usage: { groups: 0, terms: 0 },
    created_at: "2026-12-01T10:00:00",
    updated_at: "2026-12-01T10:00:00",
  };
}

const BASE: SceneEditorInputs = {
  point: POINT,
  pluginsLoading: false,
  sceneId: null,
  adopted: false,
  scene: null,
  notFound: false,
  error: null,
  room: "free",
  deleted: false,
};

describe("resolveSceneEditorView", () => {
  it.each<[string, Partial<SceneEditorInputs>, SceneEditorView["kind"]]>([
    ["new + no id → editor", {}, "editor"],
    ["new + limit unknown → loading", { room: "loading" }, "loading"],
    ["new + limit used up → limit", { room: "full" }, "limit"],
    ["existing scene at the limit → editor", { sceneId: "s-1", scene: myScene(false), room: "full" }, "editor"],
    ["new + adopted id + pending → editor", { sceneId: "s-1", adopted: true }, "editor"],
    ["adopted id + refetching (data kept) → editor", { sceneId: "s-1", adopted: true, scene: myScene(false) }, "editor"],
    ["adopted id + transient error → editor", { sceneId: "s-1", adopted: true, error: "Błąd serwera" }, "editor"],
    ["adopted id + loaded blocked → blocked", { sceneId: "s-1", adopted: true, scene: myScene(true) }, "blocked"],
    ["adopted id + 404 → notFound", { sceneId: "s-1", adopted: true, notFound: true }, "notFound"],
    ["direct id + pending → loading", { sceneId: "s-1" }, "loading"],
    ["direct id + loaded → editor", { sceneId: "s-1", scene: myScene(false) }, "editor"],
    ["direct id + refresh error with data kept → editor", { sceneId: "s-1", scene: myScene(false), error: "Błąd" }, "editor"],
    ["direct id + error before the first load → error", { sceneId: "s-1", error: "Błąd serwera" }, "error"],
    ["direct id + 404 → notFound", { sceneId: "s-1", notFound: true }, "notFound"],
    ["direct id + loaded blocked → blocked", { sceneId: "s-1", scene: myScene(true) }, "blocked"],
    ["deleted → never notFound", { sceneId: "s-1", deleted: true, notFound: true }, "loading"],
    ["plugins still loading → loading", { point: null, pluginsLoading: true }, "loading"],
    ["no scene.editor point → noEditor", { point: null }, "noEditor"],
    ["no point but a 404 → notFound", { point: null, sceneId: "s-1", notFound: true }, "notFound"],
  ])("%s", (_name, overrides, kind) => {
    expect(resolveSceneEditorView({ ...BASE, ...overrides }).kind).toBe(kind);
  });

  it("editor carries the point and blocked carries the scene", () => {
    const view = resolveSceneEditorView({ ...BASE, sceneId: "s-1", adopted: true });
    expect(view).toEqual({ kind: "editor", point: POINT });
    const blocked = myScene(true);
    expect(resolveSceneEditorView({ ...BASE, sceneId: "s-1", scene: blocked })).toEqual({ kind: "blocked", scene: blocked });
  });
});
