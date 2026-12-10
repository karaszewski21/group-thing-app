import { useCallback } from "react";
import { usePublicHost } from "../routing/publicHostContext";
import { publicUrl } from "../routing/subdomains";
import { useOrigin } from "./useClientValue";

/** Builds the absolute URL to share or copy for an internal path: the
 * Organization's subdomain or the apex, or, with the feature off, the page
 * origin (`""` while server rendering). */
export function usePublicUrl(): (internalPath: string) => string {
  const { config } = usePublicHost();
  const origin = useOrigin();
  return useCallback((internalPath: string) => publicUrl(internalPath, config, origin), [config, origin]);
}
