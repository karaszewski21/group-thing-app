import { fireEvent, screen } from "@testing-library/react";
import { useLayoutEffect } from "react";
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

type Auth = ReturnType<typeof useAuth>;

let auth: Auth | null = null;

function AuthProbe() {
  const value = useAuth();
  useLayoutEffect(() => {
    auth = value;
  });
  return null;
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

describe("AuthProvider raw auth fetches", () => {
  it.each<[string, (value: Auth) => Promise<unknown>, string]>([
    ["login", (value) => value.login("ania@example.pl", "secret"), "/api/auth/login"],
    ["register", (value) => value.register({ email: "ania@example.pl", password: "secret" }), "/api/auth/register"],
    ["Google", (value) => value.loginWithGoogle("credential"), "/api/auth/google"],
  ])("sends the visit id with the %s request", async (_label, call, url) => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: "nie" }), { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);
    renderWithRoute(
      <AuthProvider initialSession={null}>
        <AuthProbe />
      </AuthProvider>,
      { url: "/login", pattern: "/login" },
    );

    await expect(call(auth as Auth)).rejects.toBeDefined();

    const [calledUrl, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
    expect(calledUrl).toBe(url);
    expect((init.headers as Record<string, string>)["X-Visit-Id"]).toMatch(/^[0-9a-f-]{36}$/);
  });
});
