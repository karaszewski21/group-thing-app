import { createContext, useContext } from "react";
import { DISABLED_PUBLIC_HOST, type PublicHost } from "./subdomains";

/** The request's public host, computed by the root layout and provided by
 * `Providers`, so the server and the client render the same hrefs. */
export const PublicHostContext = createContext<PublicHost>({ config: DISABLED_PUBLIC_HOST, currentLabel: null });

export function usePublicHost(): PublicHost {
  return useContext(PublicHostContext);
}
