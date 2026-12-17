import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  APEX_ONLY_SEGMENTS,
  DISABLED_PUBLIC_HOST,
  hasSubdomain,
  hostnameOf,
  internalPathname,
  parsePublicHost,
  previewSlug,
  publicUrl,
  resolveHref,
  type PublicHost,
  type PublicHostConfig,
} from "../routing/subdomains";

interface SlugCase {
  slug: string;
  has_subdomain: boolean;
}

interface HostCase {
  base_url: string;
  enabled: boolean;
  scheme: string;
  hostname: string;
  port: string;
  origin: string;
  cookie_domain: string | null;
}

interface LinkCase {
  base_url: string;
  path: string;
  url: string;
}

interface SubdomainCases {
  slugs: SlugCase[];
  hosts: HostCase[];
  links: LinkCase[];
}

/** The case table shared with the backend suite; read at runtime because the
 * web build context does not contain `src/backend`. */
function subdomainCases(): SubdomainCases {
  const path = resolve(process.cwd(), "../backend/tests/data/subdomain_cases.json");
  const cases: SubdomainCases = JSON.parse(readFileSync(path, "utf8"));
  return cases;
}

const GOOO = parsePublicHost("https://gooo.pl");
const LVH = parsePublicHost("http://lvh.me:5174");
const onApex: PublicHost = { config: GOOO, currentLabel: null };
const onAcme: PublicHost = { config: GOOO, currentLabel: "acme" };
const featureOff: PublicHost = { config: DISABLED_PUBLIC_HOST, currentLabel: null };

describe("subdomain case table parity", () => {
  it("agrees with the backend on every slug row", () => {
    const rows = subdomainCases().slugs;
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(hasSubdomain(row.slug), JSON.stringify(row.slug)).toBe(row.has_subdomain);
  });

  it("agrees with the backend on every host row", () => {
    const rows = subdomainCases().hosts;
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const expected: PublicHostConfig = {
        enabled: row.enabled,
        scheme: row.scheme,
        hostname: row.hostname,
        port: row.port,
        origin: row.origin,
        cookieDomain: row.cookie_domain,
      };
      expect(parsePublicHost(row.base_url), row.base_url).toEqual(expected);
    }
  });

  it("builds the same public URL as the backend's e-mail links", () => {
    const rows = subdomainCases().links;
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const url = publicUrl(row.path, parsePublicHost(row.base_url), row.base_url);
      expect(url, `${row.base_url}${row.path}`).toBe(row.url);
    }
  });
});

describe("hasSubdomain", () => {
  it("never gives the privacy page's segment a subdomain", () => {
    expect(hasSubdomain("privacy")).toBe(false);
  });

  it.each(["pomoc", "regulamin", "cookies"])("never gives the %s page's segment a subdomain", (slug) => {
    expect(hasSubdomain(slug)).toBe(false);
  });
});

describe("hostnameOf", () => {
  it.each<[string | null, string]>([
    ["ACME.gooo.pl:443", "acme.gooo.pl"],
    ["gooo.pl", "gooo.pl"],
    ["acme.lvh.me:5174", "acme.lvh.me"],
    ["[::1]:5174", "[::1]"],
    [null, ""],
  ])("%s → %s", (host, expected) => {
    expect(hostnameOf(host)).toBe(expected);
  });
});

describe("APEX_ONLY_SEGMENTS", () => {
  it("keeps the Organization sub-pages on the subdomain", () => {
    for (const segment of ["groups", "items", "meetings", "event", "group", "product", "appearance"]) {
      expect(APEX_ONLY_SEGMENTS.has(segment), segment).toBe(false);
    }
    for (const segment of ["login", "search", "events", "terms", "oauth2", "home", "admin"]) {
      expect(APEX_ONLY_SEGMENTS.has(segment), segment).toBe(true);
    }
  });
});

