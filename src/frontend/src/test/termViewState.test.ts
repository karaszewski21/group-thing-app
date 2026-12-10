import { describe, expect, it } from "vitest";
import { resolveTermView, type TermRoute } from "../features/terms/termViewState";
import type { GroupAccessDetails, PublicCircleResponse } from "../api/groups";
import type { TermAccessState } from "../hooks/useTermAccess";

const group: PublicCircleResponse = {
  id: "7",
  name: "Muzyczne Skrzaty",
  organizer_display_name: "Ania Kowalska",
  organizer_slug: "ania",
  organizer_party_id: "5f0c2a7e-3b1d-4e6a-9c8f-0000000000e1",
  visibility: "PRIVATE",
  organization: null,
  term: null,
  guardians: [],
};

function ready(
  access: Partial<GroupAccessDetails>,
  {
    forToken = "t",
    refreshError = null,
    visibility = "PRIVATE",
  }: { forToken?: string | null; refreshError?: string | null; visibility?: "PUBLIC" | "PRIVATE" } = {},
): TermAccessState {
  return {
    status: "ready",
    forToken,
    refreshError,
    data: {
      group: { ...group, visibility },
      access: {
        is_member: false,
        is_organizer: false,
        can_view_content: false,
        is_attending: false,
        is_active_attendee: false,
        payment_status: null,
        viewer_party_id: null,
        ...access,
      },
    },
  };
}

const ROUTE: TermRoute = { slug: "ania", groupId: "7", termId: "t-1", search: "" };

describe("resolveTermView", () => {
  it.each([
    ["first load", { status: "loading" } as TermAccessState, false, { kind: "loading" }],
    ["404", { status: "error", notFound: true } as TermAccessState, false, { kind: "notFound" }],
    ["first load failed otherwise", { status: "error", notFound: false } as TermAccessState, false, { kind: "error" }],
    [
      "PUBLIC group, anonymous: no viewer party",
      ready({ can_view_content: true }, { forToken: null, visibility: "PUBLIC" }),
      false,
      { kind: "content", isAttending: false, paymentStatus: null, viewerPartyId: null },
    ],
    [
      "PRIVATE member",
      ready({ is_member: true, can_view_content: true, is_attending: true, is_active_attendee: true, viewer_party_id: "p-member" }),
      false,
      { kind: "content", isAttending: true, isMember: true, isOrganizer: false, isActiveAttendee: true, viewerPartyId: "p-member" },
    ],
    [
      "PRIVATE organizer",
      ready({ is_organizer: true, can_view_content: true, viewer_party_id: "p-organizer" }),
      false,
      { kind: "content", isOrganizer: true, isMember: false, isActiveAttendee: false, viewerPartyId: "p-organizer" },
    ],
    [
      "withdrawn viewer: neither attending nor an active attendee, so the sign-up footer shows again",
      ready({ can_view_content: true, is_attending: false, is_active_attendee: false }, { visibility: "PUBLIC" }),
      false,
      { kind: "content", isAttending: false, isActiveAttendee: false, isMember: false, isOrganizer: false },
    ],
    [
      "active attendee: the payment status comes from the access read",
      ready({ can_view_content: true, is_attending: true, is_active_attendee: true, payment_status: "PAID" }),
      false,
      { kind: "content", isAttending: true, paymentStatus: "PAID" },
    ],
    ["content stays shown while stale", ready({ can_view_content: true }), true, { kind: "content" }],
    ["anonymous", ready({}, { forToken: null }), false, { kind: "loginRequired", refreshError: null }],
    ["logged-in non-member", ready({}), false, { kind: "enterCode", refreshError: null }],
    ["refresh failed after a token change", ready({}, { refreshError: "boom" }), true, { kind: "refreshFailed" }],
    ["gate from another token, new answer pending", ready({}), true, { kind: "loading" }],
    ["same token, refetch failed", ready({}, { refreshError: "boom" }), false, { kind: "enterCode", refreshError: "boom" }],
  ])("%s", (_label, state, isStale, expected) => {
    expect(resolveTermView(state, isStale, ROUTE)).toMatchObject(expected);
  });

  it.each([
    [
      "organizer slug differs from the URL: redirect, keeping the query",
      ready({ can_view_content: true }, { visibility: "PUBLIC" }),
      { ...ROUTE, slug: "zajecia", search: "?x=1" },
      { kind: "redirect", to: "/ania/group/7/term/t-1?x=1" },
    ],
    [
      "a private gate on the wrong slug redirects too",
      ready({}, { forToken: null }),
      { ...ROUTE, slug: "zajecia" },
      { kind: "redirect", to: "/ania/group/7/term/t-1" },
    ],
    [
      "the organizer's slug in the URL: no redirect",
      ready({ can_view_content: true }, { visibility: "PUBLIC" }),
      ROUTE,
      { kind: "content" },
    ],
  ])("%s", (_label, state, route, expected) => {
    expect(resolveTermView(state, false, route)).toMatchObject(expected);
  });

  it("no organizer slug: no redirect", () => {
    const state = ready({ can_view_content: true }, { visibility: "PUBLIC" });
    if (state.status === "ready") state.data.group.organizer_slug = null;
    expect(resolveTermView(state, false, { ...ROUTE, slug: "zajecia" })).toMatchObject({ kind: "content" });
  });
});
