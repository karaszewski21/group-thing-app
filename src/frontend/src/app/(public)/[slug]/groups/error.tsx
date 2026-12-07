"use client";

import { OrganizationGroupsError } from "../../../../features/organization-groups/OrganizationGroupsRouteStates";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <OrganizationGroupsError error={error} reset={reset} />;
}
