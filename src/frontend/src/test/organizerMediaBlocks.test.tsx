import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { renderWithRoute } from "./renderWithRoute";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicCover, PublicMedia } from "../api/media";
import type { PublicOrganizationResponse } from "../api/organizations";
import { GalleryBlock } from "../features/organization-public/blocks/GalleryBlock";
import { HeroBlock } from "../features/organization-public/blocks/HeroBlock";
import { LayoutRenderer } from "../features/organization-public/LayoutRenderer";
import { OwnerPageEditingContext, type OwnerPageEditing } from "../features/owner-page/ownerPageEditing";
import { LAYOUT_REGISTRY, resolveLayout } from "../features/organization-public/layouts/registry";
import type { OrganizerPageData, RenderMode } from "../features/organization-public/layouts/types";
import { createQueryWrapper } from "./queryClient";
import { classicLayout } from "./organizationLayoutFixtures";


const SLUG = "rodzinny-grajdolek";
const NAME = "Rodzinny Grajdołek";

function media(n: number): PublicMedia {
  return { url: `https://cdn.test/org/${n}.webp`, thumb_url: `https://cdn.test/org/${n}-thumb.webp` };
}

function coverPhoto(n: number): PublicCover {
  return { ...media(n), frame: null };
}

function pageData(overrides: Partial<PublicOrganizationResponse> = {}): OrganizerPageData {
  return {
    organization: {
      slug: SLUG,
      name: NAME,
      primary_color: null,
      accent_color: null,
      page_layout: "CLASSIC",
      // SUN resolves `on-primary` to ink: the cover text must not depend on it.
      palette_preset: "SUN",
      description: null,
      logo: null,
      avatar: null,
      cover: null,
      gallery: [],
      ...overrides,
    },
    directory: classicLayout(),
    directoryStatus: "ready",
  };
}

function renderLayout(key: string, data: OrganizerPageData, mode: RenderMode = "visitor", editing: OwnerPageEditing | null = null) {
  const layout = <LayoutRenderer layout={resolveLayout(key)} data={data} mode={mode} />;
  return renderWithRoute(<OwnerPageEditingContext.Provider value={editing}>{layout}</OwnerPageEditingContext.Provider>, {
    url: `/${SLUG}`,
    pattern: "/:slug",
    wrapper: createQueryWrapper(),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(cleanup);

describe("HeroBlock media", () => {
  it.each([
    ["cover", "h-19", "rounded-[20px]"],
    ["compact", "h-19", "rounded-[20px]"],
    ["centered", "h-24", "rounded-[26px]"],
  ])("shows the logo thumb in the %s variant and falls back to initials on error", (variant, size, radius) => {
    const { container } = renderWithRoute(
      <HeroBlock data={pageData({ logo: media(1) })} variant={variant} mode="visitor" />,
      { url: "/" },
    );

    const logo = container.querySelector(`img[src="${media(1).thumb_url}"]`) as HTMLImageElement;
    expect(logo).not.toBeNull();
    expect(logo).toHaveAttribute("alt", "");
    expect(logo).toHaveClass(size, radius, "object-cover");
    expect(screen.queryByText("RG")).not.toBeInTheDocument();

    fireEvent.error(logo);
    expect(container.querySelector(`img[src="${media(1).thumb_url}"]`)).toBeNull();
    expect(screen.getByText("RG")).toBeInTheDocument();
  });

  it("renders the cover image in every hero variant", () => {
    for (const [variant, placement] of [
      ["cover", "absolute"],
      ["centered", "absolute"],
      ["compact", "h-full"],
    ]) {
      const { container } = renderWithRoute(
        <HeroBlock data={pageData({ cover: coverPhoto(2) })} variant={variant} mode="visitor" />,
        { url: "/" },
      );
      const cover = container.querySelector(`img[src="${media(2).url}"]`);
      expect(cover, variant).toHaveAttribute("alt", "");
      expect(cover, variant).toHaveClass(placement, "object-cover");
      cleanup();
    }
  });

  it("drops the compact cover strip when the cover fails, keeping the top bar", () => {
    const { container } = renderWithRoute(
      <HeroBlock data={pageData({ cover: coverPhoto(2) })} variant="compact" mode="visitor" />,
      { url: "/" },
    );

    fireEvent.error(container.querySelector(`img[src="${media(2).url}"]`)!);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: NAME })).toHaveClass("text-ink");
  });

  it("keeps the centered hero's name in on-primary, below the banner, with or without a cover, and shows no address", () => {
    const { container } = renderWithRoute(
      <HeroBlock data={pageData({ cover: coverPhoto(2) })} variant="centered" mode="visitor" />,
      { url: "/" },
    );
    const name = screen.getByRole("heading", { level: 1, name: NAME });
    expect(name).toHaveClass("text-on-primary");
    expect(screen.queryByText(new RegExp(`/${SLUG}$`))).toBeNull();
    expect(screen.getByText("RG")).toHaveClass("border-on-ink");
    expect(container.querySelector(".via-scrim-strong")).not.toBeNull();

    fireEvent.error(container.querySelector(`img[src="${media(2).url}"]`)!);
    expect(container.querySelector("img")).toBeNull();
    expect(name).toHaveClass("text-on-primary");
    expect(screen.getByText("RG")).toHaveClass("border-on-primary");
    expect(container.querySelector(".via-scrim-strong")).toBeNull();
  });

  it("keeps the name and logo ring in the fixed light token over a cover, and on-primary after it fails", () => {
    const { container } = renderWithRoute(<HeroBlock data={pageData({ cover: coverPhoto(2) })} variant="cover" mode="visitor" />, { url: "/" });
    const name = screen.getByRole("heading", { level: 1, name: NAME });
    const ring = screen.getByText("RG");
    expect(name).toHaveClass("text-on-ink");
    expect(name).not.toHaveClass("text-on-primary");
    expect(screen.queryByText(new RegExp(`/${SLUG}$`))).toBeNull();
    expect(ring).toHaveClass("border-on-ink");
    expect(ring).not.toHaveClass("border-on-primary");
    expect(container.querySelector(".to-scrim-strong")).not.toBeNull();

    fireEvent.error(container.querySelector(`img[src="${media(2).url}"]`)!);
    expect(container.querySelector("img")).toBeNull();
    expect(name).toHaveClass("text-on-primary");
    expect(name).not.toHaveClass("text-on-ink");
    expect(screen.getByText("RG")).toHaveClass("border-on-primary");
    expect(container.querySelector(".to-scrim-strong")).toBeNull();
  });
});

