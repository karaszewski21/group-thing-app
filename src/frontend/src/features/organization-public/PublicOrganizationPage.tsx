"use client";

import { notFound } from "../../routing/navigation";
import { useMyOrganization } from "../../hooks/useMyOrganization";
import { usePublicOrganization } from "../../hooks/usePublicOrganization";
import { resolveLayout } from "./layouts/registry";
import { OrganizationOwnerPage } from "./OrganizationOwnerPage";
import { OrganizationPageView } from "./OrganizationPageView";
import { OrganizationPageLoadError, resolveOrganizationPageView } from "./organizationPageViewState";
import { OrganizerPageSkeleton } from "./OrganizerPageSkeleton";

/**
 * Public organizer page at `/<slug>`, under the catch-all `[slug]`
 * route, which is why `slugs.RESERVED_SLUGS` on the backend must never hand
 * out a slug matching a fixed path: this route would otherwise shadow it.
 * Shows exactly one screen per `resolveOrganizationPageView` state; the
 * blocks come from the Organization's layout, not from the route. The owner
 * gets the same page with their own controls on it (`OrganizationOwnerPage`).
 */
export function PublicOrganizationPage({ slug }: { slug: string }) {
  const organization = usePublicOrganization(slug);
  const myOrganization = useMyOrganization();
  const owner = myOrganization.data?.slug === slug ? myOrganization.data : null;
  const view = resolveOrganizationPageView(organization);

  switch (view.kind) {
    case "loading":
      return <OrganizerPageSkeleton />;
    case "notFound":
      return notFound();
    case "error":
      throw new OrganizationPageLoadError(view.message);
    case "content":
      return owner ? (
        <OrganizationOwnerPage organization={view.organization} owner={owner} />
      ) : (
        <OrganizationPageView
          organization={view.organization}
          layout={resolveLayout(view.organization.page_layout)}
          theme={view.organization}
          mode="visitor"
        />
      );
  }
}
