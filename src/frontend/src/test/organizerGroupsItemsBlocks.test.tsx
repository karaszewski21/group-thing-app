import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithRoute } from "./renderWithRoute";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getMeetingAvatar } from "../api/scenes";
import type { OrganizationGroup, OrganizationLayoutResponse, PublicOrganizationResponse } from "../api/organizations";
import { GroupsGridBlock, isGroupsGridEmpty } from "../features/organization-public/blocks/GroupsGridBlock";
import { isItemStatsEmpty, ItemStatsBlock } from "../features/organization-public/blocks/ItemStatsBlock";
import { isMeetingLinksEmpty, MeetingLinksBlock } from "../features/organization-public/blocks/MeetingLinksBlock";
import type { OrganizerPageData } from "../features/organization-public/layouts/types";
import { ExchangeModeTabs } from "../features/items/blocks/ExchangeModeTabs";
import { classicLayout, exchangeLayout, layoutGroup, meetingLink, scheduleLayout } from "./organizationLayoutFixtures";
import { createQueryWrapper } from "./queryClient";

vi.mock("../api/scenes", () => ({ getMeetingAvatar: vi.fn() }));

const SLUG = "akademia-orlik";

const organization: PublicOrganizationResponse = {
  slug: SLUG,
  name: "Akademia Orlik",
  primary_color: null,
  accent_color: null,
  page_layout: "SCHEDULE",
  palette_preset: null,
  description: null,
  logo: null,
  avatar: null,
  cover: null,
  gallery: [],
};

function group(id: string, overrides: Partial<OrganizationGroup> = {}): OrganizationGroup {
  return layoutGroup(id, {
    next_term: { id: `term-${id}`, occurs_on: "2026-10-15T09:30:00", attendee_count: 7 },
    upcoming_term_count: 4,
    ...overrides,
  });
}

function pageData(directory: OrganizationLayoutResponse): OrganizerPageData {
  return { organization, directory, directoryStatus: "ready" };
}

function renderWithRouter(ui: ReactElement) {
  return renderWithRoute(ui, { url: "/", wrapper: createQueryWrapper() });
}

beforeEach(() => {
  vi.mocked(getMeetingAvatar).mockResolvedValue(null);
});

