"use client";

import type { ReactNode } from "react";
import { useOrganizationGroupTerms } from "../../hooks/useOrganizationGroupTerms";
import type { OwnerRef } from "../../hooks/useOwnerItems";
import { usePublicOrganization } from "../../hooks/usePublicOrganization";
import { Navigate, notFound, useAppSearch } from "../../routing/navigation";
import { isPartyId } from "../../routing/paths";
import { OrganizerThemeScope } from "../../theme/OrganizerThemeScope";
import { GroupTermsLoadError, GroupTermsPageContext } from "./GroupTermsContext";
import { GroupTermsFrame, GroupTermsSkeleton } from "./GroupTermsFrame";
import { resolveGroupTermsView } from "./groupTermsViewState";

type OrganizationRead = ReturnType<typeof usePublicOrganization>;

/** `/:slug/group/:groupId/terms`: one public group of an Organization (in its
 * theme) or, by party id, of a person, giving the blocks passed as `children`
 * (composed in the route's `page.tsx`) the group and its upcoming terms
 * through `GroupTermsPageContext`. */
export function GroupTermsPage({ slug, groupId, children }: { slug: string; groupId: string; children: ReactNode }) {
  return isPartyId(slug) ? (
    <GroupTermsContent ownerRef={{ kind: "party", partyId: slug }} organization={null} groupId={groupId}>
      {children}
    </GroupTermsContent>
  ) : (
    <OrganizationGroupTerms slug={slug} groupId={groupId}>
      {children}
    </OrganizationGroupTerms>
  );
}

function OrganizationGroupTerms({ slug, groupId, children }: { slug: string; groupId: string; children: ReactNode }) {
  const organization = usePublicOrganization(slug);
  return (
    <GroupTermsContent ownerRef={{ kind: "organization", slug }} organization={organization} groupId={groupId}>
      {children}
    </GroupTermsContent>
  );
}

function GroupTermsContent({
  ownerRef,
  organization,
  groupId,
  children,
}: {
  ownerRef: OwnerRef;
  organization: OrganizationRead | null;
  groupId: string;
  children: ReactNode;
}) {
  const group = useOrganizationGroupTerms(ownerRef, groupId);
  const search = useAppSearch();
  const view = resolveGroupTermsView({ organization, group, groupId, search });
  switch (view.kind) {
    case "content": {
      const frame = <GroupTermsFrame>{children}</GroupTermsFrame>;
      return (
        <GroupTermsPageContext.Provider value={view.page}>
          {view.organization ? (
            <OrganizerThemeScope theme={view.organization} fill>
              {frame}
            </OrganizerThemeScope>
          ) : (
            frame
          )}
        </GroupTermsPageContext.Provider>
      );
    }
    case "redirect":
      return (
        <>
          <GroupTermsSkeleton />
          <Navigate to={view.to} replace />
        </>
      );
    case "notFound":
      return notFound();
    case "error":
      throw new GroupTermsLoadError(view.message);
    case "loading":
      return <GroupTermsSkeleton />;
  }
}
