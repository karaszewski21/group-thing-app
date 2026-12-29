import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import type { OrganizationGroupsResponse, PublicOrganizationResponse } from "../api/organizations";
import * as organizationsApi from "../api/organizations";
import { organizationGroupsRouteElement } from "./itemRoute";
import { layoutGroup } from "./organizationLayoutFixtures";
import { createQueryWrapper } from "./queryClient";
import { getTestLocation, getTestRouter, renderWithRoute } from "./renderWithRoute";

vi.mock("../api/organizations", () => ({
  getPublicOrganization: vi.fn(),
  getOrganizationGroups: vi.fn(),
  getPartyGroups: vi.fn(),
  getMyOrganizationStats: vi.fn(),
  getAdminOrganizationStats: vi.fn(),
}));

const SLUG = "rodzinny-grajdolek";
const PARTY_ID = "3f2b8c1e-5a4d-4e6f-9b7a-0c1d2e3f4a5b";

const ORGANIZATION: PublicOrganizationResponse = {
  slug: SLUG,
  name: "Rodzinny Grajdołek",
  primary_color: "#7a1f3d",
  accent_color: "#d4a017",
  page_layout: "CLASSIC",
  palette_preset: null,
  description: null,
  logo: { url: "/media/logo/w1600.webp", thumb_url: "/media/logo/w400.webp" },
  avatar: null,
  cover: { url: "/media/cover/w1600.webp", thumb_url: "/media/cover/w400.webp", frame: null },
  gallery: [],
};

// 2026-11-14 is a Saturday.
function groups(overrides: Partial<OrganizationGroupsResponse> = {}): OrganizationGroupsResponse {
  return {
    owner: { party_id: "p-1", display_name: "Rodzinny Grajdołek", slug: SLUG },
    groups: [
      {
        ...layoutGroup("g-1", {
          name: "Zajęcia Pomelody",
          next_term: { id: "t1", occurs_on: "2026-11-14T16:00:00", attendee_count: 4 },
          upcoming_term_count: 2,
          scene_avatar: { url: "/media/scene/w1600.webp", thumb_url: "/media/scene/w400.webp", fit: null },
        }),
        description: "Umuzykalnianie dla dzieci 1–4 lat.",
      },
      { ...layoutGroup("g-2", { name: "Piłka nożna", next_term: null, upcoming_term_count: 0 }), description: null },
    ],
    ...overrides,
  };
}

