"use client";

import type { ReactNode } from "react";
import { useOrganizationGroups } from "../../hooks/useOrganizationGroups";
import { usePublicOrganization } from "../../hooks/usePublicOrganization";
import { notFound } from "../../routing/navigation";
import { OrganizerThemeScope } from "../../theme/OrganizerThemeScope";
import { OrganizationGroupsLoadError, OrganizationGroupsPageContext } from "./OrganizationGroupsContext";
import { OrganizationGroupsFrame, OrganizationGroupsSkeleton } from "./OrganizationGroupsFrame";
import { resolveOrganizationGroupsView } from "./organizationGroupsViewState";

/** `/:slug/groups`: every public group of the Organization, in its theme,
 * giving the blocks passed as `children` (composed in the route's
 * `page.tsx`) the list through `OrganizationGroupsPageContext`. */
export function OrganizationGroupsPage({ slug, children }: { slug: string; children: ReactNode }) {
  const organization = usePublicOrganization(slug);
  const groups = useOrganizationGroups(slug);
  const view = resolveOrganizationGroupsView({ organization, groups });
  switch (view.kind) {
    case "content":
      return (
        <OrganizationGroupsPageContext.Provider value={view.page}>
          <OrganizerThemeScope theme={view.organization} fill>
            <OrganizationGroupsFrame>{children}</OrganizationGroupsFrame>
          </OrganizerThemeScope>
        </OrganizationGroupsPageContext.Provider>
      );
    case "notFound":
      return notFound();
    case "error":
      throw new OrganizationGroupsLoadError(view.message);
    case "loading":
      return <OrganizationGroupsSkeleton />;
  }
}
