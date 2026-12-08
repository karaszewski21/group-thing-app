"use client";

import type { ReactNode } from "react";
import { useOrganizationGroups } from "../../hooks/useOrganizationGroups";
import type { OwnerRef } from "../../hooks/useOwnerItems";
import { usePublicOrganization } from "../../hooks/usePublicOrganization";
import { Navigate, notFound, useAppSearch } from "../../routing/navigation";
import { isPartyId } from "../../routing/paths";
import { OrganizerThemeScope } from "../../theme/OrganizerThemeScope";
import { OrganizationGroupsLoadError, OrganizationGroupsPageContext } from "./OrganizationGroupsContext";
import { OrganizationGroupsFrame, OrganizationGroupsSkeleton } from "./OrganizationGroupsFrame";
import { resolveOrganizationGroupsView } from "./organizationGroupsViewState";

type OrganizationRead = ReturnType<typeof usePublicOrganization>;

/** `/:slug/groups` (an Organization, in its theme) or `/:partyId/groups` (a
 * person): every public group of the owner, giving the blocks passed as
 * `children` (composed in the route's `page.tsx`) the list through
 * `OrganizationGroupsPageContext`. */
export function OrganizationGroupsPage({ slug, children }: { slug: string; children: ReactNode }) {
  return isPartyId(slug) ? (
    <OrganizationGroupsContent ownerRef={{ kind: "party", partyId: slug }} organization={null}>
      {children}
    </OrganizationGroupsContent>
  ) : (
    <OrganizationGroups slug={slug}>{children}</OrganizationGroups>
  );
}

function OrganizationGroups({ slug, children }: { slug: string; children: ReactNode }) {
  const organization = usePublicOrganization(slug);
  return (
    <OrganizationGroupsContent ownerRef={{ kind: "organization", slug }} organization={organization}>
      {children}
    </OrganizationGroupsContent>
  );
}

function OrganizationGroupsContent({
  ownerRef,
  organization,
  children,
}: {
  ownerRef: OwnerRef;
  organization: OrganizationRead | null;
  children: ReactNode;
}) {
  const groups = useOrganizationGroups(ownerRef);
  const search = useAppSearch();
  const view = resolveOrganizationGroupsView({ organization, groups, search });
  switch (view.kind) {
    case "content": {
      const frame = <OrganizationGroupsFrame>{children}</OrganizationGroupsFrame>;
      return (
        <OrganizationGroupsPageContext.Provider value={view.page}>
          {view.organization ? (
            <OrganizerThemeScope theme={view.organization} fill>
              {frame}
            </OrganizerThemeScope>
          ) : (
            frame
          )}
        </OrganizationGroupsPageContext.Provider>
      );
    }
    case "redirect":
      return (
        <>
          <OrganizationGroupsSkeleton />
          <Navigate to={view.to} replace />
        </>
      );
    case "notFound":
      return notFound();
    case "error":
      throw new OrganizationGroupsLoadError(view.message);
    case "loading":
      return <OrganizationGroupsSkeleton />;
  }
}
