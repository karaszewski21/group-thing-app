/* `APP_PUBLIC_BASE_URL` read on the server at runtime (never a
 * `NEXT_PUBLIC_*` value), so one image serves any domain. */
import "server-only";
import { headers } from "next/headers";
import { hasSubdomain, hostnameOf, parsePublicHost, type PublicHost, type PublicHostConfig } from "../routing/subdomains";

export function publicHostConfig(): PublicHostConfig {
  return parsePublicHost(process.env.APP_PUBLIC_BASE_URL);
}

/** The Organization label of a subdomain host, or `null` on the apex, on
 * `www`, on a label without a subdomain and on any other host. */
export function computeCurrentLabel(host: string | null | undefined, config: PublicHostConfig): string | null {
  if (!config.enabled) return null;
  const hostname = hostnameOf(host);
  const suffix = `.${config.hostname}`;
  if (!hostname.endsWith(suffix)) return null;
  const label = hostname.slice(0, -suffix.length);
  return !label.includes(".") && hasSubdomain(label) ? label : null;
}

export async function publicHostForRequest(): Promise<PublicHost> {
  const config = publicHostConfig();
  return { config, currentLabel: computeCurrentLabel((await headers()).get("host"), config) };
}
