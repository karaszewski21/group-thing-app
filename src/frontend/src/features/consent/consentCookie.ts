/** The `gooo_consent` cookie: `<version>.<maps 0|1>.<functional 0|1>.<YYYY-MM-DD UTC>`.
 * Pure, so the server render can parse it too. */
export const CONSENT_COOKIE = "gooo_consent";
export const CONSENT_VERSION = 1;
export const CONSENT_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;
/** The one cookie of the Funkcjonalne category. */
export const RECENTLY_VIEWED_COOKIE = "recently_viewed";

/** `"undecided"` or `<maps><functional>`, a primitive so snapshots compare by value. */
export type ConsentState = "undecided" | "00" | "10" | "01" | "11";

export interface ConsentChoice {
  maps: boolean;
  functional: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const FLAG = /^[01]$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function isCalendarDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && utcDay(parsed) === value;
}

/** Valid only with exactly four parts, the current version and a calendar
 * date no later than tomorrow (UTC), which absorbs clock skew between the
 * writer and the reader. There is no age check: Max-Age handles expiry. */
export function parseConsent(value: string | null | undefined, now: Date): ConsentState {
  const parts = (value ?? "").split(".");
  if (parts.length !== 4) return "undecided";
  const [version, maps, functional, date] = parts;
  if (version !== String(CONSENT_VERSION) || !FLAG.test(maps) || !FLAG.test(functional)) return "undecided";
  if (!isCalendarDate(date) || date > utcDay(new Date(now.getTime() + DAY_MS))) return "undecided";
  return `${maps}${functional}` as ConsentState;
}

export function formatConsent({ maps, functional }: ConsentChoice, now: Date): string {
  return `${CONSENT_VERSION}.${maps ? 1 : 0}.${functional ? 1 : 0}.${utcDay(now)}`;
}