describe("internalPathname", () => {
  it.each<[string, PublicHost, string]>([
    ["/", onAcme, "/acme"],
    ["/groups", onAcme, "/acme/groups"],
    ["/acme", onAcme, "/acme"],
    ["/acme/items", onAcme, "/acme/items"],
    ["/acmeco/items", onAcme, "/acme/acmeco/items"],
    ["/groups", onApex, "/groups"],
    ["/groups", featureOff, "/groups"],
  ])("%s → %s", (raw, publicHost, expected) => {
    expect(internalPathname(raw, publicHost)).toBe(expected);
  });
});

describe("resolveHref", () => {
  it.each<[string, string, PublicHost, string, boolean]>([
    ["absolute input", "https://evil.test/x", onAcme, "https://evil.test/x", true],
    ["feature off", "/acme/groups", featureOff, "/acme/groups", false],
    ["own label root", "/acme", onAcme, "/", false],
    ["own label path with query and fragment", "/acme/groups?x=1#h", onAcme, "/groups?x=1#h", false],
    ["other Organization", "/beta/items?x=1", onAcme, "https://beta.gooo.pl/items?x=1", true],
    ["other Organization root", "/beta", onAcme, "https://beta.gooo.pl/", true],
    ["app path on a subdomain", "/search?q=a", onAcme, "https://gooo.pl/search?q=a", true],
    ["apex home on a subdomain", "/", onAcme, "https://gooo.pl/", true],
    ["slug without a subdomain on a subdomain", "/mail/groups", onAcme, "https://gooo.pl/mail/groups", true],
    ["apex app path", "/search?q=a", onApex, "/search?q=a", false],
    ["apex slug without a subdomain", "/mail/groups", onApex, "/mail/groups", false],
    ["apex Organization path", "/acme/groups#h", onApex, "https://acme.gooo.pl/groups#h", true],
    [
      "dev port kept",
      "/acme",
      { config: LVH, currentLabel: null },
      "http://acme.lvh.me:5174/",
      true,
    ],
  ])("%s", (_label, input, publicHost, href, crossHost) => {
    expect(resolveHref(input, publicHost)).toEqual({ href, crossHost });
  });
});

describe("publicUrl", () => {
  it.each<[string, PublicHostConfig, string]>([
    ["/acme", GOOO, "https://acme.gooo.pl/"],
    ["/acme/event/1?x=1", GOOO, "https://acme.gooo.pl/event/1?x=1"],
    ["/mail/groups", GOOO, "https://gooo.pl/mail/groups"],
    ["/search", GOOO, "https://gooo.pl/search"],
    ["/acme/groups", LVH, "http://acme.lvh.me:5174/groups"],
  ])("%s → %s", (path, config, expected) => {
    expect(publicUrl(path, config)).toBe(expected);
  });

  it("falls back to the given origin with the feature off", () => {
    expect(publicUrl("/acme/groups", DISABLED_PUBLIC_HOST, "http://localhost:5174")).toBe(
      "http://localhost:5174/acme/groups",
    );
  });
});

describe("previewSlug", () => {
  it.each<[string, string]>([
    ["Żłobek Świętej Łąki", "zlobek-swietej-laki"],
    ["  Café & Co!  ", "cafe-co"],
    ["", "organizacja"],
    ["!!!", "organizacja"],
    ["Mail", "mail-2"],
    ["groups", "groups-2"],
    ["k-0123456789ab", "k-0123456789ab-2"],
    ["0f8b2c3e-1d2a-4b5c-8d9e-0a1b2c3d4e5f", "0f8b2c3e-1d2a-4b5c-8d9e-0a1b2c3d4e5f-2"],
    ["0f8b2c3e1d2a4b5c8d9e0a1b2c3d4e5f", "0f8b2c3e1d2a4b5c8d9e0a1b2c3d4e5f-2"],
  ])("%s → %s", (name, expected) => {
    expect(previewSlug(name)).toBe(expected);
  });

  it("caps at 63 characters without a trailing hyphen", () => {
    const capped = previewSlug(`${"a".repeat(62)} bcd`);
    expect(capped).toBe("a".repeat(62));
    expect(previewSlug("b".repeat(80))).toBe("b".repeat(63));
  });
});
