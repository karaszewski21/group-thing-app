import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { MessageHandlerOptions } from "../plugins/host/PluginMessageHandler";
import { iframeRegistry } from "../plugins/host/iframeRegistry";
import { usePluginMessageHandler } from "../plugins/host/usePluginMessageHandler";

const PLUGIN_URL = "http://localhost:3005";

function mountPluginWindow() {
  const iframe = document.createElement("iframe");
  document.body.appendChild(iframe);
  const source = iframe.contentWindow;
  if (!source) throw new Error("iframe has no contentWindow");
  iframeRegistry.register(iframe, { pluginId: "scenes", pluginUrl: PLUGIN_URL });
  return {
    source,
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

describe("usePluginMessageHandler", () => {
  it("forwards onSaveState to the latest callback", () => {
    const harness = mountPluginWindow();
    const first = vi.fn();
    const latest = vi.fn();
    const { rerender, unmount } = renderHook((props: MessageHandlerOptions) => usePluginMessageHandler(props), {
      initialProps: { onSaveState: first },
    });
    rerender({ onSaveState: latest });

    window.dispatchEvent(pluginMessage(harness.source, "saveState", { state: "saving" }));

    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledWith("scenes", "saving");
    unmount();
    harness.dispose();
  });

  it("forwards onRouteChange next to onSaveState", () => {
    const harness = mountPluginWindow();
    const onSaveState = vi.fn();
    const first = vi.fn();
    const latest = vi.fn();
    const { rerender, unmount } = renderHook((props: MessageHandlerOptions) => usePluginMessageHandler(props), {
      initialProps: { onSaveState, onRouteChange: first },
    });
    rerender({ onSaveState, onRouteChange: latest });

    window.dispatchEvent(pluginMessage(harness.source, "routeChange", { path: "/mine/6a1f2e3d-4c5b-4a69-8877-665544332211" }));
    window.dispatchEvent(pluginMessage(harness.source, "saveState", { state: "idle" }));

    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledWith("scenes", "/mine/6a1f2e3d-4c5b-4a69-8877-665544332211");
    expect(onSaveState).toHaveBeenCalledWith("scenes", "idle");
    unmount();
    harness.dispose();
  });
});
