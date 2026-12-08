"use client";

import { useQueryClient } from "@tanstack/react-query";
import { NotFoundFrame } from "../../components/shared/PageFrame";
import { ORGANIZATION_GROUPS_KEY } from "../../hooks/useOrganizationGroups";
import { PUBLIC_ORGANIZATION_KEY } from "../../hooks/usePublicOrganization";
import { OrganizationGroupsLoadError } from "./OrganizationGroupsContext";
import { OrganizationGroupsFrame } from "./OrganizationGroupsFrame";
import { ORGANIZATION_GROUPS_LOAD_ERROR } from "./organizationGroupsViewState";

const RETRY_BUTTON =
  "min-h-[44px] font-bold text-primary-fg underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

/** The route's `not-found.tsx`: an unknown Organization or party. */
export function OrganizationGroupsNotFound() {
  return <NotFoundFrame message="Ta strona nie istnieje albo nie jest publiczna." />;
}

/** The route's `error.tsx`. "Spróbuj ponownie" clears the failed reads of
 * every owner (by prefix) before re-rendering the page, so they fetch again. */
export function OrganizationGroupsError({ error, reset }: { error: Error; reset: () => void }) {
  const queryClient = useQueryClient();
  const message = error instanceof OrganizationGroupsLoadError ? error.message : ORGANIZATION_GROUPS_LOAD_ERROR;
  const retry = async () => {
    await Promise.all([
      queryClient.resetQueries({ queryKey: [ORGANIZATION_GROUPS_KEY] }),
      queryClient.resetQueries({ queryKey: [PUBLIC_ORGANIZATION_KEY] }),
    ]);
    reset();
  };
  return (
    <OrganizationGroupsFrame>
      <p className="px-6 pt-4 text-[13px] text-ink-soft">
        {message}{" "}
        <button type="button" onClick={() => void retry()} className={RETRY_BUTTON}>
          Spróbuj ponownie
        </button>
      </p>
    </OrganizationGroupsFrame>
  );
}
