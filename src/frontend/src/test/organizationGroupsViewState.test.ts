import { describe, expect, it } from "vitest";
import type { OrganizationGroupsResponse, PublicOrganizationResponse } from "../api/organizations";
import {
  ORGANIZATION_GROUPS_LOAD_ERROR,
  resolveOrganizationGroupsView,
  type OrganizationGroupsView,
} from "../features/organization-groups/organizationGroupsViewState";

const PARTY_ID = "3f2b8c1e-5a4d-4e6f-9b7a-0c1d2e3f4a5b";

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
const ORGANIZATION_PAGE: OrganizationGroupsResponse = {
  owner: { party_id: "p-1", display_name: "Orlik", slug: "orlik" },
  groups: [],
};
const PERSON_PAGE: OrganizationGroupsResponse = {
  owner: { party_id: PARTY_ID, display_name: "Ania Kowalska", slug: null },
  groups: [],
};
const PERSON_WITH_ORGANIZATION_PAGE: OrganizationGroupsResponse = {
  owner: { party_id: PARTY_ID, display_name: "Orlik", slug: "orlik" },
  groups: [],
};

interface Read<T> {
  data: T | null;
  loading: boolean;
  notFound: boolean;
  error: string | null;
}

const idle = { data: null, loading: false, notFound: false, error: null };
const orgRead = (overrides: Partial<Read<PublicOrganizationResponse>> = {}): Read<PublicOrganizationResponse> => ({
  ...idle,
  data: ORGANIZATION,
  ...overrides,
});
const groupsRead = (
  page: OrganizationGroupsResponse | null,
  overrides: Partial<Read<OrganizationGroupsResponse>> = {},
): Read<OrganizationGroupsResponse> => ({ ...idle, data: page, ...overrides });

describe("resolveOrganizationGroupsView", () => {
  it.each<[string, Read<PublicOrganizationResponse> | null, Read<OrganizationGroupsResponse>, OrganizationGroupsView]>([
    ["party URL loading", null, groupsRead(null, { loading: true }), { kind: "loading" }],
    ["organization still loading", orgRead({ data: null, loading: true }), groupsRead(ORGANIZATION_PAGE), { kind: "loading" }],
    ["party 404", null, groupsRead(null, { notFound: true }), { kind: "notFound" }],
    ["organization 404", orgRead({ data: null, notFound: true }), groupsRead(null, { loading: true }), { kind: "notFound" }],
    [
      "party error",
      null,
      groupsRead(null, { error: "boom" }),
      { kind: "error", message: ORGANIZATION_GROUPS_LOAD_ERROR },
    ],
    [
      "organization error",
      orgRead({ data: null, error: "boom" }),
      groupsRead(ORGANIZATION_PAGE),
      { kind: "error", message: ORGANIZATION_GROUPS_LOAD_ERROR },
    ],
    ["party content", null, groupsRead(PERSON_PAGE), { kind: "content", organization: null, page: PERSON_PAGE }],
    [
      "party URL of an Organization owner redirects, keeping the query",
      null,
      groupsRead(PERSON_WITH_ORGANIZATION_PAGE),
      { kind: "redirect", to: "/orlik/groups?x=1" },
    ],
    [
      "Organization content never redirects",
      orgRead(),
      groupsRead(ORGANIZATION_PAGE),
      { kind: "content", organization: ORGANIZATION, page: ORGANIZATION_PAGE },
    ],
    [
      "stale data through a failed refresh",
      orgRead(),
      groupsRead(ORGANIZATION_PAGE, { error: "boom" }),
      { kind: "content", organization: ORGANIZATION, page: ORGANIZATION_PAGE },
    ],
  ])("%s", (_name, organization, groups, expected) => {
    expect(resolveOrganizationGroupsView({ organization, groups, search: "?x=1" })).toEqual(expected);
  });
});
