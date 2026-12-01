import { describe, expect, it } from "vitest";
import { parseContext } from "../plugin-sdk/context";

const BASE = { pluginId: "scenes", pluginName: "Sceny", hostOrigin: "http://localhost:5173" };

function contextString(extra: Record<string, unknown>): string {
  return `RENDER${JSON.stringify({ ...BASE, ...extra })}`;
}

describe("Plugin SDK context target and id", () => {
  it.each(["group", "term"] as const)("keeps target %s and a string id", (target) => {
    const ctx = parseContext(contextString({ target, id: "6a1f2e3d-4c5b-4a69-8877-665544332211" }));

    expect(ctx.target).toBe(target);
    expect(ctx.id).toBe("6a1f2e3d-4c5b-4a69-8877-665544332211");
  });

  it.each<[string, Record<string, unknown>]>([
    ["an unknown target", { target: "event", id: "abc" }],
    ["a non-string target", { target: 1, id: "abc" }],
  ])("drops %s and keeps the id", (_label, extra) => {
    const ctx = parseContext(contextString(extra));

    expect(ctx).not.toHaveProperty("target");
    expect(ctx.id).toBe("abc");
  });

  it("drops a non-string id", () => {
    const ctx = parseContext(contextString({ target: "group", id: 42 }));

    expect(ctx.target).toBe("group");
    expect(ctx).not.toHaveProperty("id");
  });

  it("leaves a context without target and id unchanged", () => {
    const ctx = parseContext(contextString({}));

    expect(ctx).toEqual({ extensionPoint: "RENDER", ...BASE });
    expect(ctx).not.toHaveProperty("target");
    expect(ctx).not.toHaveProperty("id");
  });
});
