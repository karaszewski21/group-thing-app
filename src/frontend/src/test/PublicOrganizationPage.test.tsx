import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { ApiError } from "../api/client";
import * as mediaApi from "../api/media";
import * as organizationsApi from "../api/organizations";
import { buildOrgThemeVars } from "../theme/orgPalette";
import { findPreset } from "../theme/palettes";
import { ownerRouteElement } from "./itemRoute";
import { classicLayout } from "./organizationLayoutFixtures";
import { createQueryWrapper } from "./queryClient";
import { getTestLocation, renderWithRoute } from "./renderWithRoute";

let mockAuth: { token: string | null; permissions: string[] };
vi.mock("../auth/AuthContext", () => ({ useAuth: () => mockAuth }));

vi.mock("../api/organizations", () => ({
  getPublicOrganization: vi.fn(),
  getMyOrganization: vi.fn(),
  updateOrganization: vi.fn(),
  getOrganizationLayout: vi.fn(),
  getMyOrganizationStats: vi.fn(),
  getAdminOrganizationStats: vi.fn(),
}));

vi.mock("../api/media", () => ({
  uploadMedia: vi.fn(),
  deleteMedia: vi.fn(),
  reorderGallery: vi.fn(),
}));

async function renderAt(path: string) {
  return renderWithRoute(await ownerRouteElement(path), {
    url: path,
    pattern: "/:slug",
    wrapper: createQueryWrapper(),
  });
}

function themeScope(element: HTMLElement): HTMLElement {
  const scope = element.closest<HTMLElement>("[data-organizer-theme]");
  if (!scope) throw new Error("no OrganizerThemeScope around the element");
  return scope;
}

const ORGANIZATION = {
  slug: "muzyczne-skrzaty",
  name: "Muzyczne Skrzaty",
  primary_color: null,
  accent_color: null,
  page_layout: "CLASSIC",
  palette_preset: null,
  description: null,
  logo: null,
  avatar: null,
  cover: null,
  gallery: [],
};

const MY_ORGANIZATION = {
  id: "org-1",
  party_id: "party-1",
  name: "Muzyczne Skrzaty",
  slug: "muzyczne-skrzaty",
  primary_color: null,
  accent_color: null,
  page_layout: "CLASSIC",
  palette_preset: null,
  description: null,
  created_at: "2026-10-01T10:00:00Z",
  updated_at: "2026-10-01T10:00:00Z",
  media: [],
};

const DIRECTORY = classicLayout();

const STATS: organizationsApi.OrganizationOwnerStats = {
  has_past_meetings: true,
  attendees: { all_time: 146, last_30_days: 38 },
  returning: { all_time: 52, last_30_days: 21 },
  items_given: { all_time: 310, last_30_days: 64 },
  items_swapped: { all_time: 88, last_30_days: 12 },
  traffic: null,
};

beforeEach(() => {
  vi.resetAllMocks();
  mockAuth = { token: null, permissions: [] };
  vi.mocked(organizationsApi.getOrganizationLayout).mockResolvedValue(DIRECTORY);
  vi.mocked(organizationsApi.getMyOrganizationStats).mockResolvedValue(STATS);
  vi.mocked(organizationsApi.getAdminOrganizationStats).mockResolvedValue(STATS);
});