describe("GalleryBlock", () => {
  it.each([
    [3, "grid-cols-3", "aspect-square", "thumb_url"],
    [2, "grid-cols-2", "aspect-square", "thumb_url"],
    [1, "grid-cols-1", "aspect-[4/3]", "url"],
  ] as const)("lays out %i photo(s) as %s", (count, columns, aspect, rendition) => {
    const gallery = Array.from({ length: count }, (_, i) => media(i + 1));
    render(<GalleryBlock data={pageData({ gallery })} variant="grid" mode="visitor" />);

    const section = screen.getByRole("region", { name: "Galeria" });
    expect(within(section).getByRole("heading", { name: "Galeria" })).toHaveClass("font-serif");
    expect(within(section).getByRole("list")).toHaveClass(columns);
    const images = within(section).getAllByRole("img");
    expect(images.map((img) => img.getAttribute("alt"))).toEqual(
      gallery.map((_, i) => `${NAME} — zdjęcie ${i + 1} z ${count}`),
    );
    expect(images.map((img) => img.getAttribute("src"))).toEqual(gallery.map((photo) => photo[rendition]));
    for (const img of images) expect(img).toHaveClass(aspect);
    expect(within(section).queryByRole("link")).toBeNull();
    expect(within(section).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(
      gallery.map((_, i) => `Powiększ zdjęcie ${i + 1} z ${count}`),
    );
  });

  it("opens the full-size photo in the viewer from a tile", () => {
    const gallery = [media(1), media(2), media(3)];
    render(<GalleryBlock data={pageData({ gallery })} variant="grid" mode="visitor" />);

    fireEvent.click(screen.getByRole("button", { name: "Powiększ zdjęcie 2 z 3" }));

    const viewer = screen.getByRole("dialog", { name: `${NAME} — galeria` });
    expect(within(viewer).getByRole("img")).toHaveAttribute("src", gallery[1].url);
    expect(within(viewer).getByText("2 / 3")).toBeInTheDocument();
  });
});

describe("LayoutRenderer gallery slot", () => {
  it("places the gallery directly after about in all five layouts", () => {
    for (const layout of Object.values(LAYOUT_REGISTRY)) {
      const blocks = layout.blocks.map((slot) => slot.block);
      const about = blocks.indexOf("about");
      expect(about, layout.key).toBeGreaterThan(-1);
      // LINKS draws its gallery heading on the primary-colored page.
      const variant = layout.key === "LINKS" ? "on-primary" : "grid";
      expect(layout.blocks[about + 1], layout.key).toMatchObject({ block: "gallery", variant });
    }
  });

  it("hides an empty gallery from visitors and renders a non-empty one", () => {
    renderLayout("CLASSIC", pageData());
    expect(screen.queryByRole("region", { name: "Galeria" })).not.toBeInTheDocument();
    expect(screen.queryByText("Galeria")).not.toBeInTheDocument();
    cleanup();

    renderLayout("CLASSIC", pageData({ gallery: [media(1), media(2)] }));
    expect(screen.getByRole("region", { name: "Galeria" })).toBeInTheDocument();
  });

  it("gives the owner an empty gallery with ＋ in place, even while the directory still loads", () => {
    const data: OrganizerPageData = { ...pageData(), directory: null, directoryStatus: "loading" };
    const editing: OwnerPageEditing = {
      faceKind: "LOGO",
      media: [],
      coverShapes: [],
      actions: { upload: vi.fn(), remove: vi.fn(), setFrame: vi.fn(), reorder: vi.fn() },
      initials: "RG",
      name: { label: "Nazwa", hint: "", editLabel: "Zmień nazwę", save: vi.fn() },
      about: { label: "O nas", placeholder: "", addLabel: "Dodaj opis", editLabel: "Zmień opis", save: vi.fn() },
      openDesign: vi.fn(),
      notify: vi.fn(),
    };
    const { container } = renderLayout("CLASSIC", data, "owner-edit", editing);

    expect(container.querySelector('[data-ghost="gallery"]')).toBeNull();
    const gallery = screen.getByRole("region", { name: /Galeria/ });
    expect(within(gallery).getByText("0/3")).toBeInTheDocument();
    expect(within(gallery).getByLabelText("Dodaj zdjęcie do galerii")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dodaj opis" })).toBeInTheDocument();
  });
});
