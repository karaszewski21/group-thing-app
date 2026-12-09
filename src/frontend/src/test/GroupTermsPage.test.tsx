import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import type { OrganizationGroupTermsResponse, PublicOrganizationResponse } from "../api/organizations";
import * as organizationsApi from "../api/organizations";
import { groupTermsRouteElement } from "./itemRoute";
import { layoutGroup } from "./organizationLayoutFixtures";
import { createQueryWrapper } from "./queryClient";
import { getTestLocation, getTestRouter, renderWithRoute } from "./renderWithRoute";

vi.mock("../api/organizations", () => ({
  getPublicOrganization: vi.fn(),
  getOrganizationGroupTerms: vi.fn(),
  getPartyGroupTerms: vi.fn(),
  getMyOrganizationStats: vi.fn(),
  getAdminOrganizationStats: vi.fn(),
}));

const SLUG = "rodzinny-grajdolek";
const PARTY_ID = "3f2b8c1e-5a4d-4e6f-9b7a-0c1d2e3f4a5b";
const GROUP_ID = "g-1";

const ORGANIZATION: PublicOrganizationResponse = {
  slug: SLUG,
  name: "Rodzinny Grajdołek",
  primary_color: "#7a1f3d",
  accent_color: "#d4a017",
  page_layout: "SCHEDULE",
  palette_preset: null,
  description: null,
  logo: null,
  avatar: null,
  cover: null,
  gallery: [],
};

// 2026-11-14 is a Saturday, 2026-11-21 too.
function groupTerms(overrides: Partial<OrganizationGroupTermsResponse> = {}): OrganizationGroupTermsResponse {
  return {
    owner: { party_id: "p-1", display_name: "Rodzinny Grajdołek", slug: SLUG },
    group: layoutGroup(GROUP_ID, {
      name: "Zajęcia Pomelody",
      next_term: { id: "t1", occurs_on: "2026-11-14T16:00:00", attendee_count: 4 },
      upcoming_term_count: 2,
      scene_avatar: { url: "/media/scene/w1600.webp", thumb_url: "/media/scene/w400.webp", fit: null },
    }),
    terms: [
      {
        id: "t1",
        occurs_on: "2026-11-14T16:00:00",
        description: "Rytmika w parku",
        location_name: "Grudziądz — Portowa 5",
        attendee_count: 4,
        path: `/${SLUG}/group/${GROUP_ID}/term/t1`,
      },
      {
        id: "t2",
        occurs_on: "2026-11-21T16:00:00",
        description: null,
        location_name: null,
        attendee_count: 1,
        path: `/${SLUG}/group/${GROUP_ID}/term/t2`,
      },
    ],
    description: null,
    ...overrides,
  };
}

