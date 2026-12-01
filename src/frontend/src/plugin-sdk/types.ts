export interface PluginContext {
  extensionPoint: string;
  pluginId: string;
  pluginName: string;
  hostOrigin: string;
  productId?: string;
  /** Present only for scene.editor: whose scene the plugin edits. */
  target?: "group" | "term";
  /** Present only for scene.editor: the group or term id. */
  id?: string;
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
