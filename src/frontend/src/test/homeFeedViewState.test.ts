import { describe, expect, it } from "vitest";
import type { ProductSearchResult } from "../api/search";
import type { Locality } from "../api/locations";
import {
  resolveHomeFeedView,
  resolveHomeSectionView,
  resolveRecentlyViewedView,
  type HomeFeedView,
  type HomeSectionView,
  type LocationConsent,
  type RecentlyViewedView,
  type SectionSearch,
} from "../features/home/homeFeedViewState";
import { makeLocality } from "./fixtures/locations";

const KETY = makeLocality();
const POINT = { lat: 49.88, lng: 19.22 };
const ITEM: ProductSearchResult = {
  kind: "product",
  id: "it-1",
  title: "Rowerek",
  subtitle: null,
  href: "/ania/product/it-1",
  meta: { mode: "GIFT", points_price: null, condition: "GOOD", thumb_url: null, reserved: false, reserved_until: null, pending_proposals: 0, proposed_by_me: false },
};

describe("resolveHomeFeedView", () => {
  it.each<[string, LocationConsent, { data: Locality | null; loading: boolean }, HomeFeedView]>([
    ["permission unknown yet", { kind: "checking" }, { data: null, loading: false }, { kind: "pending" }],
    ["browser locating", { kind: "locating" }, { data: null, loading: false }, { kind: "pending" }],
    ["undecided visitor", { kind: "ask" }, { data: null, loading: false }, { kind: "recent", location: "ask" }],
    [
      "declined or turned off",
      { kind: "off", canTurnOn: true },
      { data: null, loading: false },
      { kind: "recent", location: "turnOn" },
    ],
    [
      "blocked by the browser",
      { kind: "off", canTurnOn: false },
      { data: null, loading: false },
      { kind: "recent", location: "none" },
    ],
    ["locality loading", { kind: "located", point: POINT }, { data: null, loading: true }, { kind: "pending" }],
    ["locality found", { kind: "located", point: POINT }, { data: KETY, loading: false }, { kind: "nearby", locality: KETY }],
    [
      "no locality near",
      { kind: "located", point: POINT },
      { data: null, loading: false },
      { kind: "recent", location: "none" },
    ],
  ])("%s", (_label, consent, nearest, expected) => {
    expect(resolveHomeFeedView(consent, nearest)).toEqual(expected);
  });
});

const search = (overrides: Partial<SectionSearch> = {}): SectionSearch => ({
  items: [],
  loading: false,
  error: null,
  ...overrides,
});

describe("resolveHomeSectionView", () => {
  it.each<[string, boolean, SectionSearch | null, SectionSearch, HomeSectionView]>([
    ["feed pending", true, null, search({ items: [ITEM] }), { kind: "loading" }],
    ["recent loading", false, null, search({ loading: true }), { kind: "loading" }],
    ["recent error", false, null, search({ error: "Błąd" }), { kind: "error", message: "Błąd" }],
    ["recent empty", false, null, search(), { kind: "empty" }],
    [
      "recent results",
      false,
      null,
      search({ items: [ITEM] }),
      { kind: "results", items: [ITEM], source: "recent", fallback: false },
    ],
    ["nearby loading", false, search({ loading: true }), search({ loading: true }), { kind: "loading" }],
    ["nearby error", false, search({ error: "Błąd" }), search(), { kind: "error", message: "Błąd" }],
    [
      "nearby results",
      false,
      search({ items: [ITEM] }),
      search({ loading: true }),
      { kind: "results", items: [ITEM], source: "nearby", fallback: false },
    ],
    ["nearby empty, recent loading", false, search(), search({ loading: true }), { kind: "loading" }],
    [
      "nearby empty falls back to recent",
      false,
      search(),
      search({ items: [ITEM] }),
      { kind: "results", items: [ITEM], source: "recent", fallback: true },
    ],
    ["nothing anywhere", false, search(), search(), { kind: "empty" }],
  ])("%s", (_label, pending, nearby, recent, expected) => {
    expect(resolveHomeSectionView(pending, nearby, recent)).toEqual(expected);
  });
});

describe("resolveRecentlyViewedView", () => {
  const IDS = Array.from({ length: 8 }, (_, index) => `id-${index}`);

  it.each<[string, { ids: string[]; data: ProductSearchResult[]; loading: boolean; error: string | null }, RecentlyViewedView]>([
    ["empty ids while loading", { ids: [], data: [], loading: true, error: null }, { kind: "hidden" }],
    ["empty ids with old placeholder data", { ids: [], data: [ITEM], loading: true, error: null }, { kind: "hidden" }],
    ["error over placeholder data", { ids: IDS, data: [ITEM], loading: false, error: "Błąd" }, { kind: "hidden" }],
    ["empty result", { ids: IDS, data: [], loading: false, error: null }, { kind: "hidden" }],
    ["ids loading without data, at most 6 tiles", { ids: IDS, data: [], loading: true, error: null }, { kind: "loading", tiles: 6 }],
    ["two ids loading", { ids: IDS.slice(0, 2), data: [], loading: true, error: null }, { kind: "loading", tiles: 2 }],
    ["ids with data", { ids: IDS, data: [ITEM], loading: false, error: null }, { kind: "results", items: [ITEM] }],
  ])("%s", (_label, input, expected) => {
    expect(resolveRecentlyViewedView(input)).toEqual(expected);
  });
});
