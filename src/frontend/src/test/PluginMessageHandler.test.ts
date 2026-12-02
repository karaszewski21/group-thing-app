import { createElement } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createMessageHandler } from "../plugins/host/PluginMessageHandler";
import { iframeRegistry } from "../plugins/host/iframeRegistry";
import { SCENE_EDITOR } from "../plugins/extensionPoints";
import { PluginFrame } from "../plugins/slots/PluginFrame";

const PLUGIN_URL = "http://localhost:3005";
const SCENE_ID = "6a1f2e3d-4c5b-4a69-8877-665544332211";
const MAX = 15 * 1024 * 1024;

function mountPluginWindow() {
  const iframe = document.createElement("iframe");
  document.body.appendChild(iframe);
  const source = iframe.contentWindow;
  if (!source) throw new Error("iframe has no contentWindow");
  const postMessage = vi.fn();
  Object.defineProperty(source, "postMessage", { value: postMessage, writable: true });
  iframeRegistry.register(iframe, { pluginId: "scenes", pluginUrl: PLUGIN_URL });
  return {
    source,
    postMessage,
    dispose: () => {
      iframeRegistry.unregister(iframe);
      document.body.removeChild(iframe);
    },
  };
}

function pluginMessage(source: Window, type: string, payload: Record<string, unknown>): MessageEvent {
  return new MessageEvent("message", {
    data: { requestId: "aj.plugin.sc1", type, payload },
    origin: PLUGIN_URL,
    source,
  });
}

describe("PluginMessageHandler own scene uploads", () => {
  it.each<[string, string, string, number, boolean]>([
    ["an own scene background", `/api/scenes/${SCENE_ID}/background`, "image/jpeg", MAX, true],
    ["an own scene avatar", `/api/scenes/${SCENE_ID}/avatar`, "image/png", MAX, true],
    ["a WebP background", `/api/scenes/${SCENE_ID}/background`, "image/webp", MAX, true],
    ["a file over 15 MB", `/api/scenes/${SCENE_ID}/background`, "image/jpeg", MAX + 1, false],
    ["a GIF", `/api/scenes/${SCENE_ID}/avatar`, "image/gif", 1024, false],
    ["another scene slot", `/api/scenes/${SCENE_ID}/custom`, "image/jpeg", 1024, false],
    ["a non-uuid id", "/api/scenes/abc/background", "image/jpeg", 1024, false],
    ["the removed group scene path", `/api/groups/${SCENE_ID}/scene/background`, "image/jpeg", 1024, false],
    ["the removed term scene path", `/api/terms/${SCENE_ID}/scene/avatar`, "image/jpeg", 1024, false],
  ])("handles %s", async (_label, url, type, size, accepted) => {
    const harness = mountPluginWindow();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    const file = new File([new Uint8Array(size)], "scene.img", { type });

    createMessageHandler(iframeRegistry)(pluginMessage(harness.source, "uploadImage", { url, file }));

    await waitFor(() => expect(harness.postMessage).toHaveBeenCalled());
    const [response] = harness.postMessage.mock.calls[0];
    if (accepted) {
      expect(fetchSpy).toHaveBeenCalledOnce();
      expect(fetchSpy.mock.calls[0][0]).toBe(url);
      expect(response.payload.status).toBe(200);
    } else {
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(typeof response.error).toBe("string");
    }

    fetchSpy.mockRestore();
    harness.dispose();
  });
});

describe("PluginFrame scene.editor", () => {
  it("uses the RENDER prefix and opens the own-scene route", () => {
    render(
      createElement(PluginFrame, {
        pluginId: "scenes",
        pluginName: "Sceny",
        pluginUrl: `${PLUGIN_URL}/plugins/scenes/`,
        contextType: SCENE_EDITOR,
        path: "/mine/new",
        title: "Kreator sceny",
      }),
    );

    const iframe = screen.getByTitle("Kreator sceny");
    if (!(iframe instanceof HTMLIFrameElement)) throw new Error("not an iframe");
    expect(iframe.name).toMatch(/^RENDER\{/);
    const payload = JSON.parse(iframe.name.slice("RENDER".length)) as Record<string, unknown>;
    expect(payload).toMatchObject({ pluginId: "scenes" });
    expect(new URL(iframe.src).pathname).toBe("/plugins/scenes/mine/new");
  });
});