describe("PublicOrganizationPage", () => {
  it("renders the organization's name for an existing slug", async () => {
    vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue({
      slug: "muzyczne-skrzaty",
      name: "Muzyczne Skrzaty",
      primary_color: "#1b8168",
      accent_color: "#a9c24f",
      page_layout: "CLASSIC",
      palette_preset: null,
      description: null,
      logo: null,
      avatar: null,
      cover: null,
      gallery: [],
    });

    await renderAt("/muzyczne-skrzaty");

    expect(await screen.findByText("Muzyczne Skrzaty")).toBeInTheDocument();
    expect(organizationsApi.getPublicOrganization).toHaveBeenCalledWith("muzyczne-skrzaty");
  });

  it("shows a not-found message for an unknown slug", async () => {
    vi.mocked(organizationsApi.getPublicOrganization).mockRejectedValue(new ApiError(404, "Not Found", null));

    await renderAt("/does-not-exist");

    expect(await screen.findByText("Nie znaleziono strony")).toBeInTheDocument();
    expect(screen.getByText("Ta organizacja nie istnieje.")).toBeInTheDocument();
  });

  it("a failed read shows the error with a retry that fetches again", async () => {
    vi.mocked(organizationsApi.getPublicOrganization)
      .mockRejectedValueOnce(new ApiError(500, "Server Error", null))
      .mockResolvedValue(ORGANIZATION);

    await renderAt("/muzyczne-skrzaty");

    fireEvent.click(await screen.findByRole("button", { name: "Spróbuj ponownie" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Muzyczne Skrzaty" })).toBeInTheDocument();
  });

  it("renders the organization in its generated palette through the layout renderer", async () => {
    vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue({
      slug: "studio-ania",
      name: "Studio Ania",
      primary_color: "#7a1f3d",
      accent_color: "#d4a017",
      page_layout: "CLASSIC",
      palette_preset: null,
      description: null,
      logo: null,
      avatar: null,
      cover: null,
      gallery: [],
    });

    await renderAt("/studio-ania");

    const name = await screen.findByText("Studio Ania");
    const scope = themeScope(name);
    expect(scope).toHaveAttribute("data-organizer-theme", "custom");
    expect(scope.style.getPropertyValue("--color-primary")).toBe(
      buildOrgThemeVars("#7a1f3d", "#d4a017")["--color-primary"],
    );
    expect(screen.getByRole("heading", { level: 1, name: "Studio Ania" })).toBeInTheDocument();
    expect(screen.queryByText("Organizacja")).not.toBeInTheDocument();
  });

  it("falls back to the default palette for an accent-only organization", async () => {
    vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue({
      slug: "tylko-akcent",
      name: "Tylko Akcent",
      primary_color: null,
      accent_color: "#d4a017",
      page_layout: "CLASSIC",
      palette_preset: null,
      description: null,
      logo: null,
      avatar: null,
      cover: null,
      gallery: [],
    });

    await renderAt("/tylko-akcent");

    const name = await screen.findByText("Tylko Akcent");
    expect(themeScope(name)).toHaveAttribute("data-organizer-theme", "default");
  });

  it("shows a visitor the hero and share button without owner chrome", async () => {
    vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue(ORGANIZATION);

    await renderAt("/muzyczne-skrzaty");

    expect(await screen.findByRole("heading", { level: 1, name: "Muzyczne Skrzaty" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Udostępnij" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Ustawienia" })).not.toBeInTheDocument();
    expect(screen.queryByText("Napisz kilka zdań o sobie i swoich zajęciach — odwiedzający zobaczą je tutaj. Widzisz to tylko Ty.")).not.toBeInTheDocument();
    expect(organizationsApi.getMyOrganization).not.toHaveBeenCalled();
  });

  it("shows no settings link to a logged-in non-owner", async () => {
    mockAuth = { token: "other-token", permissions: [] };
    vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue(ORGANIZATION);
    vi.mocked(organizationsApi.getMyOrganization).mockResolvedValue({ ...MY_ORGANIZATION, slug: "inna-org" });

    await renderAt("/muzyczne-skrzaty");

    expect(await screen.findByRole("heading", { level: 1, name: "Muzyczne Skrzaty" })).toBeInTheDocument();
    await vi.waitFor(() => expect(organizationsApi.getMyOrganization).toHaveBeenCalled());
    expect(screen.queryByRole("link", { name: "Ustawienia" })).not.toBeInTheDocument();
    expect(screen.queryByText("Napisz kilka zdań o sobie i swoich zajęciach — odwiedzający zobaczą je tutaj. Widzisz to tylko Ty.")).not.toBeInTheDocument();
  });

  it("shows the plain visitor page when the owner check fails", async () => {
    mockAuth = { token: "owner-token", permissions: [] };
    vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue(ORGANIZATION);
    vi.mocked(organizationsApi.getMyOrganization).mockRejectedValue(new Error("network"));

    await renderAt("/muzyczne-skrzaty");

    expect(await screen.findByRole("heading", { level: 1, name: "Muzyczne Skrzaty" })).toBeInTheDocument();
    await vi.waitFor(() => expect(organizationsApi.getMyOrganization).toHaveBeenCalled());
    expect(screen.queryByRole("link", { name: "Ustawienia" })).not.toBeInTheDocument();
    expect(screen.queryByText("Napisz kilka zdań o sobie i swoich zajęciach — odwiedzający zobaczą je tutaj. Widzisz to tylko Ty.")).not.toBeInTheDocument();
  });

  it("gives the owner 📷, ✏️ and ＋ on the page itself and opens Zmień design through the URL", async () => {
    mockAuth = { token: "owner-token", permissions: [] };
    vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue(ORGANIZATION);
    vi.mocked(organizationsApi.getMyOrganization).mockResolvedValue(MY_ORGANIZATION);

    await renderAt("/muzyczne-skrzaty");

    const design = await screen.findByRole("button", { name: "Zmień design" });
    // On the banner next to its 📷, not in a bar above the page.
    expect(design.closest("header")).toContainElement(screen.getByRole("button", { name: "Dodaj baner" }));
    expect(screen.queryByText(/To Twoja strona/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dodaj baner" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dodaj logo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zmień nazwę organizacji" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dodaj opis" })).toBeInTheDocument();
    expect(screen.getByLabelText("Dodaj zdjęcie do galerii")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Ustawienia" })).not.toBeInTheDocument();

    fireEvent.click(design);

    expect(await screen.findByRole("dialog", { name: "Zmień design" })).toBeInTheDocument();
    expect(getTestLocation()).toEqual({ pathname: "/muzyczne-skrzaty", search: "?design=1" });
  });

  it("follows the chosen layout and palette live and saves only the changed design fields", async () => {
    mockAuth = { token: "owner-token", permissions: [] };
    vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue(ORGANIZATION);
    vi.mocked(organizationsApi.getMyOrganization).mockResolvedValue(MY_ORGANIZATION);
    vi.mocked(organizationsApi.updateOrganization).mockResolvedValue(MY_ORGANIZATION);
    const ocean = findPreset("OCEAN")!;

    await renderAt("/muzyczne-skrzaty?design=1");

    const dialog = await screen.findByRole("dialog", { name: "Zmień design" });
    expect(within(dialog).getByRole("button", { name: "Zapisz design" })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("radio", { name: "Ocean" }));
    fireEvent.click(within(dialog).getByRole("radio", { name: "Wizytówka" }));

    expect(themeScope(dialog).style.getPropertyValue("--color-primary")).toBe(ocean.vars["--color-primary"]);
    await waitFor(() => expect(organizationsApi.getOrganizationLayout).toHaveBeenCalledWith("muzyczne-skrzaty", "LINKS"));

    fireEvent.click(within(dialog).getByRole("button", { name: "Zapisz design" }));

    await waitFor(() =>
      expect(organizationsApi.updateOrganization).toHaveBeenCalledWith("org-1", {
        page_layout: "LINKS",
        palette_preset: "OCEAN",
        primary_color: ocean.vars["--color-primary"],
        accent_color: ocean.vars["--color-accent"],
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Zmień design" })).not.toBeInTheDocument());
    expect(getTestLocation().search).toBe("");
  });

  it("edits the name in place and refuses an empty one", async () => {
    mockAuth = { token: "owner-token", permissions: [] };
    vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue(ORGANIZATION);
    vi.mocked(organizationsApi.getMyOrganization).mockResolvedValue(MY_ORGANIZATION);
    vi.mocked(organizationsApi.updateOrganization).mockResolvedValue(MY_ORGANIZATION);

    await renderAt("/muzyczne-skrzaty");
    fireEvent.click(await screen.findByRole("button", { name: "Zmień nazwę organizacji" }));

    const sheet = screen.getByRole("dialog", { name: "Nazwa organizacji" });
    const field = within(sheet).getByRole("textbox", { name: "Nazwa organizacji" });
    // The heading stays on the page under the sheet.
    expect(screen.getByRole("heading", { level: 1, name: "Muzyczne Skrzaty" })).toBeInTheDocument();
    fireEvent.change(field, { target: { value: "  " } });
    expect(screen.getByRole("alert")).toHaveTextContent("Podaj nazwę.");
    fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(organizationsApi.updateOrganization).not.toHaveBeenCalled();

    fireEvent.change(field, { target: { value: " Wesołe Nutki " } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));

    await waitFor(() => expect(organizationsApi.updateOrganization).toHaveBeenCalledWith("org-1", { name: "Wesołe Nutki" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Nazwa organizacji" })).not.toBeInTheDocument());
  });

  it("removes a gallery photo only after the confirmation", async () => {
    mockAuth = { token: "owner-token", permissions: [] };
    vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue(ORGANIZATION);
    vi.mocked(organizationsApi.getMyOrganization).mockResolvedValue({
      ...MY_ORGANIZATION,
      media: [
        { id: "m-1", kind: "GALLERY", status: "APPROVED", url: "https://cdn/g1.webp", thumb_url: "https://cdn/g1-t.webp", sort_order: 0, frame: null },
        { id: "m-2", kind: "GALLERY", status: "PENDING", url: "https://cdn/g2.webp", thumb_url: "https://cdn/g2-t.webp", sort_order: 1, frame: null },
      ],
    });
    vi.mocked(mediaApi.deleteMedia).mockResolvedValue(undefined);

    await renderAt("/muzyczne-skrzaty");

    expect(await screen.findByText("W weryfikacji")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Usuń zdjęcie 1" }));
    const confirm = screen.getByRole("alertdialog", { name: "Usunąć to zdjęcie z galerii?" });
    expect(mediaApi.deleteMedia).not.toHaveBeenCalled();

    fireEvent.click(within(confirm).getByRole("button", { name: "Usuń" }));

    await waitFor(() =>
      expect(mediaApi.deleteMedia).toHaveBeenCalledWith({ kind: "organization", organizationId: "org-1" }, "m-1"),
    );
  });

  it("keeps the hero and share when the layout request fails", async () => {
    vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue(ORGANIZATION);
    vi.mocked(organizationsApi.getOrganizationLayout).mockRejectedValue(new Error("500"));

    await renderAt("/muzyczne-skrzaty");

    expect(await screen.findByRole("heading", { level: 1, name: "Muzyczne Skrzaty" })).toBeInTheDocument();
    await vi.waitFor(() =>
      expect(organizationsApi.getOrganizationLayout).toHaveBeenCalledWith("muzyczne-skrzaty", "CLASSIC"),
    );
    await act(async () => {});
    expect(screen.getByRole("heading", { level: 1, name: "Muzyczne Skrzaty" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Udostępnij" })).toBeInTheDocument();
  });

  it("reads the data of the organization's own layout", async () => {
    vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue({ ...ORGANIZATION, page_layout: "EXCHANGE" });

    await renderAt("/muzyczne-skrzaty");

    expect(await screen.findByRole("heading", { level: 1, name: "Muzyczne Skrzaty" })).toBeInTheDocument();
    await vi.waitFor(() =>
      expect(organizationsApi.getOrganizationLayout).toHaveBeenCalledWith("muzyczne-skrzaty", "EXCHANGE"),
    );
    expect(organizationsApi.getOrganizationLayout).toHaveBeenCalledTimes(1);
  });

  it("paints the page from the organization alone while the layout data is pending", async () => {
    vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue(ORGANIZATION);
    vi.mocked(organizationsApi.getOrganizationLayout).mockReturnValue(new Promise(() => {}));

    await renderAt("/muzyczne-skrzaty");

    expect(await screen.findByRole("heading", { level: 1, name: "Muzyczne Skrzaty" })).toBeInTheDocument();
    expect(screen.queryByText("Wczytywanie…")).not.toBeInTheDocument();
  });

  it("applies a stored palette preset to the theme scope", async () => {
    vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue({
      ...ORGANIZATION,
      palette_preset: "OCEAN",
      description: null,
      logo: null,
      avatar: null,
      cover: null,
      gallery: [],
    });

    await renderAt("/muzyczne-skrzaty");

    const name = await screen.findByRole("heading", { level: 1, name: "Muzyczne Skrzaty" });
    const scope = themeScope(name);
    const ocean = findPreset("OCEAN");
    expect(ocean).toBeDefined();
    expect(scope).toHaveAttribute("data-organizer-theme", "custom");
    expect(scope.style.getPropertyValue("--color-primary")).toBe(ocean?.vars["--color-primary"]);
    expect(scope.style.getPropertyValue("--color-cream")).toBe(ocean?.vars["--color-cream"]);
  });

  it("shows an admin who does not own the page the stats panel for the owner and admins", async () => {
    mockAuth = { token: "admin-token", permissions: ["READ", "ADMIN"] };
    vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue(ORGANIZATION);
    vi.mocked(organizationsApi.getMyOrganization).mockResolvedValue({ ...MY_ORGANIZATION, slug: "inna-org" });

    await renderAt("/muzyczne-skrzaty");

    const panel = await screen.findByRole("region", { name: "Statystyki" });
    expect(await within(panel).findByText("🔒 Widoczne dla właściciela i administratorów")).toBeInTheDocument();
    expect(within(panel).getByRole("table")).toBeInTheDocument();
    expect(organizationsApi.getAdminOrganizationStats).toHaveBeenCalledWith("muzyczne-skrzaty");
    expect(organizationsApi.getMyOrganizationStats).not.toHaveBeenCalled();
    expect(screen.queryByText(/Twoja strona organizacji/)).not.toBeInTheDocument();
    expect(themeScope(panel)).toContainElement(screen.getByRole("heading", { level: 1, name: "Muzyczne Skrzaty" }));
  });

  it("reads no admin stats while the owner check is pending, nor once the ADMIN turns out to own the page", async () => {
    mockAuth = { token: "admin-token", permissions: ["READ", "ADMIN"] };
    vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue(ORGANIZATION);
    let resolveMine: (organization: typeof MY_ORGANIZATION) => void = () => {};
    vi.mocked(organizationsApi.getMyOrganization).mockReturnValue(new Promise((resolve) => (resolveMine = resolve)));

    await renderAt("/muzyczne-skrzaty");

    expect(await screen.findByRole("heading", { level: 1, name: "Muzyczne Skrzaty" })).toBeInTheDocument();
    expect(organizationsApi.getAdminOrganizationStats).not.toHaveBeenCalled();

    await act(async () => resolveMine(MY_ORGANIZATION));
    expect(await screen.findByRole("button", { name: "Zmień design" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Statystyki" })).not.toBeInTheDocument();
    expect(organizationsApi.getAdminOrganizationStats).not.toHaveBeenCalled();
    expect(organizationsApi.getMyOrganizationStats).not.toHaveBeenCalled();
  });

  it("shows a logged-in visitor without ADMIN no stats and reads none", async () => {
    mockAuth = { token: "other-token", permissions: ["READ", "EDIT"] };
    vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue(ORGANIZATION);
    vi.mocked(organizationsApi.getMyOrganization).mockResolvedValue({ ...MY_ORGANIZATION, slug: "inna-org" });

    await renderAt("/muzyczne-skrzaty");

    expect(await screen.findByRole("heading", { level: 1, name: "Muzyczne Skrzaty" })).toBeInTheDocument();
    await vi.waitFor(() => expect(organizationsApi.getMyOrganization).toHaveBeenCalled());
    expect(screen.queryByRole("region", { name: "Statystyki" })).not.toBeInTheDocument();
    expect(organizationsApi.getAdminOrganizationStats).not.toHaveBeenCalled();
    expect(organizationsApi.getMyOrganizationStats).not.toHaveBeenCalled();
  });

  it("shows the owner no stats on their page: they live on /organization/stats", async () => {
    mockAuth = { token: "owner-token", permissions: [] };
    vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue(ORGANIZATION);
    vi.mocked(organizationsApi.getMyOrganization).mockResolvedValue(MY_ORGANIZATION);

    await renderAt("/muzyczne-skrzaty");

    expect(await screen.findByRole("button", { name: "Zmień design" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Statystyki" })).not.toBeInTheDocument();
    expect(organizationsApi.getMyOrganizationStats).not.toHaveBeenCalled();
    expect(organizationsApi.getAdminOrganizationStats).not.toHaveBeenCalled();
  });
});
