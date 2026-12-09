import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import type { PublicOrganizationResponse } from "../api/organizations";
import * as organizationsApi from "../api/organizations";
import type { OwnerMeeting, OwnerMeetingsResponse } from "../api/ownerItems";
import * as ownerItemsApi from "../api/ownerItems";
import { ownerMeetingsRouteElement } from "./itemRoute";
import { createQueryWrapper } from "./queryClient";
import { getTestLocation, getTestRouter, renderWithRoute } from "./renderWithRoute";

vi.mock("../api/organizations", () => ({
  getPublicOrganization: vi.fn(),
  getMyOrganizationStats: vi.fn(),
  getAdminOrganizationStats: vi.fn(),
}));

vi.mock("../api/ownerItems", () => ({
  getOrganizationOwnerMeetings: vi.fn(),
  getPartyOwnerMeetings: vi.fn(),
}));

const SLUG = "akademia-orlik";
const PARTY_ID = "0b6f3c1e-9a7d-4c2e-8f1a-2d3e4f5a6b7c";

const ORGANIZATION: PublicOrganizationResponse = {
  slug: SLUG,
  name: "Akademia Orlik",
  primary_color: "#7a1f3d",
  accent_color: "#d4a017",
  page_layout: "EXCHANGE",
  palette_preset: null,
  description: null,
  logo: null,
  avatar: null,
  cover: null,
  gallery: [],
};

// 2026-11-07 is a Saturday, 2026-11-10 a Tuesday.
const TERM: OwnerMeeting = {
  kind: "TERM",
  id: "t1",
  name: "Rytmika",
  starts_at: "2026-11-07T10:00:00",
  location_name: "Park Jordana",
  attendee_count: 1,
  path: `/${SLUG}/group/g1/term/t1`,
  scene_avatar: { url: "/media/scene/w1600.webp", thumb_url: "/media/scene/w400.webp", fit: null },
  attendance_points: 10,
  banner_thumb_url: null,
};
const EVENT: OwnerMeeting = {
  kind: "EVENT",
  id: "e1",
  name: "Wymianka sąsiedzka",
  starts_at: "2026-11-10T17:30:00",
  location_name: null,
  attendee_count: 14,
  path: `/${SLUG}/event/e1`,
  scene_avatar: null,
  attendance_points: 0,
  banner_thumb_url: "/media/banner/w400.webp",
};

function meetings(overrides: Partial<OwnerMeetingsResponse> = {}): OwnerMeetingsResponse {
  return {
    owner: { party_id: PARTY_ID, display_name: "Akademia Orlik", slug: SLUG },
    meetings: [TERM, EVENT],
    ...overrides,
  };
}

