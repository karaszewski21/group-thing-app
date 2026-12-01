import { screen, waitFor, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getMeetingAvatar } from "../api/scenes";
import type {
  EventSearchResult,
  GroupSearchResult,
  OrganizationSearchResult,
  TermSearchResult,
} from "../api/search";
import { EventSearchTile } from "../features/search/EventSearchTile";
import { GroupSearchTile } from "../features/search/GroupSearchTile";
import { OrganizationSearchTile } from "../features/search/OrganizationSearchTile";
import { MEETING_GRID_CLASS, SearchResultsSkeleton } from "../features/search/SearchSkeleton";
import { TermSearchTile } from "../features/search/TermSearchTile";
import { createQueryWrapper } from "./queryClient";
import { renderWithRoute } from "./renderWithRoute";

vi.mock("../api/scenes", () => ({ getMeetingAvatar: vi.fn(), getSceneTemplates: vi.fn() }));

const SCENE_AVATAR = { url: "/media/scenes/1/avatar/w1600.webp", thumb_url: "/media/scenes/1/avatar/w400.webp", fit: null };

function makeTerm(overrides: Partial<TermSearchResult["meta"]> = {}): TermSearchResult {
  return {
    kind: "term",
    id: "t1",
    title: "Ognisko z pieczeniem kiełbasek",
    subtitle: "Fundacja Ruch",
    href: "/fundacja-ruch/term/t1",
    meta: {
      starts_at: "2026-11-28T18:00:00",
      place: "Polana Kabaty",
      in_my_groups: true,
      attendance_points: 5,
      scene_avatar: SCENE_AVATAR,
      ...overrides,
    },
  };
}

function makeEvent(bannerThumbUrl: string | null): EventSearchResult {
  return {
    kind: "event",
    id: "e1",
    title: "Kiermasz zabawek na Mokotowie",
    subtitle: "Pracownia Ciekawości",
    href: "/pracownia/event/e1",
    meta: { starts_at: "2026-11-29T10:00:00", place: "Park Morskie Oko", banner_thumb_url: bannerThumbUrl },
  };
}

function makeGroup(): GroupSearchResult {
  return {
    kind: "group",
    id: "g1",
    title: "Piłka nożna – Orliki U10",
    subtitle: "Fundacja Ruch",
    href: "/fundacja-ruch/group/g1/term/t9",
    meta: { description: null, next_starts_at: "2026-12-03T17:00:00", in_my_groups: true, scene_avatar: SCENE_AVATAR },
  };
}

function makeOrganization(media: { logo: string | null; cover: string | null }): OrganizationSearchResult {
  return {
    kind: "organization",
    id: "o1",
    title: "Fundacja Ruch",
    subtitle: null,
    href: "/fundacja-ruch",
    meta: { slug: "fundacja-ruch", logo_thumb_url: media.logo, cover_thumb_url: media.cover },
  };
}

function renderTile(ui: ReactElement) {
  return renderWithRoute(ui, { url: "/search", pattern: "/search", wrapper: createQueryWrapper() });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getMeetingAvatar).mockResolvedValue(null);
});

