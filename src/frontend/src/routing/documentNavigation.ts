/** A full page load of `to` (an app path or an absolute URL, such as another
 * host's) in place of the current history entry, leaving the client router
 * and everything it has cached behind. */
export function replaceDocument(to: string): void {
  window.location.replace(to);
}

/** A full page load of `to` as a new history entry: how the facade leaves
 * for another host (an Organization subdomain or the apex). */
export function assignDocument(to: string): void {
  window.location.assign(to);
}