async function renderAt(path: string) {
  renderWithRoute(await ownerMeetingsRouteElement(path), {
    url: path,
    pattern: "/:slug/meetings",
    wrapper: createQueryWrapper(),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(organizationsApi.getPublicOrganization).mockResolvedValue(ORGANIZATION);
});

describe("OwnerMeetingsPage", () => {
  it("lists the organization's terms and events, each linking to its page", async () => {
    vi.mocked(ownerItemsApi.getOrganizationOwnerMeetings).mockResolvedValue(meetings());

    await renderAt(`/${SLUG}/meetings`);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Spotkania: Akademia Orlik" }),
    ).toBeInTheDocument();
    expect(ownerItemsApi.getOrganizationOwnerMeetings).toHaveBeenCalledWith(SLUG);
    expect(screen.getByText("2 zaplanowane spotkania")).toBeInTheDocument();
    // The same tiles as the search grid: a term on its scene, an event on its banner.
    const rytmika = screen.getByRole("link", { name: /Rytmika/ });
    expect(rytmika).toHaveAttribute("href", TERM.path);
    expect(rytmika).toHaveClass("aspect-[4/5]");
    expect(rytmika).toHaveTextContent("Spotkanie");
    expect(rytmika).toHaveTextContent("10:00 · Park Jordana");
    expect(rytmika).toHaveTextContent("sobota 7 listopada");
    expect(rytmika).toHaveTextContent("+10 pkt za obecność");
    expect(rytmika).toHaveTextContent("1 zapisany");
    expect(rytmika.querySelector('img[src="/media/scene/w400.webp"]')).not.toBeNull();
    const event = screen.getByRole("link", { name: /Wymianka sąsiedzka/ });
    expect(event).toHaveAttribute("href", EVENT.path);
    expect(event).toHaveTextContent("Wydarzenie");
    expect(event).toHaveTextContent("17:30");
    expect(event.querySelector('img[src="/media/banner/w400.webp"]')).not.toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "listopad 2026" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Akademia Orlik/ })).toHaveAttribute("href", `/${SLUG}`);
    expect(screen.getByRole("heading", { level: 1 }).closest("[data-organizer-theme]")).not.toBeNull();
  });

  it("filters the meetings by name and groups them under month headings", async () => {
    const december: OwnerMeeting = { ...TERM, id: "t2", starts_at: "2026-12-05T10:00:00", path: `/${SLUG}/group/g1/term/t2` };
    vi.mocked(ownerItemsApi.getOrganizationOwnerMeetings).mockResolvedValue(meetings({ meetings: [TERM, EVENT, december] }));

    await renderAt(`/${SLUG}/meetings`);

    await screen.findByRole("heading", { level: 2, name: "listopad 2026" });
    expect(screen.getByRole("heading", { level: 2, name: "grudzień 2026" })).toBeInTheDocument();
    const filters = screen.getByRole("group", { name: "Pokaż spotkania" });
    expect(within(filters).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Wszystkie",
      "Rytmika",
      "Wymianka sąsiedzka",
    ]);
    fireEvent.click(within(filters).getByRole("button", { name: "Wymianka sąsiedzka" }));

    expect(within(filters).getByRole("button", { name: "Wymianka sąsiedzka" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("link", { name: /Rytmika/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: "grudzień 2026" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Wymianka sąsiedzka/ })).toBeInTheDocument();
  });

  it("shows the empty notice when nothing is planned", async () => {
    vi.mocked(ownerItemsApi.getPartyOwnerMeetings).mockResolvedValue(
      meetings({ owner: { party_id: PARTY_ID, display_name: "Ania", slug: null }, meetings: [] }),
    );

    await renderAt(`/${PARTY_ID}/meetings`);

    expect(await screen.findByText("Ania nie ma teraz zaplanowanych spotkań")).toBeInTheDocument();
    expect(ownerItemsApi.getPartyOwnerMeetings).toHaveBeenCalledWith(PARTY_ID);
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("keeps a person's party URL on their own page", async () => {
    vi.mocked(ownerItemsApi.getPartyOwnerMeetings).mockResolvedValue({
      owner: { party_id: PARTY_ID, display_name: "Ania", slug: null },
      meetings: [],
    });

    await renderAt(`/${PARTY_ID}/meetings?x=1`);

    expect(await screen.findByText("Ania nie ma teraz zaplanowanych spotkań")).toBeInTheDocument();
    expect(getTestRouter().calls).toEqual([]);
  });

  it("sends a party URL of an Organization owner to the Organization's meetings, keeping the query", async () => {
    vi.mocked(ownerItemsApi.getPartyOwnerMeetings).mockResolvedValue(meetings());
    vi.mocked(ownerItemsApi.getOrganizationOwnerMeetings).mockResolvedValue(meetings());

    await renderAt(`/${PARTY_ID}/meetings?x=1`);

    await waitFor(() => expect(getTestLocation().pathname).toBe(`/${SLUG}/meetings`));
    expect(getTestLocation().search).toBe("?x=1");
    expect(getTestRouter().calls).toEqual([{ method: "replace", url: `/${SLUG}/meetings?x=1`, scroll: true }]);
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it("never redirects from the Organization's own URL", async () => {
    vi.mocked(ownerItemsApi.getOrganizationOwnerMeetings).mockResolvedValue(meetings());

    await renderAt(`/${SLUG}/meetings?x=1`);

    expect(await screen.findByRole("heading", { level: 1, name: "Spotkania: Akademia Orlik" })).toBeInTheDocument();
    expect(getTestRouter().calls).toEqual([]);
  });

  it("shows not found for a person with nothing public", async () => {
    vi.mocked(ownerItemsApi.getPartyOwnerMeetings).mockRejectedValue(new ApiError(404, "Not Found", null));

    await renderAt(`/${PARTY_ID}/meetings`);

    expect(await screen.findByText("Ten profil nie istnieje albo nie jest publiczny.")).toBeInTheDocument();
  });

  it("shows not found for an unknown organization", async () => {
    vi.mocked(organizationsApi.getPublicOrganization).mockRejectedValue(new ApiError(404, "Not Found", null));

    await renderAt(`/${SLUG}/meetings`);

    expect(await screen.findByText("Ten profil nie istnieje albo nie jest publiczny.")).toBeInTheDocument();
  });

  it("shows the load error with a retry that fetches the meetings again", async () => {
    vi.mocked(ownerItemsApi.getOrganizationOwnerMeetings)
      .mockRejectedValueOnce(new ApiError(500, "Server Error", null))
      .mockResolvedValue(meetings());

    await renderAt(`/${SLUG}/meetings`);

    expect(await screen.findByText(/Nie udało się wczytać spotkań\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Spotkania: Akademia Orlik" })).toBeInTheDocument();
    expect(ownerItemsApi.getOrganizationOwnerMeetings).toHaveBeenCalledTimes(2);
  });
});
