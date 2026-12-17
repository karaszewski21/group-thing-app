import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function source(...path: string[]): string {
  return readFileSync(resolve(process.cwd(), "src", ...path), "utf8");
}

describe("self-hosted fonts", () => {
  it("loads no font from Google's servers in the root layout", () => {
    const layout = source("app", "layout.tsx");
    expect(layout).not.toContain("fonts.googleapis.com");
    expect(layout).not.toContain("fonts.gstatic.com");
  });

  it("uses the next/font CSS variables in the Tailwind and Chakra font stacks", () => {
    const css = source("app", "globals.css");
    expect(css).toMatch(/--font-serif:\s*var\(--font-bricolage\)/);
    expect(css).toMatch(/--font-sans:\s*var\(--font-figtree\)/);

    const system = source("theme", "system.ts");
    expect(system).not.toMatch(/'Figtree'|'Bricolage Grotesque'/);
    expect(system.match(/var\(--font-figtree\)/g)).toHaveLength(2);
    expect(system.match(/var\(--font-bricolage\)/g)).toHaveLength(2);
  });
});
