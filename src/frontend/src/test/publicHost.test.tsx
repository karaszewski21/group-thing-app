import { render, renderHook } from "@testing-library/react";
import { useLayoutEffect, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PublicHostProvider } from "../app/providers";
import { computeCurrentLabel, publicHostForRequest } from "../lib/publicHostServer";
import { usePublicHost } from "../routing/publicHostContext";
import { browserPublicHost, setBrowserPublicHost } from "../routing/publicHostStore";
import { DISABLED_PUBLIC_HOST, parsePublicHost, type PublicHost } from "../routing/subdomains";

const headersMock = vi.hoisted(() => ({ host: null as string | null }));

vi.mock("next/headers", () => ({
  headers: async () => new Headers(headersMock.host === null ? {} : { host: headersMock.host }),
}));

const CONFIG = parsePublicHost("https://gooo.pl");
const ACME: PublicHost = { config: CONFIG, currentLabel: "acme" };
const OFF: PublicHost = { config: DISABLED_PUBLIC_HOST, currentLabel: null };

describe("public host", () => {
  beforeEach(() => {
    setBrowserPublicHost(OFF);
  });

  afterEach(() => {
    setBrowserPublicHost(OFF);
    vi.unstubAllEnvs();
    headersMock.host = null;
  });

  it("store defaults to feature off and returns what was set", () => {
    expect(browserPublicHost()).toEqual(OFF);
    setBrowserPublicHost(ACME);
    expect(browserPublicHost()).toBe(ACME);
  });

  it("provider writes the store before a child layout effect runs", () => {
    const seen: PublicHost[] = [];
    function Child() {
      useLayoutEffect(() => {
        seen.push(browserPublicHost());
      }, []);
      return null;
    }
    render(
      <PublicHostProvider publicHost={ACME}>
        <Child />
      </PublicHostProvider>,
    );
    expect(seen).toEqual([ACME]);
  });

  it("usePublicHost returns the provided value, feature off without a provider", () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <PublicHostProvider publicHost={ACME}>{children}</PublicHostProvider>
    );
    expect(renderHook(() => usePublicHost(), { wrapper }).result.current).toEqual(ACME);
    expect(renderHook(() => usePublicHost()).result.current).toEqual(OFF);
  });

  it.each([
    ["acme.gooo.pl", "acme"],
    ["ACME.gooo.pl:443", "acme"],
    ["gooo.pl", null],
    ["www.gooo.pl", null],
    ["mail.gooo.pl", null],
    ["a.b.gooo.pl", null],
    ["acme.other.pl", null],
    [null, null],
  ])("computeCurrentLabel(%s) is %s", (host, label) => {
    expect(computeCurrentLabel(host, CONFIG)).toBe(label);
    expect(computeCurrentLabel(host, DISABLED_PUBLIC_HOST)).toBeNull();
  });

  it("publicHostForRequest reads the variable at runtime and the request host", async () => {
    vi.stubEnv("APP_PUBLIC_BASE_URL", "http://lvh.me:5174");
    headersMock.host = "acme.lvh.me:5174";
    expect(await publicHostForRequest()).toEqual({ config: parsePublicHost("http://lvh.me:5174"), currentLabel: "acme" });

    vi.stubEnv("APP_PUBLIC_BASE_URL", "");
    expect(await publicHostForRequest()).toEqual(OFF);
  });
});
