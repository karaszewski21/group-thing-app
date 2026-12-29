// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EventDetailResponse } from "../api/events";
import type { PublicCircleResponse } from "../api/groups";
import type { ItemDetailsResponse } from "../api/items";
import type { PublicOrganizationResponse } from "../api/organizations";
import { generateMetadata as itemPageMetadata } from "../app/(public)/[slug]/product/[id]/page";
import { generateMetadata as eventPageMetadata } from "../app/(public)/[slug]/event/[eventId]/page";
import { generateMetadata as termPageMetadata } from "../app/(public)/[slug]/group/[groupId]/term/[termId]/page";
import { generateMetadata as ownerPageMetadata } from "../app/(public)/[slug]/(owner)/page";
import { generateMetadata as groupsPageMetadata } from "../app/(public)/[slug]/groups/page";
import { eventMetadata, itemMetadata, organizationMetadata, termMetadata, withCanonical } from "../lib/publicMetadata";
import { DISABLED_PUBLIC_HOST, parsePublicHost } from "../routing/subdomains";

vi.mock("server-only", () => ({}));

const ORGANIZATION: PublicOrganizationResponse = {
  slug: "muzyczne-skrzaty",
  name: "Muzyczne Skrzaty",
  primary_color: "#7a2a4f",
  accent_color: null,
  page_layout: "DEFAULT",
  palette_preset: null,
  description: null,
  logo: null,
  avatar: null,
  cover: { url: "https://cdn.example/cover.webp", thumb_url: "https://cdn.example/t.webp", frame: null },
  gallery: [],
};

const EVENT: EventDetailResponse = {
  id: "ev-1",
  name: "Piknik wymiany",
  description: null,
  starts_at: "2026-11-07T14:00:00",
  ends_at: null,
  location: null,
  created_at: "2026-11-01T10:00:00",
  updated_at: "2026-11-01T10:00:00",
  author_slug: "muzyczne-skrzaty",
  banner_url: null,
  attendee_count: 0,
  is_author: false,
  author_display_name: "Muzyczne Skrzaty",
  organization: null,
  participants: [],
  is_attending: false,
  has_ended: false,
  open_reservations: null,
};

const CIRCLE: PublicCircleResponse = {
  id: "group-1",
  name: "Nutki dla starszaków",
  organizer_display_name: "Muzyczne Skrzaty",
  organizer_slug: "muzyczne-skrzaty",
  organizer_party_id: null,
  visibility: "PUBLIC",
  term: null,
  guardians: [],
  organization: null,
};

const ITEM: ItemDetailsResponse = {
  id: "it-1",
  product_id: "p-1",
  name: "Rowerek biegowy",
  category_id: "c-1",
  category_name: "Rowery",
  condition: "GOOD",
  listing_status: "ACTIVE",
  description: "Mało używany.",
  photos: [{ id: "ph-1", url: "https://cdn.example/rower.webp", thumb_url: "https://cdn.example/t.webp", status: "APPROVED", sort_order: 0 }],
  product_photo_url: "https://cdn.example/catalog.webp",
  is_owner: false,
  location_id: null,
  deleted_at: null,
  status: { code: "AVAILABLE", term_occurs_on: null, due_date: null, counterparty_label: null, personal_pickup: false },
};

