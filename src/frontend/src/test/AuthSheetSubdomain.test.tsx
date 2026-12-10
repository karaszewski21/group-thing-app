import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthSheet } from "../features/auth/AuthSheet";
import { PublicHostContext } from "../routing/publicHostContext";
import { DISABLED_PUBLIC_HOST, parsePublicHost, type PublicHost } from "../routing/subdomains";

vi.mock("../features/auth/AuthTabs", () => ({ AuthTabs: () => <div>FORMULARZ LOGOWANIA</div> }));

const CONFIG = parsePublicHost("https://gooo.pl");
const ON_ACME: PublicHost = { config: CONFIG, currentLabel: "acme" };
const ON_APEX: PublicHost = { config: CONFIG, currentLabel: null };
const CURRENT_URL = "https://acme.gooo.pl/event/e-1?x=1";
const RETURN_TO = encodeURIComponent(CURRENT_URL);

function renderSheet(publicHost: PublicHost, initialTab: "login" | "register" = "login") {
  return render(
    <PublicHostContext.Provider value={publicHost}>
      <AuthSheet message="Zaloguj się, aby zapisać się na wydarzenie." initialTab={initialTab} onClose={vi.fn()} />
    </PublicHostContext.Provider>,
  );
}

beforeEach(() => {
  vi.stubGlobal("location", { href: CURRENT_URL, origin: "https://acme.gooo.pl" });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AuthSheet on an Organization subdomain", () => {
  it("explains that logging in happens on the base host and links there with returnTo", () => {
    renderSheet(ON_ACME);
    const dialog = screen.getByRole("dialog");

    expect(within(dialog).getByRole("heading", { name: "Potrzebne konto" })).toBeInTheDocument();
    expect(within(dialog).getByText("Zaloguj się, aby zapisać się na wydarzenie.")).toBeInTheDocument();
    expect(dialog).toHaveTextContent("Logowanie odbywa się na gooo.pl. Po zalogowaniu wrócisz od razu na tę stronę.");
    expect(within(dialog).queryByText("FORMULARZ LOGOWANIA")).not.toBeInTheDocument();

    const links = within(dialog).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["Zaloguj się na gooo.pl", "Załóż konto na gooo.pl"]);
    expect(links[0]).toHaveAttribute("href", `https://gooo.pl/login?returnTo=${RETURN_TO}`);
    expect(links[1]).toHaveAttribute("href", `https://gooo.pl/login?mode=register&returnTo=${RETURN_TO}`);
  });

  it("puts the register link first when the sheet opens on that tab", () => {
    renderSheet(ON_ACME, "register");

    const links = within(screen.getByRole("dialog")).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["Załóż konto na gooo.pl", "Zaloguj się na gooo.pl"]);
  });

  it.each([
    ["the apex", ON_APEX],
    ["the feature off", { config: DISABLED_PUBLIC_HOST, currentLabel: null }],
  ])("keeps the login and register forms on %s", (_label, publicHost) => {
    renderSheet(publicHost);
    const dialog = screen.getByRole("dialog");

    expect(within(dialog).getByText("FORMULARZ LOGOWANIA")).toBeInTheDocument();
    expect(within(dialog).queryByRole("link")).not.toBeInTheDocument();
  });
});
