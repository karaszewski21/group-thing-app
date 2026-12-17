import { useSyncExternalStore } from "react";
import { expireDocumentCookie, sharedCookieDomain, writeDocumentCookie } from "../../lib/documentCookie";
import { RECENTLY_VIEWED_COOKIE } from "../consent/consentCookie";
import { hasFunctionalConsent, subscribeConsent } from "../consent/consentStore";

/** Items of others the visitor opened, newest first, in the `recently_viewed`
 * cookie: ids joined by `.`, shared by the apex and every subdomain under the
 * same domain rule as `auth_token`. Kept only with functional consent: views
 * are recorded and read only then, and a consent change re-reads at once.
 * Cookies fire no `storage` event, so the store also re-reads on window focus
 * and when the tab becomes visible. */
const MAX_IDS = 20;
const MAX_AGE_SECONDS = 90 * 24 * 60 * 60;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMPTY: string[] = [];

const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cachedIds: string[] = EMPTY;

/** Every `recently_viewed` entry: a host-only copy and the domain cookie can
 * both be sent to a host after subdomains were switched on. */
function readEntries(): string[] {
  const prefix = `${RECENTLY_VIEWED_COOKIE}=`;
  return document.cookie
    .split("; ")
    .filter((part) => part.startsWith(prefix))
    .map((entry) => entry.slice(prefix.length));
}

function parseIds(raw: string): string[] {
  const ids = [...new Set(raw.split(".").filter((part) => UUID_PATTERN.test(part)))];
  return ids.length > 0 ? ids.slice(0, MAX_IDS) : EMPTY;
}

function expireHostOnlyCookie(): void {
  writeDocumentCookie(RECENTLY_VIEWED_COOKIE, "", 0);
}

/** With subdomains on, a host-only copy would shadow the shared cookie:
 * expire it so the shared one is left. Writes, so never during render. */
function settleDuplicates(): void {
  if (sharedCookieDomain() && readEntries().length > 1) expireHostOnlyCookie();
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

function getSnapshot(): string[] {
  const raw = hasFunctionalConsent() ? (readEntries()[0] ?? "") : "";
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedIds = parseIds(raw);
  }
  return cachedIds;
}

function getServerSnapshot(): string[] {
  return EMPTY;
}

function subscribe(listener: () => void): () => void {
  const refresh = () => {
    settleDuplicates();
    listener();
  };
  listeners.add(listener);
  settleDuplicates();
  window.addEventListener("focus", refresh);
  document.addEventListener("visibilitychange", refresh);
  const unsubscribeConsent = subscribeConsent(refresh);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("focus", refresh);
    document.removeEventListener("visibilitychange", refresh);
    unsubscribeConsent();
  };
}

export function recordView(itemId: string): void {
  if (!UUID_PATTERN.test(itemId) || !hasFunctionalConsent()) return;
  settleDuplicates();
  const current = getSnapshot();
  const next = [itemId, ...current.filter((id) => id !== itemId)].slice(0, MAX_IDS);
  const domain = sharedCookieDomain();
  if (domain) expireHostOnlyCookie();
  writeDocumentCookie(RECENTLY_VIEWED_COOKIE, next.join("."), MAX_AGE_SECONDS, domain);
  notify();
}

/** Works without consent too: logout and „Wyczyść” always remove the list. */
export function clearRecentlyViewed(): void {
  expireDocumentCookie(RECENTLY_VIEWED_COOKIE);
  notify();
}

export function useRecentlyViewedIds(): string[] {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
