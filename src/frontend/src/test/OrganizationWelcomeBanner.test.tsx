import { fireEvent, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OrganizationWelcomeBanner } from "../features/organization-public/OrganizationWelcomeBanner";
import { PublicHostContext } from "../routing/publicHostContext";
import { parsePublicHost, type PublicHost } from "../routing/subdomains";
import { getTestLocation, getTestRouter, renderWithRoute } from "./renderWithRoute";

// On the Organization's subdomain, where the browser shows `/` for `/muzyczne-skrzaty`.
const ON_SUBDOMAIN: PublicHost = { config: parsePublicHost("https://gooo.pl"), currentLabel: "muzyczne-skrzaty" };

function HostWrapper({ children }: { children: ReactNode }) {
  return <PublicHostContext.Provider value={ON_SUBDOMAIN}>{children}</PublicHostContext.Provider>;
}

function renderAt(url: string) {
  return renderWithRoute(<OrganizationWelcomeBanner slug="muzyczne-skrzaty" />, {
    url,
    pattern: "*",
    wrapper: HostWrapper,
  });
}

describe("OrganizationWelcomeBanner", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("welcomes the new owner with the address and strips the one-shot param, keeping the others", async () => {
    renderAt("/?welcome=1&design=1");

    expect(screen.getByText("🎉 Twoja organizacja jest gotowa")).toBeInTheDocument();
    expect(screen.getByText("Ma własny adres — możesz go wysłać rodzicom albo wkleić na plakat.")).toBeInTheDocument();
    expect(screen.getByText("muzyczne-skrzaty.gooo.pl")).toBeInTheDocument();

    await waitFor(() => expect(getTestLocation()).toEqual({ pathname: "/", search: "?design=1" }));
    expect(getTestRouter().calls.at(-1)).toMatchObject({ method: "replace", scroll: false });
    // Stays for this page view once the param is gone.
    expect(screen.getByText("🎉 Twoja organizacja jest gotowa")).toBeInTheDocument();
  });

  it("copies the full URL and confirms in a status", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    renderAt("/?welcome=1");

    fireEvent.click(screen.getByRole("button", { name: "Kopiuj" }));

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("✓ Skopiowano"));
    expect(writeText).toHaveBeenCalledWith("https://muzyczne-skrzaty.gooo.pl/");
  });

  it("renders nothing without the param", () => {
    renderAt("/");

    expect(screen.queryByText("🎉 Twoja organizacja jest gotowa")).not.toBeInTheDocument();
    expect(getTestRouter().calls).toEqual([]);
  });
});
