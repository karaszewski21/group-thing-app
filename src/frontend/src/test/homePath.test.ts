import { describe, expect, it } from "vitest";
import { adminHomePath, homePath } from "../auth/homePath";

describe("adminHomePath", () => {
  it.each([
    [["ADMIN"], "/admin/analytics"],
    [["READ", "ADMIN", "PLUGIN_MANAGEMENT"], "/admin/analytics"],
    [["PLUGIN_MANAGEMENT"], "/admin/products"],
    [["EDIT", "PLUGIN_MANAGEMENT"], "/admin/products"],
  ])("permissions %j open the admin panel on %s", (permissions, expected) => {
    expect(adminHomePath(permissions)).toBe(expected);
  });
});

describe("homePath", () => {
  it.each([
    [["ADMIN"], "/admin/analytics"],
    [["EDIT", "PLUGIN_MANAGEMENT"], "/admin/products"],
    [["EDIT"], "/"],
    [[], "/"],
  ])("permissions %j land on %s", (permissions, expected) => {
    expect(homePath(permissions)).toBe(expected);
  });
});
