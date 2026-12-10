import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getMyProfile } from "../api/people";
import { AuthProvider, useAuth } from "../auth/AuthContext";
import { PublicHostContext } from "../routing/publicHostContext";
import { DISABLED_PUBLIC_HOST, parsePublicHost, type PublicHost } from "../routing/subdomains";
import { renderWithRoute } from "./renderWithRoute";

vi.mock("../api/people", () => ({ getMyProfile: vi.fn() }));

const CONFIG = parsePublicHost("https://gooo.pl");

function LogoutButton() {
  const { logout } = useAuth();
  return (
    <button type="button" onClick={logout}>
      Wyloguj
    </button>
  );
}

function logoutOn(publicHost: PublicHost): string {
  renderWithRoute(
    <PublicHostContext.Provider value={publicHost}>
      <AuthProvider initialSession={null}>
        <LogoutButton />
      </AuthProvider>
    </PublicHostContext.Provider>,
    { url: "/event/e-1", pattern: "/event/:id" },
  );
  const location = { href: "https://acme.gooo.pl/event/e-1" };
  vi.stubGlobal("location", location);
  fireEvent.click(screen.getByRole("button", { name: "Wyloguj" }));
  return location.href;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getMyProfile).mockRejectedValue(new Error("no session"));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AuthProvider logout", () => {
  it("sends a subdomain visitor to the login page on the apex", () => {
    expect(logoutOn({ config: CONFIG, currentLabel: "acme" })).toBe("https://gooo.pl/login");
  });

  it.each([
    ["the apex", { config: CONFIG, currentLabel: null }],
    ["the feature off", { config: DISABLED_PUBLIC_HOST, currentLabel: null }],
  ])("stays on the same host on %s", (_label, publicHost: PublicHost) => {
    expect(logoutOn(publicHost)).toBe("/login");
  });
});
