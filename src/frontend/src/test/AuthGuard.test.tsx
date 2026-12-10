import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthGuard } from "../auth/AuthGuard";
import { homePath } from "../auth/homePath";
import { replaceDocument } from "../routing/documentNavigation";
import { PublicHostContext } from "../routing/publicHostContext";
import { parsePublicHost } from "../routing/subdomains";
import { getTestRouter, renderWithRoute } from "./renderWithRoute";

vi.mock("../auth/AuthContext", () => ({
  useAuth: () => ({ token: "valid.jwt.token", permissions: [] }),
}));

vi.mock("../routing/documentNavigation", () => ({ replaceDocument: vi.fn() }));

beforeEach(() => {
  vi.mocked(replaceDocument).mockReset();
});

function renderAt(initialRoute: string) {
  return renderWithRoute(
    <AuthGuard requireAuth={false}>
      <div>LOGIN</div>
    </AuthGuard>,
    { url: initialRoute, pattern: "/login" },
  );
}

describe("AuthGuard requireAuth={false}", () => {
  it("sends a logged-in visitor straight to a safe returnTo", () => {
    renderAt(`/login?returnTo=${encodeURIComponent("/zajecia/group/7/term/9")}`);
    expect(replaceDocument).toHaveBeenCalledExactlyOnceWith("/zajecia/group/7/term/9");
    expect(screen.queryByText("LOGIN")).not.toBeInTheDocument();
  });

  // The client router keeps a protected URL's route as the proxy answered a
  // guest (a redirect to /login); a client navigation would replay it.
  it("leaves the client router: a full page load, no router navigation", () => {
    renderAt(`/login?returnTo=${encodeURIComponent("/add/wanted?name=kask&radius=10")}`);
    expect(replaceDocument).toHaveBeenCalledExactlyOnceWith("/add/wanted?name=kask&radius=10");
    expect(getTestRouter().calls).toEqual([]);
  });

  it("without returnTo goes to the role's home", () => {
    renderAt("/login");
    expect(replaceDocument).toHaveBeenCalledExactlyOnceWith("/");
    expect(screen.queryByText("LOGIN")).not.toBeInTheDocument();
  });

  it.each(["https://evil.example", "//evil.example", "/\\evil.example"])(
    "ignores returnTo=%s and goes to the role's home",
    (returnTo) => {
      renderAt(`/login?returnTo=${encodeURIComponent(returnTo)}`);
      expect(replaceDocument).toHaveBeenCalledExactlyOnceWith("/");
    },
  );
});

describe("AuthGuard requireAuth={false} with Organization subdomains", () => {
  function renderOnApex(initialRoute: string) {
    return renderWithRoute(
      <PublicHostContext.Provider value={{ config: parsePublicHost("https://gooo.pl"), currentLabel: null }}>
        <AuthGuard requireAuth={false}>
          <div>LOGIN</div>
        </AuthGuard>
      </PublicHostContext.Provider>,
      { url: initialRoute, pattern: "/login" },
    );
  }

  it("goes back to an absolute returnTo on an Organization subdomain with a full page load", () => {
    renderOnApex(`/login?returnTo=${encodeURIComponent("https://acme.gooo.pl/event/e-1?x=1")}`);
    expect(replaceDocument).toHaveBeenCalledExactlyOnceWith("https://acme.gooo.pl/event/e-1?x=1");
  });

  it.each([
    "https://acme.evil.example/event/e-1",
    "https://evil.gooo.pl.example/",
    "https://mail.gooo.pl/",
    "http://acme.gooo.pl/",
    "https://acme.gooo.pl:8443/",
    "https://user@acme.gooo.pl/",
  ])("ignores returnTo=%s and goes to the role's home", (returnTo) => {
    renderOnApex(`/login?returnTo=${encodeURIComponent(returnTo)}`);
    expect(replaceDocument).toHaveBeenCalledExactlyOnceWith("/");
  });
});

describe("homePath", () => {
  it.each([
    [["ADMIN"], "/admin/products"],
    [["EDIT", "PLUGIN_MANAGEMENT"], "/admin/products"],
    [["EDIT"], "/"],
    [[], "/"],
  ])("permissions %j land on %s", (permissions, expected) => {
    expect(homePath(permissions)).toBe(expected);
  });
});