describe("search tiles", () => {
  it("a term tile shows its scene avatar, the date chip, the points and the group pill", () => {
    const { container } = renderTile(<TermSearchTile result={makeTerm()} />);

    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/fundacja-ruch/term/t1");
    expect(link).toHaveClass("aspect-[4/5]");
    expect(container.querySelector("img")).toHaveAttribute("src", SCENE_AVATAR.thumb_url);
    expect(getMeetingAvatar).not.toHaveBeenCalled();
    expect(within(link).getByText("sob 28 lis")).toHaveClass("bg-paper", "text-ink");
    expect(link).toHaveTextContent("+5 pkt za obecność");
    expect(link).toHaveTextContent("Spotkanie");
    expect(link).toHaveTextContent("18:00 · Polana Kabaty");
    expect(link).toHaveTextContent("W Twoich grupach");
  });

  it("a term tile without a scene falls back to the system avatar, then to the brand initial", async () => {
    vi.mocked(getMeetingAvatar).mockResolvedValueOnce({ url: "/media/sys/w1600.webp", thumb_url: "/media/sys/w400.webp" });
    const plain = makeTerm({ scene_avatar: null, attendance_points: 0, in_my_groups: false });
    const system = renderTile(<TermSearchTile result={plain} />);
    await waitFor(() => expect(system.container.querySelector("img")).toHaveAttribute("src", "/media/sys/w400.webp"));
    expect(screen.getByRole("link")).not.toHaveTextContent("pkt");
    expect(screen.getByRole("link")).not.toHaveTextContent("W Twoich grupach");
    system.unmount();

    const brand = renderTile(<TermSearchTile result={plain} />);
    const initial = await screen.findByText("O");
    expect(initial.parentElement).toHaveClass("bg-primary");
    expect(brand.container.querySelector("img")).toBeNull();
  });

  it("an event tile shows its banner, or the brand fill with a calendar, and keeps the organizer for readers", () => {
    const withBanner = renderTile(<EventSearchTile result={makeEvent("/media/events/e1/w400.webp")} />);
    const link = screen.getByRole("link");
    expect(withBanner.container.querySelector("img")).toHaveAttribute("src", "/media/events/e1/w400.webp");
    expect(link).toHaveTextContent("Wydarzenie");
    expect(link).toHaveTextContent("10:00 · Park Morskie Oko");
    expect(within(link).getByText(/Pracownia Ciekawości/)).toHaveClass("sr-only");
    expect(link).toHaveAttribute("title", "Kiermasz zabawek na Mokotowie · Pracownia Ciekawości");
    withBanner.unmount();

    const plain = renderTile(<EventSearchTile result={makeEvent(null)} />);
    expect(plain.container.querySelector("img")).toBeNull();
    expect(plain.container.querySelector(".bg-primary svg")).not.toBeNull();
  });

  it("a group tile shows its organizer, the nearest meeting and the group pill", () => {
    renderTile(<GroupSearchTile result={makeGroup()} />);

    const link = screen.getByRole("link");
    expect(link).toHaveTextContent("Grupa");
    expect(link).toHaveTextContent("Fundacja Ruch");
    expect(link).toHaveTextContent("Najbliżej: czw 3 gru, 17:00");
    expect(link).toHaveTextContent("W Twoich grupach");
  });

  it("an organization tile shows its cover and logo, else the gradient and initials, with no locality or counts", () => {
    const media = renderTile(
      <OrganizationSearchTile result={makeOrganization({ logo: "/media/o1/logo/w400.webp", cover: "/media/o1/cover/w400.webp" })} />,
    );
    const sources = Array.from(media.container.querySelectorAll("img")).map((img) => img.getAttribute("src"));
    expect(sources).toEqual(["/media/o1/cover/w400.webp", "/media/o1/logo/w400.webp"]);
    expect(screen.getByRole("link")).toHaveTextContent(/^Organizacja\s*Fundacja Ruch$/);
    media.unmount();

    const plain = renderTile(<OrganizationSearchTile result={makeOrganization({ logo: null, cover: null })} />);
    expect(plain.container.querySelector("img")).toBeNull();
    expect(plain.container.querySelector(".from-primary-soft.to-accent")).not.toBeNull();
    expect(screen.getByText("FR")).toBeInTheDocument();
  });

  it.each([
    ["term", <TermSearchTile key="t" result={makeTerm()} />, "sobota 28 listopada, Fundacja Ruch"],
    ["event", <EventSearchTile key="e" result={makeEvent(null)} />, "niedziela 29 listopada, Pracownia Ciekawości"],
    ["group", <GroupSearchTile key="g" result={makeGroup()} />, "Najbliższe spotkanie: czwartek 3 grudnia, 17:00"],
  ])("a %s tile is one link with a title and a hidden full-date line", (_kind, ui, hidden) => {
    const { container } = renderTile(ui);

    expect(container.querySelectorAll("a")).toHaveLength(1);
    expect(screen.getByRole("link")).toHaveAttribute("title");
    expect(screen.getByText(hidden)).toHaveClass("sr-only");
  });
});

describe("search tile skeletons", () => {
  it("meeting placeholders are 4:5 tiles in the meeting grid, hidden from readers", () => {
    const { container } = renderWithRoute(<SearchResultsSkeleton mode="events" />, { url: "/search" });

    const grid = container.firstElementChild!;
    expect(grid).toHaveAttribute("aria-hidden", "true");
    expect(grid).toHaveClass(...MEETING_GRID_CLASS.split(" "));
    expect(grid.children).toHaveLength(4);
    for (const tile of Array.from(grid.children)) expect(tile).toHaveClass("aspect-[4/5]");
  });
});
