"use client";

import { OwnerPageHeader } from "../../../components/shared/OwnerPageHeader";
import { pluralPl } from "../../../utils/plural";
import { useOrganizationGroupsPage } from "../OrganizationGroupsContext";

/** The Organization's banner strip, the page heading and the group count. */
export function OrganizationGroupsHeader() {
  const { owner, groups } = useOrganizationGroupsPage();
  return (
    <header>
      <title>{`Grupy · ${owner.display_name}`}</title>
      <OwnerPageHeader owner={owner} />
      <div className="flex items-baseline justify-between gap-3 px-4 pt-5">
        <h1 className="font-serif text-[26px] leading-tight font-extrabold text-ink">Grupy</h1>
        <span className="text-[13px] text-ink-soft">
          {groups.length} {pluralPl(groups.length, "grupa", "grupy", "grup")}
        </span>
      </div>
    </header>
  );
}