describe("GroupsGridBlock", () => {
  it("cards link to the next term and to the group's terms page, never to a filtered list or all meetings", () => {
    const data = pageData(
      scheduleLayout({ groups: [group("a", { name: "Maluchy 0-2" }), group("b", { name: "Rytmika", next_term: null })] }),
    );
    renderWithRouter(<GroupsGridBlock data={data} variant="cards" mode="visitor" />);

    expect(screen.getByRole("heading", { name: "Nasze grupy" })).toBeInTheDocument();
    const withTerm = screen.getByRole("link", { name: "Zobacz najbliższy termin grupy Maluchy 0-2" });
    expect(withTerm).toHaveTextContent("Zobacz najbliższy termin →");
    expect(withTerm).toHaveAttribute("href", `/${SLUG}/group/a/term/term-a`);
    const withTermCard = withTerm.closest("li")!;
    expect(withTermCard).toHaveTextContent("najbliższy: Cz 15 paź, 09:30");
    expect(withTermCard).toHaveTextContent("4 terminy · zapisanych: 7");

    const withoutTermCard = screen.getByRole("heading", { name: "Rytmika" }).closest("li")!;
    expect(withoutTermCard).toHaveTextContent("brak zaplanowanych terminów");
    expect(within(withoutTermCard).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      `/${SLUG}/group/b/terms`,
    ]);
    expect(document.querySelector('a[href*="group_id="]')).toBeNull();
    expect(screen.getByRole("link", { name: "Wszystkie terminy grupy Maluchy 0-2" })).toHaveAttribute(
      "href",
      `/${SLUG}/group/a/terms`,
    );
    expect(screen.queryByRole("link", { name: "Wszystkie spotkania →" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Wszystkie grupy →" })).toHaveAttribute("href", `/${SLUG}/groups`);
  });

  it("shows each group's 4:5 scene avatar, else the brand fill with the group initial", async () => {
    const data = pageData(
      scheduleLayout({
        groups: [
          group("a", {
            name: "Orliki 2017",
            scene_avatar: { url: "/media/scene/w1600.webp", thumb_url: "/media/scene/w400.webp", fit: null },
          }),
          group("b", { name: "Rytmika", scene_avatar: null }),
        ],
      }),
    );
    const { container } = renderWithRouter(<GroupsGridBlock data={data} variant="cards" mode="visitor" />);

    const [withScene, withoutScene] = screen.getAllByRole("listitem");
    const image = withScene.querySelector("img")!;
    expect(image).toHaveAttribute("src", "/media/scene/w400.webp");
    expect(image).toHaveAttribute("alt", "");
    expect(image.parentElement).toHaveClass("aspect-[4/5]");
    expect(withScene).not.toHaveTextContent(/Krąg|Boisko|Stół/);
    await waitFor(() => expect(getMeetingAvatar).toHaveBeenCalled());
    expect(withoutScene.querySelector("img")).toBeNull();
    expect(within(withoutScene).getByText("R")).toBeInTheDocument();
    expect(container.querySelectorAll('[class~="aspect-[4/5]"]')).toHaveLength(2);
  });

  it("featured spotlights the first group as 'Nasza grupa' with its next-term link", () => {
    const busy = group("a", {
      name: "Orliki 2017",
      next_term: { id: "t1", occurs_on: "2026-10-14T17:00:00", attendee_count: 20 },
    });
    renderWithRouter(
      <GroupsGridBlock data={pageData(scheduleLayout({ groups: [busy, group("b")] }))} variant="featured" mode="visitor" />,
    );

    expect(screen.getByRole("heading", { name: "Nasza grupa" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Zobacz najbliższy termin grupy Orliki 2017" })).toHaveAttribute(
      "href",
      `/${SLUG}/group/a/term/t1`,
    );
  });
});

describe("MeetingLinksBlock", () => {
  it("shows each meeting as its kind and date only, linking to its page", () => {
    const data = pageData(
      exchangeLayout({
        term_links: [
          meetingLink(`/${SLUG}/group/g1/term/t1`, "2026-10-14T17:00:00"),
          meetingLink(`/${SLUG}/event/e1`, "2026-10-17T10:00:00", "EVENT"),
        ],
      }),
    );
    renderWithRouter(<MeetingLinksBlock data={data} mode="visitor" />);

    const chips = within(screen.getByRole("list")).getAllByRole("link");
    expect(chips.map((chip) => chip.textContent)).toEqual(["Zajęcia Śr 14 paź, 17:00›", "Wydarzenie So 17 paź, 10:00›"]);
    expect(chips[1]).toHaveAttribute("href", `/${SLUG}/event/e1`);
    expect(chips[0]).toHaveClass("min-h-[44px]");
  });
});

describe("ItemStatsBlock", () => {
  it("shows the available item count per mode, both tiles leading to the items page", () => {
    renderWithRouter(<ItemStatsBlock data={pageData(scheduleLayout({ item_stats: { GIFT: 0, SWAP: 2, POINTS: 0 } }))} mode="visitor" />);

    expect(screen.getByRole("link", { name: "0 Chcę oddać" })).toHaveAttribute("href", `/${SLUG}/items`);
    expect(screen.getByRole("link", { name: "2 Chcę się zamienić" })).toHaveAttribute("href", `/${SLUG}/items`);
    expect(screen.getByRole("link", { name: "Wszystkie rzeczy →" })).toHaveAttribute("href", `/${SLUG}/items`);
  });
});

describe("group and item isEmpty predicates", () => {
  it("hide each block exactly when its layout's data is empty or absent", () => {
    expect(isGroupsGridEmpty(pageData(scheduleLayout()))).toBe(true);
    expect(isGroupsGridEmpty(pageData(scheduleLayout({ groups: [group("a")] })))).toBe(false);
    expect(isGroupsGridEmpty(pageData(classicLayout()))).toBe(true);

    expect(isItemStatsEmpty(pageData(scheduleLayout()))).toBe(true);
    expect(isItemStatsEmpty(pageData(scheduleLayout({ item_stats: { GIFT: 1, SWAP: 0, POINTS: 0 } })))).toBe(false);
    expect(isItemStatsEmpty(pageData(exchangeLayout()))).toBe(true);

    expect(isMeetingLinksEmpty(pageData(exchangeLayout()))).toBe(true);
    expect(isMeetingLinksEmpty(pageData(exchangeLayout({ term_links: [meetingLink("/x", "2026-10-14T17:00:00")] })))).toBe(
      false,
    );
  });
});

describe("ExchangeModeTabs", () => {
  function renderTabs(counts: { GIFT: number; SWAP: number; POINTS: number; RESERVED?: number }, onSelect = vi.fn()) {
    renderWithRouter(
      <ExchangeModeTabs
        counts={counts}
        selected="ALL"
        onSelect={onSelect}
        allLabel="Wszystkie"
        ariaLabel="Rzeczy"
        tabId={(filter) => `tab-${filter}`}
        panelId="panel"
      />,
    );
    return within(screen.getByRole("tablist", { name: "Rzeczy" }));
  }

  it("wraps the tab strip, adds the reserved tab only with its count and disables empty modes", () => {
    const onSelect = vi.fn();
    const tablist = renderTabs({ GIFT: 0, SWAP: 2, POINTS: 0, RESERVED: 1 }, onSelect);

    expect(screen.getByRole("tablist")).toHaveClass("flex", "flex-wrap");
    expect(tablist.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Wszystkie 3",
      "Chcę oddać 0",
      "Chcę się zamienić 2",
      "Za punkty 0",
      "Zarezerwowane 1",
    ]);
    expect(tablist.getByRole("tab", { name: /Chcę oddać/ })).toBeDisabled();
    expect(tablist.getByRole("tab", { name: /Za punkty/ })).toBeDisabled();
    fireEvent.click(tablist.getByRole("tab", { name: /Chcę się zamienić/ }));
    expect(onSelect).toHaveBeenCalledWith("SWAP");
  });
});
