import { DISABLED_PUBLIC_HOST, type PublicHost } from "./subdomains";

/** The public host of the page, for code outside React (`auth/session.ts`,
 * `api/client.ts`, `replaceAddress`). Written only in the browser, by
 * `Providers` while it renders, so before any descendant layout effect; the
 * server never keeps it in module state (it renders many hosts). */
let current: PublicHost = { config: DISABLED_PUBLIC_HOST, currentLabel: null };

export function setBrowserPublicHost(value: PublicHost): void {
  current = value;
}

export function browserPublicHost(): PublicHost {
  return current;
}
