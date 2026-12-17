import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import * as recentlyViewedApi from "../api/recentlyViewed";
import type { ProductSearchResult } from "../api/search";
import { saveConsent } from "../features/consent/consentStore";
import { RecentlyViewedSection } from "../features/home/RecentlyViewedSection";
import { clearRecentlyViewed, recordView } from "../features/home/recentlyViewedStore";
import { createQueryWrapper } from "./queryClient";
import { renderWithRoute } from "./renderWithRoute";

vi.mock("../api/recentlyViewed", () => ({ getItemsByIds: vi.fn() }));
vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ token: null, username: null }) }));

const IDS = Array.from({ length: 8 }, (_, index) => `00000000-0000-4000-8000-00000000000${index}`);

function product(id: string, title: string): ProductSearchResult {
  return {
    kind: "product",
    id,
    title,
    subtitle: null,
    href: `/ania/product/${id}`,
    meta: {
      mode: "GIFT",
      points_price: null,
      condition: "GOOD",
      thumb_url: null,
      reserved: false,
      reserved_until: null,
      pending_proposals: 0,
      proposed_by_me: false,
    },
  };
}

/** Records `ids` so the newest (the first) leads the list. */
function viewed(ids: string[]) {
  [...ids].reverse().forEach(recordView);
}

function renderSection() {
  return renderWithRoute(<RecentlyViewedSection />, { url: "/", wrapper: createQueryWrapper() });
}

beforeEach(() => {
  vi.resetAllMocks();
  clearRecentlyViewed();
  saveConsent({ maps: false, functional: true });
});

describe("RecentlyViewedSection", () => {
  it("renders nothing and asks for nothing without viewed items", () => {
    const { container } = renderSection();

    expect(container).toBeEmptyDOMElement();
    expect(recentlyViewedApi.getItemsByIds).not.toHaveBeenCalled();
  });

  it("shows the heading and one skeleton tile per id, at most 6, while the cards load", async () => {
    viewed(IDS);
    vi.mocked(recentlyViewedApi.getItemsByIds).mockReturnValue(new Promise(() => {}));

    renderSection();

    const section = screen.getByRole("region", { name: "Ostatnio oglądane" });
    expect(section).toHaveAttribute("aria-busy", "true");
    expect(within(section).getByRole("button", { name: "Wyczyść" })).toBeInTheDocument();
    const skeleton = section.querySelector('ul[aria-hidden="true"]');
    expect(skeleton?.querySelectorAll("li")).toHaveLength(6);
    await waitFor(() => expect(recentlyViewedApi.getItemsByIds).toHaveBeenCalledWith(IDS));
  });

  it("lists the cards in the order the server returns them for the stored ids", async () => {
    viewed(IDS.slice(0, 3));
    vi.mocked(recentlyViewedApi.getItemsByIds).mockResolvedValue([
      product(IDS[0], "Rowerek"),
      product(IDS[2], "Kurtka"),
    ]);

    renderSection();

    const strip = await screen.findByRole("list", { name: "Ostatnio oglądane" });
    const links = within(strip).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([expect.stringContaining("Rowerek"), expect.stringContaining("Kurtka")]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      `/ania/product/${IDS[0]}`,
      `/ania/product/${IDS[2]}`,
    ]);
    expect(recentlyViewedApi.getItemsByIds).toHaveBeenCalledWith(IDS.slice(0, 3));
    expect(screen.getByRole("region", { name: "Ostatnio oglądane" })).toHaveAttribute("aria-busy", "false");
  });

  it.each([
    ["an empty result", () => vi.mocked(recentlyViewedApi.getItemsByIds).mockResolvedValue([])],
    [
      "a timeout",
      () =>
        vi
          .mocked(recentlyViewedApi.getItemsByIds)
          .mockRejectedValue(new ApiError(503, "Service Unavailable", { detail: "Spróbuj później", status: 503, title: "Błąd" })),
    ],
  ])("renders nothing on %s", async (_label, answer) => {
    viewed(IDS.slice(0, 2));
    answer();

    const { container } = renderSection();

    await waitFor(() => expect(container).toBeEmptyDOMElement());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("„Wyczyść” removes the section and the cookie at once", async () => {
    viewed(IDS.slice(0, 1));
    vi.mocked(recentlyViewedApi.getItemsByIds).mockResolvedValue([product(IDS[0], "Rowerek")]);

    const { container } = renderSection();
    await screen.findByRole("list", { name: "Ostatnio oglądane" });

    act(() => fireEvent.click(screen.getByRole("button", { name: "Wyczyść" })));

    expect(container).toBeEmptyDOMElement();
    expect(document.cookie).not.toContain("recently_viewed=");
  });
});
