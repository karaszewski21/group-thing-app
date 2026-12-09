"use client";

import type { ReactNode } from "react";
import type { OrganizerTheme } from "../../api/groups";
import type { PublicOrganizationResponse } from "../../api/organizations";
import { PageFrame } from "../../components/shared/PageFrame";
import { useOrganizationLayout } from "../../hooks/useOrganizationLayout";
import { OrganizerThemeScope } from "../../theme/OrganizerThemeScope";
import { LayoutRenderer } from "./LayoutRenderer";
import type { OrganizerPageData, PageLayoutDefinition, RenderMode } from "./layouts/types";
import { directoryStatusOf } from "./organizationPageViewState";

interface OrganizationPageViewProps {
  organization: PublicOrganizationResponse;
  layout: PageLayoutDefinition;
  theme: OrganizerTheme;
  mode: RenderMode;
  /** Inside the page's colors, before its blocks: the stats panel. */
  beforePage?: ReactNode;
  /** Inside the page's colors, after it: the owner's sheets and messages. */
  children?: ReactNode;
}

/** The page in a given layout and colors, with that layout's data. */
export function OrganizationPageView({
  organization,
  layout,
  theme,
  mode,
  beforePage,
  children,
}: OrganizationPageViewProps) {
  const directory = useOrganizationLayout(organization.slug, layout.key);
  const directoryStatus = directoryStatusOf(directory);
  const pageData: OrganizerPageData = {
    organization,
    directory: directoryStatus === "ready" ? directory.data : null,
    directoryStatus,
  };

  return (
    <OrganizerThemeScope theme={theme} fill>
      <PageFrame>
        {beforePage}
        <LayoutRenderer layout={layout} data={pageData} mode={mode} />
      </PageFrame>
      {children}
    </OrganizerThemeScope>
  );
}
