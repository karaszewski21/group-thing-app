import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { PluginResponse } from "../../api/plugins";
import { getPlugins } from "../../api/plugins";
import type { PluginSaveState } from "../../plugin-sdk/types";
import { createMessageHandler } from "./PluginMessageHandler";
import { MENU_MAIN, PRODUCT_DETAIL_INFO, PRODUCT_DETAIL_TABS, PRODUCT_LIST_FILTERS } from "../extensionPoints";
import { iframeRegistry } from "./iframeRegistry";
import type { ResolvedExtensionPoint } from "../resolveExtensionPoints";
import { resolveExtensionPoints } from "../resolveExtensionPoints";

interface PluginContextValue {
  plugins: PluginResponse[];
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  getMenuItems: () => ResolvedExtensionPoint[];
  getProductDetailTabs: (pluginId?: string) => ResolvedExtensionPoint[];
  getProductListFilters: () => ResolvedExtensionPoint[];
  getProductDetailInfo: () => ResolvedExtensionPoint[];
  /** The plugin's last reported save state; "idle" when it reported none. */
  saveStateOf: (pluginId: string) => PluginSaveState;
  resetSaveState: (pluginId: string) => void;
  /** The route the plugin last reported, or null. */
  routeOf: (pluginId: string) => string | null;
}

const PluginContext = createContext<PluginContextValue | null>(null);

export function PluginProvider({ children }: { children: ReactNode }) {
  const [plugins, setPlugins] = useState<PluginResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveStates, setSaveStates] = useState<Readonly<Record<string, PluginSaveState>>>({});
  const [routes, setRoutes] = useState<Readonly<Record<string, string>>>({});

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getPlugins();
      setPlugins(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load plugins");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  // Install the global postMessage handler once
  useEffect(() => {
    const handler = createMessageHandler(iframeRegistry, {
      onSaveState: (pluginId, state) =>
        setSaveStates((current) => (current[pluginId] === state ? current : { ...current, [pluginId]: state })),
      onRouteChange: (pluginId, path) =>
        setRoutes((current) => (current[pluginId] === path ? current : { ...current, [pluginId]: path })),
    });
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, []);

  const getMenuItems = useCallback(
    () => resolveExtensionPoints(plugins, MENU_MAIN),
    [plugins],
  );

  const getProductDetailTabs = useCallback(
    (pluginId?: string) => resolveExtensionPoints(plugins, PRODUCT_DETAIL_TABS, pluginId),
    [plugins],
  );

  const getProductListFilters = useCallback(
    () => resolveExtensionPoints(plugins, PRODUCT_LIST_FILTERS),
    [plugins],
  );

  const getProductDetailInfo = useCallback(
    () => resolveExtensionPoints(plugins, PRODUCT_DETAIL_INFO),
    [plugins],
  );

  const saveStateOf = useCallback((pluginId: string) => saveStates[pluginId] ?? "idle", [saveStates]);

  const resetSaveState = useCallback((pluginId: string) => {
    const without = <T,>(current: Readonly<Record<string, T>>) => {
      if (!(pluginId in current)) return current;
      const next = { ...current };
      delete next[pluginId];
      return next;
    };
    setSaveStates(without);
    setRoutes(without);
  }, []);

  const routeOf = useCallback((pluginId: string) => routes[pluginId] ?? null, [routes]);

  const value = useMemo<PluginContextValue>(
    () => ({
      plugins,
      loading,
      error,
      refetch,
      getMenuItems,
      getProductDetailTabs,
      getProductListFilters,
      getProductDetailInfo,
      saveStateOf,
      resetSaveState,
      routeOf,
    }),
    [
      plugins,
      loading,
      error,
      refetch,
      getMenuItems,
      getProductDetailTabs,
      getProductListFilters,
      getProductDetailInfo,
      saveStateOf,
      resetSaveState,
      routeOf,
    ],
  );

  return <PluginContext value={value}>{children}</PluginContext>;
}

export function usePluginContext(): PluginContextValue {
  const context = useContext(PluginContext);
  if (!context) {
    throw new Error("usePluginContext must be used within a PluginProvider");
  }
  return context;
}
