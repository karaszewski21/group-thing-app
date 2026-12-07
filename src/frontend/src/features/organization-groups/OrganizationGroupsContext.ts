import { createContext, useContext } from "react";
import type { OrganizationGroupsResponse } from "../../api/organizations";

/** What every block of a loaded group list reads. */
export const OrganizationGroupsPageContext = createContext<OrganizationGroupsResponse | null>(null);

export function useOrganizationGroupsPage(): OrganizationGroupsResponse {
  const value = useContext(OrganizationGroupsPageContext);
  if (value === null) throw new Error("Group list blocks render only inside <OrganizationGroupsPage>");
  return value;
}

/** A failed Organization or group list read, thrown by
 * `OrganizationGroupsPage` to the route's `error.tsx`. */
export class OrganizationGroupsLoadError extends Error {}
