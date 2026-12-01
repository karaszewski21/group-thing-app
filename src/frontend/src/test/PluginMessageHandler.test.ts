import { createElement } from "react";
import { render, renderHook, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createMessageHandler } from "../plugins/host/PluginMessageHandler";
import { usePluginMessageHandler } from "../plugins/host/usePluginMessageHandler";
import { iframeRegistry } from "../plugins/host/iframeRegistry";
import { SCENE_EDITOR } from "../plugins/extensionPoints";
import { PluginFrame } from "../plugins/slots/PluginFrame";

const PLUGIN_URL = "http://localhost:3005";
const OWNER_ID = "6a1f2e3d-4c5b-4a69-8877-665544332211";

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

describe("PluginMessageHandler organizer scene uploads", () => {
  it.each<[string, string, boolean]>([
    ["a group background", `/api/groups/${OWNER_ID}/scene/background`, true],
    ["a term avatar", `/api/terms/${OWNER_ID}/scene/avatar`, true],
    ["a group avatar", `/api/groups/${OWNER_ID}/scene/avatar`, true],
    ["another scene slot", `/api/groups/${OWNER_ID}/scene/custom`, false],
    ["a non-uuid id", "/api/terms/abc/scene/background", false],
    ["another owner kind", `/api/events/${OWNER_ID}/scene/background`, false],
  ])("handles %s", async (_label, url, accepted) => {
    const harness = mountPluginWindow();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    const file = new File([new Uint8Array(15 * 1024 * 1024)], "scene.jpg", { type: "image/jpeg" });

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

describe("usePluginMessageHandler saveState", () => {
  it("forwards onSaveState to the latest callback", () => {
    const harness = mountPluginWindow();
    const first = vi.fn();
    const latest = vi.fn();
    const { rerender, unmount } = renderHook(
      (props: { onSaveState: (pluginId: string, state: string) => void }) => usePluginMessageHandler(props),
      { initialProps: { onSaveState: first } },
    );
    rerender({ onSaveState: latest });

    window.dispatchEvent(pluginMessage(harness.source, "saveState", { state: "saving" }));

    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledWith("scenes", "saving");
    unmount();
    harness.dispose();
  });
});

describe("PluginFrame scene.editor", () => {
  it("uses the RENDER prefix and passes target and id", () => {
    render(
      createElement(PluginFrame, {
        pluginId: "scenes",
        pluginName: "Sceny",
        pluginUrl: `${PLUGIN_URL}/plugins/scenes/`,
        contextType: SCENE_EDITOR,
        contextData: { target: "group", id: OWNER_ID },
        path: "/customize",
        title: "Kreator sceny",
      }),
    );

    const iframe = screen.getByTitle("Kreator sceny");
    if (!(iframe instanceof HTMLIFrameElement)) throw new Error("not an iframe");
    expect(iframe.name).toMatch(/^RENDER\{/);
    const payload = JSON.parse(iframe.name.slice("RENDER".length)) as Record<string, unknown>;
    expect(payload).toMatchObject({ pluginId: "scenes", target: "group", id: OWNER_ID });
    expect(new URL(iframe.src).pathname).toBe("/plugins/scenes/customize");
  });
});
