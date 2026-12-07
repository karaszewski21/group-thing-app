"use client";

import { OwnerPageHeader } from "../../../components/shared/OwnerPageHeader";
import { useGroupTermsPage } from "../GroupTermsContext";

/** The Organization's banner strip and the tab title. */
export function GroupTermsHeader() {
  const { owner, group } = useGroupTermsPage();
  return (
    <header>
      <title>{`${group.name} · ${owner.display_name}`}</title>
      <OwnerPageHeader owner={owner} />
    </header>
  );
}