function stubFetch(response: () => Promise<Response>) {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(() => response());
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const PAGES = [
  {
    kind: "organization",
    load: () => ownerPageMetadata({ params: Promise.resolve({ slug: "muzyczne-skrzaty" }) }),
    path: "/api/public/organizations/muzyczne-skrzaty",
    dto: ORGANIZATION,
    expected: organizationMetadata(ORGANIZATION),
  },
  {
    kind: "event",
    load: () => eventPageMetadata({ params: Promise.resolve({ eventId: "ev-1" }) }),
    path: "/api/public/events/ev-1",
    dto: EVENT,
    expected: eventMetadata(EVENT),
  },
  {
    kind: "term",
    load: () => termPageMetadata({ params: Promise.resolve({ groupId: "group-1", termId: "term-1" }) }),
    path: "/api/public/groups/group-1?term_id=term-1",
    dto: CIRCLE,
    expected: termMetadata(CIRCLE),
  },
  {
    kind: "item",
    load: () => itemPageMetadata({ params: Promise.resolve({ slug: "muzyczne-skrzaty", id: "it-1" }) }),
    path: "/api/public/items/it-1/details",
    dto: ITEM,
    expected: itemMetadata(ITEM),
  },
];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("page generateMetadata", () => {
  it.each(PAGES)("$kind page reads its DTO anonymously and maps it", async ({ load, path, dto, expected }) => {
    const fetchMock = stubFetch(() => Promise.resolve(Response.json(dto)));

    const metadata = await load();

    expect(metadata).toEqual(expected);
    expect(metadata.title).toBe(dto.name);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(new URL(url).pathname + new URL(url).search).toBe(path);
    expect(init).toEqual({ cache: "no-store", signal: expect.any(AbortSignal) });
  });

  it.each(PAGES.flatMap(({ kind, load }) => [
    { kind, failure: "a 404", load, response: () => Promise.resolve(new Response("{}", { status: 404 })) },
    { kind, failure: "an unreachable backend", load, response: () => Promise.reject(new TypeError("fetch failed")) },
  ]))("$kind page falls back to the root default on $failure", async ({ load, response }) => {
    stubFetch(response);

    await expect(load()).resolves.toEqual({});
  });

  it("an item previews its first photo, else the catalog photo, and a deleted item gets none", () => {
    expect(itemMetadata(ITEM)).toMatchObject({
      title: "Rowerek biegowy",
      openGraph: { description: "Rowery · Stan: Dobry. Mało używany.", images: ["https://cdn.example/rower.webp"] },
    });
    expect(itemMetadata({ ...ITEM, photos: [] }).openGraph).toMatchObject({
      images: ["https://cdn.example/catalog.webp"],
    });
    expect(itemMetadata({ ...ITEM, deleted_at: "2026-11-01T10:00:00" })).toEqual({});
  });

  it("does not fetch an Organization for a person profile slug", async () => {
    const fetchMock = stubFetch(() => Promise.resolve(Response.json(ORGANIZATION)));

    const metadata = await ownerPageMetadata({
      params: Promise.resolve({ slug: "3f2b8c1e-9a4d-4e6b-8f1a-2c3d4e5f6a7b" }),
    });

    expect(metadata).toEqual({});
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("canonical metadata", () => {
  const CONFIG = parsePublicHost("https://gooo.pl");

  it("withCanonical adds the base and canonical URL and merges og:url into the existing openGraph", () => {
    const metadata = withCanonical(eventMetadata(EVENT), "/muzyczne-skrzaty/event/ev-1", CONFIG);

    expect(metadata.metadataBase).toEqual(new URL("https://gooo.pl"));
    expect(metadata.alternates).toEqual({ canonical: "https://muzyczne-skrzaty.gooo.pl/event/ev-1" });
    expect(metadata.openGraph).toEqual({
      ...eventMetadata(EVENT).openGraph,
      url: "https://muzyczne-skrzaty.gooo.pl/event/ev-1",
    });
    expect(metadata.title).toBe("Piknik wymiany");
  });

  it("withCanonical leaves the metadata unchanged with the feature off or without a source", () => {
    const base = eventMetadata(EVENT);

    expect(withCanonical(base, "/muzyczne-skrzaty/event/ev-1", DISABLED_PUBLIC_HOST)).toBe(base);
    expect(withCanonical(base, null, CONFIG)).toBe(base);
  });

  it("the event page takes its canonical URL from the author slug", async () => {
    vi.stubEnv("APP_PUBLIC_BASE_URL", "https://gooo.pl");
    stubFetch(() => Promise.resolve(Response.json(EVENT)));

    const metadata = await eventPageMetadata({ params: Promise.resolve({ slug: "inny-slug", eventId: "ev-1" }) });

    expect(metadata.alternates).toEqual({ canonical: "https://muzyczne-skrzaty.gooo.pl/event/ev-1" });
    expect(metadata.openGraph).toMatchObject({ title: "Piknik wymiany", url: "https://muzyczne-skrzaty.gooo.pl/event/ev-1" });
  });

  it("the groups page is canonical only for an existing Organization", async () => {
    vi.stubEnv("APP_PUBLIC_BASE_URL", "https://gooo.pl");
    stubFetch(() => Promise.resolve(Response.json(ORGANIZATION)));

    await expect(groupsPageMetadata({ params: Promise.resolve({ slug: "muzyczne-skrzaty" }) })).resolves.toMatchObject({
      alternates: { canonical: "https://muzyczne-skrzaty.gooo.pl/groups" },
    });

    stubFetch(() => Promise.resolve(new Response("{}", { status: 404 })));
    await expect(groupsPageMetadata({ params: Promise.resolve({ slug: "nie-ma" }) })).resolves.toEqual({});
  });
});
