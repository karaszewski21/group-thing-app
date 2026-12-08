import { describe, expect, it } from "vitest";
import type { OrganizationGroupTermsResponse, PublicOrganizationResponse } from "../api/organizations";
import { GROUP_TERMS_LOAD_ERROR, resolveGroupTermsView } from "../features/group-terms/groupTermsViewState";
import { layoutGroup } from "./organizationLayoutFixtures";

const ORGANIZATION: PublicOrganizationResponse = {
  slug: "orlik",
  name: "Orlik",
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
const PAGE: OrganizationGroupTermsResponse = {
  owner: { party_id: "p-1", display_name: "Orlik", slug: "orlik" },
  group: layoutGroup("g-1"),
  description: null,
  terms: [],
};

const PARTY_ID = "3f2b8c1e-5a4d-4e6f-9b7a-0c1d2e3f4a5b";
const PERSON_PAGE: OrganizationGroupTermsResponse = {
  ...PAGE,
  owner: { party_id: PARTY_ID, display_name: "Ania Kowalska", slug: null },
};
const PERSON_WITH_ORGANIZATION_PAGE: OrganizationGroupTermsResponse = {
  ...PAGE,
  owner: { party_id: PARTY_ID, display_name: "Orlik", slug: "orlik" },
};

const idle = { data: null, loading: false, notFound: false, error: null };
const orgRead = (overrides = {}) => ({ ...idle, data: ORGANIZATION, ...overrides });
const groupRead = (overrides = {}) => ({ ...idle, data: PAGE, ...overrides });

describe("resolveGroupTermsView", () => {
  it.each([
    ["both loading", orgRead({ data: null, loading: true }), groupRead({ data: null, loading: true }), { kind: "loading" }],
    ["group still loading", orgRead(), groupRead({ data: null, loading: true }), { kind: "loading" }],
    ["organization 404", orgRead({ data: null, notFound: true }), groupRead({ data: null, loading: true }), { kind: "notFound" }],
    ["group 404", orgRead(), groupRead({ data: null, notFound: true }), { kind: "notFound" }],
    [
      "organization error",
      orgRead({ data: null, error: "boom" }),
      groupRead(),
      { kind: "error", message: GROUP_TERMS_LOAD_ERROR },
    ],
    ["group error", orgRead(), groupRead({ data: null, error: "boom" }), { kind: "error", message: GROUP_TERMS_LOAD_ERROR }],
    [
      "stale data through a failed refresh",
      orgRead(),
      groupRead({ error: "boom" }),
      { kind: "content", organization: ORGANIZATION, page: PAGE },
    ],
    ["both loaded", orgRead(), groupRead(), { kind: "content", organization: ORGANIZATION, page: PAGE }],
  ])("%s", (_name, organization, group, expected) => {
    expect(resolveGroupTermsView({ organization, group, groupId: "g-1", search: "" })).toEqual(expected);
  });

  it.each([
    ["party loading", groupRead({ data: null, loading: true }), { kind: "loading" }],
    ["party 404", groupRead({ data: null, notFound: true }), { kind: "notFound" }],
    ["party content", groupRead({ data: PERSON_PAGE }), { kind: "content", organization: null, page: PERSON_PAGE }],
    [
      "party URL of an Organization owner redirects, keeping the query",
      groupRead({ data: PERSON_WITH_ORGANIZATION_PAGE }),
      { kind: "redirect", to: "/orlik/group/g-1/terms?x=1" },
    ],
  ])("on a party URL: %s", (_name, group, expected) => {
    expect(resolveGroupTermsView({ organization: null, group, groupId: "g-1", search: "?x=1" })).toEqual(expected);
  });

  it("never redirects from an Organization URL, even when the owner has a slug", () => {
    expect(resolveGroupTermsView({ organization: orgRead(), group: groupRead(), groupId: "g-1", search: "?x=1" })).toEqual({
      kind: "content",
      organization: ORGANIZATION,
      page: PAGE,
    });
  });
});
