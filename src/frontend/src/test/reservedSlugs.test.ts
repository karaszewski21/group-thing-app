import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { RESERVED_SLUGS } from "../routing/reservedSlugs";
import { SUBDOMAIN_RESERVED_LABELS } from "../routing/subdomains";
import { appPages } from "./appRoutes";

/** The double-quoted entries of the backend's `RESERVED_SLUGS = frozenset({...})` literal. */
function backendReservedSlugs(): string[] {
  const source = readFileSync(resolve(process.cwd(), "../backend/app/organizations/slugs.py"), "utf8");
  const literal = source.match(/RESERVED_SLUGS[^=]*=\s*frozenset\(\s*\{([\s\S]*?)\}\s*\)/);
  expect(literal, "RESERVED_SLUGS literal not found in slugs.py").not.toBeNull();
  const withoutComments = literal![1]
    .split("\n")
    .map((line) => line.replace(/#.*$/, ""))
    .join("\n");
  return Array.from(withoutComments.matchAll(/"([^"]*)"/g), (match) => match[1]);
}

describe("reserved slugs", () => {
  it("lists every top-level static segment of the route tree", () => {
    const topLevel = new Set(
      appPages()
        .map((page) => page.pattern.split("/")[1])
        .filter((segment) => segment !== "" && !segment.startsWith(":")),
    );
    expect([...topLevel].sort()).toEqual([...RESERVED_SLUGS].sort());
  });

  it("reserves the e-mail link pages", () => {
    expect(RESERVED_SLUGS).toEqual(expect.arrayContaining(["verify-email", "reset-password", "unsubscribe"]));
  });

  it("reserves the scene library on both stacks", () => {
    expect(RESERVED_SLUGS).toContain("scenes");
    expect(backendReservedSlugs()).toContain("scenes");
  });

  it("reserves the privacy page in all three lists", () => {
    expect(RESERVED_SLUGS).toContain("privacy");
    expect(backendReservedSlugs()).toContain("privacy");
    expect(SUBDOMAIN_RESERVED_LABELS.has("privacy")).toBe(true);
  });

  it("reserves the help, terms and cookie policy pages in all three lists", () => {
    for (const slug of ["pomoc", "regulamin", "cookies"]) {
      expect(RESERVED_SLUGS, slug).toContain(slug);
      expect(backendReservedSlugs(), slug).toContain(slug);
      expect(SUBDOMAIN_RESERVED_LABELS.has(slug), slug).toBe(true);
    }
  });

  it("is reserved by the backend too", () => {
    const backend = backendReservedSlugs();
    expect(backend).toContain("home");
    for (const slug of RESERVED_SLUGS) expect(backend, slug).toContain(slug);
  });

  it("reserves exactly the backend's labels as subdomains", () => {
    expect([...SUBDOMAIN_RESERVED_LABELS].sort()).toEqual([...new Set(backendReservedSlugs())].sort());
  });
});
