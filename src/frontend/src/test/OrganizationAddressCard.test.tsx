import { fireEvent, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as organizationsApi from "../api/organizations";
import { OrganizationAddressCard } from "../features/organization-public/OrganizationAddressCard";
import { PublicHostContext } from "../routing/publicHostContext";
import { DISABLED_PUBLIC_HOST, parsePublicHost, type PublicHost } from "../routing/subdomains";
import { ownerRouteElement } from "./itemRoute";
import { classicLayout } from "./organizationLayoutFixtures";
import { createQueryWrapper } from "./queryClient";
import { renderWithRoute } from "./renderWithRoute";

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

const ON: PublicHost = { config: parsePublicHost("https://gooo.pl"), currentLabel: null };
const OFF: PublicHost = { config: DISABLED_PUBLIC_HOST, currentLabel: null };

const ORGANIZATION: organizationsApi.PublicOrganizationResponse = {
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

const MY_ORGANIZATION: organizationsApi.MyOrganizationResponse = {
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

function hostWrapper(publicHost: PublicHost, inner?: (props: { children: ReactNode }) => ReactNode) {
  return function HostWrapper({ children }: { children: ReactNode }) {
    return (
      <PublicHostContext.Provider value={publicHost}>{inner ? inner({ children }) : children}</PublicHostContext.Provider>
    );
  };
}

function renderCard(slug: string, publicHost: PublicHost = ON) {
  return renderWithRoute(<OrganizationAddressCard slug={slug} name="Muzyczne Skrzaty" />, {
    url: `/${slug}`,
    pattern: "/:slug",
    wrapper: hostWrapper(publicHost),
  });
}

async function renderOrganizationPage(publicHost: PublicHost) {
  return renderWithRoute(await ownerRouteElement("/muzyczne-skrzaty"), {
    url: "/muzyczne-skrzaty",
    pattern: "/:slug",
    wrapper: hostWrapper(publicHost, createQueryWrapper()),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mockAuth = { token: null, permissions: [] };
  vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue(ORGANIZATION);
  vi.mocked(organizationsApi.getOrganizationLayout).mockResolvedValue(classicLayout());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("OrganizationAddressCard", () => {
  it("shows the subdomain address and copies the full URL", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    renderCard("muzyczne-skrzaty");

    const card = screen.getByRole("region", { name: "Adres Twojej strony" });
    expect(within(card).getByText("muzyczne-skrzaty.gooo.pl")).toBeInTheDocument();
    expect(within(card).getByText("Widoczne tylko dla Ciebie.")).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: /Udostępnij/ })).toBeInTheDocument();

    fireEvent.click(within(card).getByRole("button", { name: "Kopiuj" }));

    // The card's own status, next to the share button's toast status.
    expect((await within(card).findByText("✓ Skopiowano")).closest("[role=status]")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith("https://muzyczne-skrzaty.gooo.pl/");
  });

  it("explains a name too long for a subdomain", () => {
    const slug = "s".repeat(70);
    renderCard(slug);

    expect(screen.getByText(`gooo.pl/${slug}`)).toBeInTheDocument();
    expect(
      screen.getByText("Ta nazwa jest za długa na osobną subdomenę, więc strona działa pod adresem gooo.pl."),
    ).toBeInTheDocument();
  });

  it("explains a reserved address that cannot be a subdomain", () => {
    renderCard("mail");

    expect(screen.getByText("gooo.pl/mail")).toBeInTheDocument();
    expect(
      screen.getByText("Ten adres nie może być osobną subdomeną, więc strona działa pod adresem gooo.pl."),
    ).toBeInTheDocument();
  });

  it("is shown to the owner on the Organization page with the feature on", async () => {
    mockAuth = { token: "owner-token", permissions: [] };
    vi.mocked(organizationsApi.getMyOrganization).mockResolvedValue(MY_ORGANIZATION);
    await renderOrganizationPage(ON);

    expect(await screen.findByRole("region", { name: "Adres Twojej strony" })).toBeInTheDocument();
  });

  it("is not shown with the feature off, nor to a visitor", async () => {
    mockAuth = { token: "owner-token", permissions: [] };
    vi.mocked(organizationsApi.getMyOrganization).mockResolvedValue(MY_ORGANIZATION);
    const { unmount } = await renderOrganizationPage(OFF);
    await screen.findByRole("button", { name: "Zmień design" });
    expect(screen.queryByRole("region", { name: "Adres Twojej strony" })).not.toBeInTheDocument();
    unmount();

    mockAuth = { token: null, permissions: [] };
    await renderOrganizationPage(ON);
    await screen.findByText("Muzyczne Skrzaty");
    expect(screen.queryByRole("region", { name: "Adres Twojej strony" })).not.toBeInTheDocument();
  });
});