async function renderAt(path: string) {
  renderWithRoute(await organizationGroupsRouteElement(path), {
    url: path,
    pattern: "/:slug/groups",
    wrapper: createQueryWrapper(),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue(ORGANIZATION);
});

describe("OrganizationGroupsPage", () => {
  it("lists every public group as a card linking to its page, under the organization's banner, in its theme", async () => {
    vi.mocked(organizationsApi.getOrganizationGroups).mockResolvedValue(groups());

    await renderAt(`/${SLUG}/groups`);

    const heading = await screen.findByRole("heading", { level: 1, name: "Grupy" });
    expect(organizationsApi.getOrganizationGroups).toHaveBeenCalledWith(SLUG);
    expect(heading.closest("[data-organizer-theme]")).not.toBeNull();
    expect(screen.getByText("2 grupy")).toBeInTheDocument();

    const banner = screen.getByRole("link", { name: /^Rodzinny Grajdołek/ });
    expect(banner).toHaveAttribute("href", `/${SLUG}`);
    expect(banner).toHaveTextContent("← Strona organizacji");
    expect(banner.querySelector('img[src="/media/cover/w1600.webp"]')).not.toBeNull();
    expect(banner.querySelector('img[src="/media/logo/w400.webp"]')).not.toBeNull();

    const cards = screen.getAllByRole("listitem");
    expect(cards).toHaveLength(2);
    const first = within(cards[0]).getByRole("link");
    expect(first).toHaveAttribute("href", `/${SLUG}/group/g-1/terms`);
    expect(within(first).getByRole("heading", { level: 2, name: "Zajęcia Pomelody" })).toBeInTheDocument();
    expect(first).toHaveTextContent("Umuzykalnianie dla dzieci 1–4 lat.");
    expect(first).toHaveTextContent("Najbliższy: So 14 lis, 16:00");
    expect(first).toHaveTextContent("2 terminy →");
    expect(first.querySelector('img[src="/media/scene/w400.webp"]')).not.toBeNull();
    const second = within(cards[1]).getByRole("link");
    expect(second).toHaveAttribute("href", `/${SLUG}/group/g-2/terms`);
    expect(second).toHaveTextContent("Brak zaplanowanych terminów");
  });

  it("falls back to the page color when the cover fails", async () => {
    vi.mocked(organizationsApi.getOrganizationGroups).mockResolvedValue(groups());

    await renderAt(`/${SLUG}/groups`);

    const banner = await screen.findByRole("link", { name: /^Rodzinny Grajdołek/ });
    fireEvent.error(banner.querySelector('img[src="/media/cover/w1600.webp"]')!);
    expect(banner.querySelector('img[src="/media/cover/w1600.webp"]')).toBeNull();
    expect(banner).toHaveClass("bg-primary", "text-on-primary");
  });

  it("shows the empty notice when the organization has no public groups", async () => {
    vi.mocked(organizationsApi.getOrganizationGroups).mockResolvedValue(groups({ groups: [] }));

    await renderAt(`/${SLUG}/groups`);

    expect(await screen.findByText("Rodzinny Grajdołek nie ma teraz publicznych grup")).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("shows the neutral not-found copy for an unknown organization", async () => {
    vi.mocked(organizationsApi.getOrganizationGroups).mockRejectedValue(new ApiError(404, "Not Found", null));

    await renderAt(`/${SLUG}/groups`);

    expect(await screen.findByText("Ta strona nie istnieje albo nie jest publiczna.")).toBeInTheDocument();
  });

  it("lists a person's groups under the person strip, without a theme, linking under the party id", async () => {
    vi.mocked(organizationsApi.getPartyGroups).mockResolvedValue(
      groups({ owner: { party_id: PARTY_ID, display_name: "Ania Kowalska", slug: null } }),
    );

    await renderAt(`/${PARTY_ID}/groups`);

    const heading = await screen.findByRole("heading", { level: 1, name: "Grupy" });
    expect(organizationsApi.getPartyGroups).toHaveBeenCalledWith(PARTY_ID);
    expect(organizationsApi.getOrganizationGroups).not.toHaveBeenCalled();
    expect(organizationsApi.getPublicOrganization).not.toHaveBeenCalled();
    expect(heading.closest("[data-organizer-theme]")).toBeNull();

    const strip = screen.getByRole("link", { name: /^Ania Kowalska/ });
    expect(strip).toHaveAttribute("href", `/${PARTY_ID}`);
    expect(strip).toHaveTextContent("AK");
    expect(strip).toHaveTextContent("← Profil");

    const cards = screen.getAllByRole("listitem");
    expect(within(cards[0]).getByRole("link")).toHaveAttribute("href", `/${PARTY_ID}/group/g-1/terms`);
    expect(within(cards[1]).getByRole("link")).toHaveAttribute("href", `/${PARTY_ID}/group/g-2/terms`);
  });

  it("sends a party URL of an Organization owner to the Organization's groups, keeping the query", async () => {
    vi.mocked(organizationsApi.getPartyGroups).mockResolvedValue(
      groups({ owner: { party_id: PARTY_ID, display_name: "Rodzinny Grajdołek", slug: SLUG } }),
    );

    await renderAt(`/${PARTY_ID}/groups?x=1`);

    await waitFor(() => expect(getTestLocation()).toEqual({ pathname: `/${SLUG}/groups`, search: "?x=1" }));
    expect(getTestRouter().calls.at(-1)).toMatchObject({ method: "replace" });
  });

  it("shows the neutral not-found copy for an unknown party", async () => {
    vi.mocked(organizationsApi.getPartyGroups).mockRejectedValue(new ApiError(404, "Not Found", null));

    await renderAt(`/${PARTY_ID}/groups`);

    expect(await screen.findByText("Ta strona nie istnieje albo nie jest publiczna.")).toBeInTheDocument();
  });

  it("shows the error with a retry that reads the groups again", async () => {
    vi.mocked(organizationsApi.getOrganizationGroups)
      .mockRejectedValueOnce(new ApiError(500, "Server Error", null))
      .mockResolvedValue(groups());

    await renderAt(`/${SLUG}/groups`);

    expect(await screen.findByText(/Nie udało się wczytać grup\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Grupy" })).toBeInTheDocument();
    expect(organizationsApi.getOrganizationGroups).toHaveBeenCalledTimes(2);
  });
});
