/** The admin panel's start page: ADMIN opens on the analytics overview,
 * PLUGIN_MANAGEMENT-only staff (who cannot read it) on the item list. */
export function adminHomePath(permissions: string[]): string {
  return permissions.includes("ADMIN") ? "/admin/analytics" : "/admin/products";
}

/** Where a freshly logged-in user lands without a `?returnTo=`: back-office
 * roles (ADMIN / PLUGIN_MANAGEMENT) to `adminHomePath`, everyone else to the
 * panel's Start. */
export function homePath(permissions: string[]): string {
  const isBackOffice = permissions.includes("ADMIN") || permissions.includes("PLUGIN_MANAGEMENT");
  return isBackOffice ? adminHomePath(permissions) : "/";
}
