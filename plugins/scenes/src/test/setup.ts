import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import type { PluginSDKType } from "../../../sdk";

function stubSDK(): PluginSDKType {
  const reject = () => Promise.reject(new Error("not stubbed"));
  return {
    hostApp: {
      getProducts: vi.fn(reject),
      getProduct: vi.fn(reject),
      getPlugins: vi.fn(reject),
      getToken: vi.fn(() => Promise.resolve(null)),
      fetch: vi.fn(reject),
      uploadImage: vi.fn(reject),
    },
    thisPlugin: {
      getContext: () => ({ extensionPoint: "menu.main", pluginId: "scenes", pluginName: "Sceny", hostOrigin: "" }),
      pluginId: "scenes",
      pluginName: "Sceny",
      productId: undefined,
      getData: vi.fn(reject),
      setData: vi.fn(reject),
      removeData: vi.fn(reject),
      done: vi.fn(),
      saveState: vi.fn(),
      routeChange: vi.fn(),
      objects: {
        list: vi.fn(reject),
        listByEntity: vi.fn(reject),
        get: vi.fn(reject),
        save: vi.fn(reject),
        delete: vi.fn(reject),
      },
    },
  };
}

// The host injects `window.PluginSDK`; every test starts from fresh mocks.
window.PluginSDK = stubSDK();
beforeEach(() => {
  window.PluginSDK = stubSDK();
});
afterEach(() => cleanup());