async function renderAt(path: string) {
  renderWithRoute(await groupTermsRouteElement(path), {
    url: path,
    pattern: "/:slug/group/:groupId/terms",
    wrapper: createQueryWrapper(),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue(ORGANIZATION);
});

describe("GroupTermsPage", () => {
  it("shows the big group tile and the group's terms, each linking to its page, in the organization theme", async () => {
    vi.mocked(organizationsApi.getOrganizationGroupTerms).mockResolvedValue(groupTerms());

    await renderAt(`/${SLUG}/group/${GROUP_ID}/terms`);

    const heading = await screen.findByRole("heading", { level: 1, name: "Zajęcia Pomelody" });
    expect(organizationsApi.getOrganizationGroupTerms).toHaveBeenCalledWith(SLUG, GROUP_ID);
    expect(heading.closest("[data-organizer-theme]")).not.toBeNull();
    expect(document.querySelector('img[src="/media/scene/w400.webp"]')).not.toBeNull();
    expect(heading.nextElementSibling).toHaveTextContent("2 terminy · zapisanych: 4");
    const next = screen.getByRole("link", { name: "Zobacz najbliższy termin grupy Zajęcia Pomelody" });
    expect(next).toHaveAttribute("href", `/${SLUG}/group/${GROUP_ID}/term/t1`);
    expect(next).toHaveTextContent("sobota, godz. 16:00");
    expect(next).toHaveTextContent("Grudziądz — Portowa 5");
    expect(next).toHaveTextContent("Zobacz i zapisz się →");

    // The next term is the strong card; the list holds only the later ones.
    const list = screen.getByRole("region", { name: "Kolejne terminy" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(1);
    expect(within(rows[0]).getByRole("link")).toHaveAttribute("href", `/${SLUG}/group/${GROUP_ID}/term/t2`);
    expect(rows[0]).toHaveTextContent("sobota, 21 listopada · 16:00");
    expect(rows[0]).toHaveTextContent("1 zapisany");
    expect(screen.getByRole("link", { name: "← Wszystkie grupy" })).toHaveAttribute("href", `/${SLUG}/groups`);
    expect(screen.getByRole("link", { name: /^Rodzinny Grajdołek/ })).toHaveAttribute("href", `/${SLUG}`);
  });

  it("shows the empty notice and no next-term link for a group with nothing planned", async () => {
    vi.mocked(organizationsApi.getOrganizationGroupTerms).mockResolvedValue(
      groupTerms({ group: layoutGroup(GROUP_ID, { name: "Rytmika" }), terms: [] }),
    );

    await renderAt(`/${SLUG}/group/${GROUP_ID}/terms`);

    expect(await screen.findByText("Rytmika nie ma teraz zaplanowanych terminów")).toBeInTheDocument();
    expect(screen.getByText("brak zaplanowanych terminów")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Zobacz najbliższy termin/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("shows no later-terms list when the next term is the only one", async () => {
    const page = groupTerms();
    vi.mocked(organizationsApi.getOrganizationGroupTerms).mockResolvedValue({ ...page, terms: page.terms.slice(0, 1) });

    await renderAt(`/${SLUG}/group/${GROUP_ID}/terms`);

    expect(await screen.findByRole("link", { name: /Zobacz najbliższy termin/ })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Kolejne terminy" })).not.toBeInTheDocument();
  });

  it("shows the group's full description under its name and above the next term", async () => {
    const text = "Rytmika dla maluchów i rodziców.\nPrzynieście wygodne ubrania.";
    vi.mocked(organizationsApi.getOrganizationGroupTerms).mockResolvedValue(groupTerms({ description: text }));

    await renderAt(`/${SLUG}/group/${GROUP_ID}/terms`);

    const heading = await screen.findByRole("heading", { level: 1, name: "Zajęcia Pomelody" });
    const description = screen.getByText(/Rytmika dla maluchów i rodziców\./);
    expect(description.tagName).toBe("P");
    expect(description.textContent).toBe(text);
    expect(description).toHaveClass("whitespace-pre-line");
    expect(description).not.toHaveClass("line-clamp-2");
    expect(heading.compareDocumentPosition(description) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const next = screen.getByRole("link", { name: /Zobacz najbliższy termin/ });
    expect(description.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("renders no description paragraph in the hero for a group without one", async () => {
    vi.mocked(organizationsApi.getOrganizationGroupTerms).mockResolvedValue(groupTerms());

    await renderAt(`/${SLUG}/group/${GROUP_ID}/terms`);

    const heading = await screen.findByRole("heading", { level: 1, name: "Zajęcia Pomelody" });
    expect(heading.parentElement?.querySelector("p")).toBeNull();
    expect(screen.queryByText(/Rytmika dla maluchów/)).not.toBeInTheDocument();
  });

  it.each([404, 400])("shows not found when the group read answers %i", async (status) => {
    vi.mocked(organizationsApi.getOrganizationGroupTerms).mockRejectedValue(new ApiError(status, "Nope", null));

    await renderAt(`/${SLUG}/group/${GROUP_ID}/terms`);

    expect(await screen.findByText("Ta grupa nie istnieje albo nie jest publiczna.")).toBeInTheDocument();
  });

  it("shows the error with a retry when the group read fails", async () => {
    vi.mocked(organizationsApi.getOrganizationGroupTerms).mockRejectedValue(new ApiError(500, "Server Error", null));

    await renderAt(`/${SLUG}/group/${GROUP_ID}/terms`);

    expect(await screen.findByText(/Nie udało się wczytać terminów grupy\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Spróbuj ponownie" })).toBeInTheDocument();
  });

  it("shows a person's group under the person strip, without a theme, with the way back to their groups", async () => {
    const page = groupTerms({ owner: { party_id: PARTY_ID, display_name: "Ania Kowalska", slug: null } });
    vi.mocked(organizationsApi.getPartyGroupTerms).mockResolvedValue({
      ...page,
      terms: page.terms.map((term) => ({ ...term, path: `/${PARTY_ID}/group/${GROUP_ID}/term/${term.id}` })),
    });

    await renderAt(`/${PARTY_ID}/group/${GROUP_ID}/terms`);

    const heading = await screen.findByRole("heading", { level: 1, name: "Zajęcia Pomelody" });
    expect(organizationsApi.getPartyGroupTerms).toHaveBeenCalledWith(PARTY_ID, GROUP_ID);
    expect(organizationsApi.getPublicOrganization).not.toHaveBeenCalled();
    expect(heading.closest("[data-organizer-theme]")).toBeNull();
    const strip = screen.getByRole("link", { name: /^Ania Kowalska/ });
    expect(strip).toHaveAttribute("href", `/${PARTY_ID}`);
    expect(strip).toHaveTextContent("← Profil");
    expect(screen.getByRole("link", { name: "← Wszystkie grupy" })).toHaveAttribute("href", `/${PARTY_ID}/groups`);
    const list = screen.getByRole("region", { name: "Kolejne terminy" });
    expect(within(list).getByRole("link")).toHaveAttribute("href", `/${PARTY_ID}/group/${GROUP_ID}/term/t2`);
  });

  it("sends a party URL of an Organization owner to the Organization's group page, keeping the query", async () => {
    vi.mocked(organizationsApi.getPartyGroupTerms).mockResolvedValue(
      groupTerms({ owner: { party_id: PARTY_ID, display_name: "Rodzinny Grajdołek", slug: SLUG } }),
    );

    await renderAt(`/${PARTY_ID}/group/${GROUP_ID}/terms?x=1`);

    await waitFor(() =>
      expect(getTestLocation()).toEqual({ pathname: `/${SLUG}/group/${GROUP_ID}/terms`, search: "?x=1" }),
    );
    expect(getTestRouter().calls.at(-1)).toMatchObject({ method: "replace" });
  });
});
