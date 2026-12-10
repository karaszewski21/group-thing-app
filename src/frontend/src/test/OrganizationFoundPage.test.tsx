import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import * as organizationsApi from "../api/organizations";
import { OrganizationFoundPage } from "../features/organization-public/OrganizationFoundPage";
import { assignDocument } from "../routing/documentNavigation";
import { PublicHostContext } from "../routing/publicHostContext";
import { DISABLED_PUBLIC_HOST, parsePublicHost, type PublicHost } from "../routing/subdomains";
import { createQueryWrapper } from "./queryClient";
import { getTestLocation, getTestRouter, renderWithRoute } from "./renderWithRoute";

const reloadPanel = vi.fn();
vi.mock("../features/panel/appDataStore", () => ({ usePanelReload: () => reloadPanel }));
vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ token: "tok" }) }));

vi.mock("../routing/documentNavigation", () => ({ assignDocument: vi.fn(), replaceDocument: vi.fn() }));

vi.mock("../api/organizations", () => ({
  getMyOrganization: vi.fn(),
  createMyOrganization: vi.fn(),
  getMyOrganizationStats: vi.fn(),
  getAdminOrganizationStats: vi.fn(),
}));

const ORGANIZATION: organizationsApi.MyOrganizationResponse = {
  id: "7",
  party_id: "3",
  name: "Muzyczne Skrzaty",
  slug: "muzyczne-skrzaty",
  primary_color: null,
  accent_color: null,
  page_layout: "CLASSIC",
  palette_preset: null,
  description: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  media: [],
};

const ON: PublicHost = { config: parsePublicHost("https://gooo.pl"), currentLabel: null };
const OFF: PublicHost = { config: DISABLED_PUBLIC_HOST, currentLabel: null };

function renderPage(publicHost: PublicHost = OFF) {
  const QueryWrapper = createQueryWrapper();
  return renderWithRoute(<OrganizationFoundPage />, {
    url: "/organization",
    pattern: "/organization",
    routes: {
      "/:slug": <p>Strona organizacji</p>,
    },
    wrapper: ({ children }) => (
      <PublicHostContext.Provider value={publicHost}>
        <QueryWrapper>{children}</QueryWrapper>
      </PublicHostContext.Provider>
    ),
  });
}

function notFounded() {
  vi.mocked(organizationsApi.getMyOrganization).mockRejectedValue(new ApiError(404, "Not Found", null));
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("OrganizationFoundPage", () => {
  it("sends an existing owner to their page, where the name is edited", async () => {
    vi.mocked(organizationsApi.getMyOrganization).mockResolvedValue(ORGANIZATION);
    renderPage();

    await waitFor(() =>
      expect(getTestLocation()).toEqual({ pathname: "/muzyczne-skrzaty", search: "" }),
    );
    expect(getTestRouter().calls.at(-1)).toMatchObject({ method: "replace" });
  });

  it("founds an organization, reloads the panel and opens its page on the subdomain with the welcome", async () => {
    notFounded();
    vi.mocked(organizationsApi.createMyOrganization).mockResolvedValue(ORGANIZATION);
    renderPage(ON);

    const name = await screen.findByLabelText("Nazwa organizacji");
    const submit = screen.getByRole("button", { name: "Załóż organizację" });
    expect(submit).toBeDisabled();
    fireEvent.change(name, { target: { value: "Muzyczne Skrzaty" } });
    fireEvent.click(submit);

    await waitFor(() => expect(assignDocument).toHaveBeenCalledWith("https://muzyczne-skrzaty.gooo.pl/?welcome=1"));
    expect(organizationsApi.createMyOrganization).toHaveBeenCalledWith({ name: "Muzyczne Skrzaty" });
    expect(reloadPanel).toHaveBeenCalledTimes(1);
  });

  it("with the feature off opens the page on this host with the welcome", async () => {
    notFounded();
    vi.mocked(organizationsApi.createMyOrganization).mockResolvedValue(ORGANIZATION);
    renderPage(OFF);

    fireEvent.change(await screen.findByLabelText("Nazwa organizacji"), { target: { value: "Muzyczne Skrzaty" } });
    fireEvent.click(screen.getByRole("button", { name: "Załóż organizację" }));

    await waitFor(() =>
      expect(assignDocument).toHaveBeenCalledWith(`${window.location.origin}/muzyczne-skrzaty?welcome=1`),
    );
  });

  it("previews the subdomain address under the name, with -2 for a reserved name", async () => {
    notFounded();
    renderPage(ON);

    const name = await screen.findByLabelText("Nazwa organizacji");
    expect(screen.queryByText(/Twoja strona będzie pod adresem/)).not.toBeInTheDocument();

    fireEvent.change(name, { target: { value: "Muzyczne Skrzaty" } });
    const hint = screen.getByText(/Twoja strona będzie pod adresem/);
    expect(hint).toHaveTextContent(
      "Twoja strona będzie pod adresem muzyczne-skrzaty.gooo.pl (ostateczny adres nadamy po założeniu).",
    );
    expect(within(hint).getByText("muzyczne-skrzaty.gooo.pl").tagName).toBe("B");
    expect(name).toHaveAttribute("aria-describedby", hint.id);

    fireEvent.change(name, { target: { value: "Mail" } });
    expect(screen.getByText("mail-2.gooo.pl")).toBeInTheDocument();
  });

  it("shows no address hint with the feature off", async () => {
    notFounded();
    renderPage(OFF);

    fireEvent.change(await screen.findByLabelText("Nazwa organizacji"), { target: { value: "Muzyczne Skrzaty" } });

    expect(screen.queryByText(/Twoja strona będzie pod adresem/)).not.toBeInTheDocument();
  });

  it("keeps the form with the server's message when the name is rejected", async () => {
    const rejection = "Nazwa organizacji narusza zasady społeczności. Zmień ją i spróbuj ponownie.";
    vi.mocked(organizationsApi.getMyOrganization).mockRejectedValue(new ApiError(404, "Not Found", null));
    vi.mocked(organizationsApi.createMyOrganization).mockRejectedValue(
      new ApiError(400, "Bad Request", { message: rejection }),
    );
    renderPage();

    fireEvent.change(await screen.findByLabelText("Nazwa organizacji"), { target: { value: "Zła nazwa" } });
    fireEvent.click(screen.getByRole("button", { name: "Załóż organizację" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(rejection);
    expect(screen.getByLabelText("Nazwa organizacji")).toHaveValue("Zła nazwa");
    expect(getTestLocation().pathname).toBe("/organization");
    expect(reloadPanel).not.toHaveBeenCalled();
  });
});
