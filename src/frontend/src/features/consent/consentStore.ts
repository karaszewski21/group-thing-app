import { expireDocumentCookie, sharedCookieDomain, writeDocumentCookie } from "../../lib/documentCookie";
import {
  CONSENT_COOKIE,
  CONSENT_MAX_AGE_SECONDS,
  RECENTLY_VIEWED_COOKIE,
  formatConsent,
  parseConsent,
  type ConsentChoice,
  type ConsentState,
} from "./consentCookie";

/** The visitor's cookie choice, read from `document.cookie`. A save notifies
 * this page at once, other tabs of the origin through a BroadcastChannel, and
 * any tab (other subdomains too) re-reads when it becomes visible. */
const listeners = new Set<() => void>();
let channel: BroadcastChannel | null = null;

function notify(): void {
  listeners.forEach((listener) => listener());
}

function onVisibilityChange(): void {
  if (document.visibilityState === "visible") notify();
}

export function readConsent(): ConsentState {
  if (typeof document === "undefined") return "undecided";
  const prefix = `${CONSENT_COOKIE}=`;
  const entry = document.cookie.split("; ").find((part) => part.startsWith(prefix));
  if (!entry) return "undecided";
  let value: string;
  try {
    value = decodeURIComponent(entry.slice(prefix.length));
  } catch {
    return "undecided";
  }
  return parseConsent(value, new Date());
}

export function hasFunctionalConsent(): boolean {
  const state = readConsent();
  return state === "01" || state === "11";
}

export function subscribeConsent(listener: () => void): () => void {
  if (listeners.size === 0) {
    document.addEventListener("visibilitychange", onVisibilityChange);
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(CONSENT_COOKIE);
      channel.onmessage = notify;
    }
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    document.removeEventListener("visibilitychange", onVisibilityChange);
    channel?.close();
    channel = null;
  };
}

function broadcast(): void {
  if (channel) {
    channel.postMessage("changed");
  } else if (typeof BroadcastChannel !== "undefined") {
    const once = new BroadcastChannel(CONSENT_COOKIE);
    once.postMessage("changed");
    once.close();
  }
}

export function saveConsent(choice: ConsentChoice): void {
  // Any older copy (host-only, or a domain copy from when subdomains were on)
  // would shadow the new choice on this host.
  expireDocumentCookie(CONSENT_COOKIE);
  writeDocumentCookie(CONSENT_COOKIE, formatConsent(choice, new Date()), CONSENT_MAX_AGE_SECONDS, sharedCookieDomain());
  if (!choice.functional) expireDocumentCookie(RECENTLY_VIEWED_COOKIE);
  notify();
  broadcast();
}
