import { fireEvent, render, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ShareButton } from "../features/organization-public/blocks/ShareButton";
import { usePublicUrl } from "../lib/usePublicUrl";
import { PublicHostContext } from "../routing/publicHostContext";
import { DISABLED_PUBLIC_HOST, parsePublicHost, type PublicHost } from "../routing/subdomains";

const ON: PublicHost = { config: parsePublicHost("https://gooo.pl"), currentLabel: null };
const OFF: PublicHost = { config: DISABLED_PUBLIC_HOST, currentLabel: null };

function withHost(publicHost: PublicHost) {
  return function PublicHostWrapper({ children }: { children: ReactNode }) {
    return <PublicHostContext.Provider value={publicHost}>{children}</PublicHostContext.Provider>;
  };
}

describe("usePublicUrl", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("gives an Organization path its subdomain URL", () => {
    const { result } = renderHook(() => usePublicUrl(), { wrapper: withHost(ON) });

    expect(result.current("/acme/event/ev-1")).toBe("https://acme.gooo.pl/event/ev-1");
    expect(result.current("/acme")).toBe("https://acme.gooo.pl/");
  });

  it("gives an app path the apex origin", () => {
    const { result } = renderHook(() => usePublicUrl(), { wrapper: withHost(ON) });

    expect(result.current("/krag/group/g-1/term/t-1#code=AB12")).toBe("https://gooo.pl/krag/group/g-1/term/t-1#code=AB12");
  });

  it("falls back to the page origin with the feature off", () => {
    const { result } = renderHook(() => usePublicUrl(), { wrapper: withHost(OFF) });

    expect(result.current("/acme/groups")).toBe(`${window.location.origin}/acme/groups`);
  });

  it("ShareButton copies the subdomain URL", async () => {
    vi.stubGlobal("navigator", { ...navigator, share: undefined, clipboard: { writeText: vi.fn(() => Promise.resolve()) } });
    const { getByRole } = render(<ShareButton slug="acme" name="Acme" label="Udostępnij" className="" />, {
      wrapper: withHost(ON),
    });

    fireEvent.click(getByRole("button", { name: /Udostępnij/ }));

    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith("https://acme.gooo.pl/"));
  });
});
