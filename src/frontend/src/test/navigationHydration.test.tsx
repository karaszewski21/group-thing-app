import { act } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Link, useAppPathname, useAppSearchParams } from "../routing/navigation";
import { PublicHostContext } from "../routing/publicHostContext";
import { parsePublicHost, type PublicHost } from "../routing/subdomains";
import { resetMockNavigation } from "./navigationMock";

/* Next may report a rewritten route's pathname as `/acme/groups` on the
 * server and as the browser's `/groups` on the client; the facade has to
 * render the same markup for both. */

const ON_ACME: PublicHost = { config: parsePublicHost("https://gooo.pl"), currentLabel: "acme" };

function Chrome() {
  const pathname = useAppPathname();
  const [searchParams] = useAppSearchParams();
  return (
    <nav>
      <p>
        {pathname} {searchParams.get("x") ?? "-"}
      </p>
      <Link to="?x=1">Filtr</Link>
      <Link to="/acme/event/e-1">Wydarzenie</Link>
      <Link to="/acme">Strona główna</Link>
      <Link to="/search">Szukaj</Link>
    </nav>
  );
}

const page = (
  <PublicHostContext.Provider value={ON_ACME}>
    <Chrome />
  </PublicHostContext.Provider>
);

function rewrittenOnServer(): string {
  resetMockNavigation("/acme/groups", ["/:slug/groups"]);
  return renderToString(page);
}

function browserPathname(): void {
  resetMockNavigation("/groups", ["/:slug/groups"], { rewrittenPrefix: "/acme" });
}

describe("navigation facade hydration on a subdomain", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("renders the same markup whether usePathname reports the rewritten or the browser pathname", () => {
    const server = rewrittenOnServer();
    browserPathname();
    const client = renderToString(page);

    expect(client).toBe(server);
    expect(server).toContain("/acme/groups");
    expect(server).toContain('href="/groups?x=1"');
    expect(server).toContain('href="/event/e-1"');
    expect(server).toContain('href="/"');
    expect(server).toContain('href="https://gooo.pl/search"');
  });

  it("hydrates the server markup in the browser without a hydration error", async () => {
    const consoleError = vi.spyOn(console, "error");
    const onRecoverableError = vi.fn();
    const container = document.createElement("div");
    container.innerHTML = rewrittenOnServer();
    document.body.appendChild(container);
    browserPathname();

    const root = await act(async () => hydrateRoot(container, page, { onRecoverableError }));

    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
    expect(container.querySelector("a")).toHaveAttribute("href", "/groups?x=1");
    act(() => root.unmount());
  });
});
