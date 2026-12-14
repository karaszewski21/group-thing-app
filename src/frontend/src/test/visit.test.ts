import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** A fresh module, so each test starts without a visit id. */
async function loadVisit() {
  vi.resetModules();
  return import("../features/analytics/visit");
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("visit id", () => {
  it("keeps one random v4 id for the module's life, without storage or cookies", async () => {
    const { getVisitId, visitHeaders } = await loadVisit();

    const id = getVisitId();

    expect(id).toMatch(V4);
    expect(getVisitId()).toBe(id);
    expect(visitHeaders()).toEqual({ "X-Visit-Id": id });
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(document.cookie).toBe("");
  });

  it("builds a v4 id from getRandomValues on an insecure origin without randomUUID", async () => {
    vi.stubGlobal("crypto", {
      getRandomValues: (bytes: Uint8Array) => bytes.fill(0xff),
    });
    const { getVisitId } = await loadVisit();

    expect(getVisitId()).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff");
  });

  it.each([
    ["missing", undefined],
    [
      "throwing",
      {
        randomUUID: () => {
          throw new Error("boom");
        },
        getRandomValues: () => {
          throw new Error("boom");
        },
      },
    ],
  ])("returns no header without throwing when crypto is %s", async (_label, crypto) => {
    vi.stubGlobal("crypto", crypto);
    const { visitHeaders } = await loadVisit();

    expect(visitHeaders()).toEqual({});
  });
});
