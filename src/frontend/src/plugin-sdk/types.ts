export interface PluginContext {
  extensionPoint: string;
  pluginId: string;
  pluginName: string;
  hostOrigin: string;
  productId?: string;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  description: string | null;
  category: string | null;
}

export interface PluginObject {
  id: string;
  pluginId: string;
  objectType: string;
  objectId: string;
  data: Record<string, unknown>;
  entityType?: string;
  entityId?: string;
}

/** Whether the plugin has unsaved work; the host holds navigation back unless "idle". */
export type PluginSaveState = "idle" | "saving" | "error";
