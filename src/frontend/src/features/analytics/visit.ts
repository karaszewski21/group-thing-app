/** The visit id: random, generated on first use and kept only in this
 * module, so it lives as long as the open tab's document. Never stored in
 * storage or cookies, never read during render. */
let visitId: string | null | undefined;

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function newVisitId(): string | null {
  const crypto = globalThis.crypto;
  if (typeof crypto?.randomUUID === "function") return crypto.randomUUID();
  // `randomUUID` exists only in secure contexts; dev runs on http://lvh.me.
  if (typeof crypto?.getRandomValues === "function") {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const value = hex(bytes);
    return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
  }
  return null;
}

/** The tab's visit id, or `null` on the server or without a usable `crypto`
 * (then for the whole document); never throws. */
export function getVisitId(): string | null {
  if (typeof window === "undefined") return null;
  if (visitId === undefined) {
    try {
      visitId = newVisitId();
    } catch {
      visitId = null;
    }
  }
  return visitId;
}

/** `{"X-Visit-Id": id}`, or `{}` when no id can be built; never throws. */
export function visitHeaders(): Record<string, string> {
  const id = getVisitId();
  return id ? { "X-Visit-Id": id } : {};
}
