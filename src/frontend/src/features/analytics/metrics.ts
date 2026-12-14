import type { ActivationSteps, KpiCode } from "../../api/analytics";

/** The KPI tiles in display order with their label and an optional note. */
export const KPI_TILES: { code: KpiCode; label: string; note?: string }[] = [
  { code: "visits", label: "Wizyty" },
  { code: "signups", label: "Rejestracje" },
  { code: "active_users_7d", label: "Aktywni (7 dni)" },
  { code: "items_listed", label: "Wystawione rzeczy", note: "(historia przybliżona)" },
  { code: "reservations_created", label: "Rezerwacje" },
  { code: "handovers", label: "Przekazania" },
  { code: "handover_hours_p50", label: "Mediana czasu przekazania", note: "(mniej = lepiej)" },
  { code: "reservations_cancelled", label: "Anulowane rezerwacje", note: "(mniej = lepiej)" },
];

/** „Aktywni” counted from actions until page views are collected. */
export const ACTIVE_BY_ACTIONS_LABEL = "Aktywni (7 dni, wg działań)";

export const ACTIVATION_STEPS: { key: keyof ActivationSteps; label: string; column: string }[] = [
  { key: "signup", label: "Rejestracja", column: "Rejestracje" },
  { key: "first_item", label: "Pierwsza dodana rzecz", column: "Rzecz" },
  { key: "first_listing", label: "Pierwsza wystawiona", column: "Wystawiona" },
  { key: "first_reservation", label: "Pierwsza rezerwacja", column: "Rezerwacja" },
  { key: "first_handover", label: "Pierwsze przekazanie", column: "Przekazanie" },
];

const ROUTE_LABELS: Record<string, string> = {
  "/": "Strona główna",
  "/search": "Wyszukiwarka",
  "/[slug]/product/[id]": "Strona rzeczy",
  "/[slug]/group/[id]/term/[id]": "Spotkanie",
  "/[slug]/group/[id]": "Grupa",
  "/[slug]/event/[id]": "Wydarzenie",
  "/[slug]": "Strona organizacji",
  "/login": "Logowanie",
};

/** A landing route template's name; an unnamed route shows its template. */
export function routeLabel(route: string): string {
  return ROUTE_LABELS[route] ?? route;
}

/** A traffic source as shown: `bezposrednio` (no referrer) gets its Polish letters. */
export function sourceLabel(source: string): string {
  return source === "bezposrednio" ? "bezpośrednio" : source;
}

const INTEGER = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 0 });
const ONE_DECIMAL = new Intl.NumberFormat("pl-PL", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const UP_TO_ONE_DECIMAL = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 1 });

export function formatCount(value: number): string {
  return INTEGER.format(value);
}

/** A tile's value: hours as „31 h” (one decimal at most), „—” without data. */
export function formatKpiValue(code: KpiCode, value: number | null): string {
  if (value === null) return "—";
  return code === "handover_hours_p50" ? `${UP_TO_ONE_DECIMAL.format(value)} h` : INTEGER.format(value);
}

/** `part` as a whole percentage of `whole` („48%”); 0% when `whole` is 0. */
export function sharePercent(part: number, whole: number): string {
  return `${whole > 0 ? Math.round((part / whole) * 100) : 0}%`;
}

/** `part` of `whole` with one decimal („15,4%”), „—” when `whole` is 0. */
export function preciseShare(part: number, whole: number): string {
  return whole > 0 ? `${ONE_DECIMAL.format((part / whole) * 100)}%` : "—";
}

export type DeltaTone = "better" | "worse" | "neutral";

/** Whether a change is good news: a rise is better unless less is better. */
export function deltaTone(deltaPct: number | null, better: "up" | "down"): DeltaTone {
  if (deltaPct === null || deltaPct === 0) return "neutral";
  return deltaPct > 0 === (better === "up") ? "better" : "worse";
}

/** „▲ 15,9%” / „▼ 3,4%” (or whole percents), „—” without a comparison. */
export function deltaArrow(deltaPct: number | null, decimals: 0 | 1 = 1): string {
  if (deltaPct === null) return "—";
  const amount = `${(decimals === 1 ? ONE_DECIMAL : INTEGER).format(Math.abs(deltaPct))}%`;
  if (deltaPct > 0) return `▲ ${amount}`;
  if (deltaPct < 0) return `▼ ${amount}`;
  return amount;
}

/** The arrow's words for screen readers: „wzrost o 15,9%”. */
export function deltaSpeech(deltaPct: number | null, decimals: 0 | 1 = 1): string {
  if (deltaPct === null) return "brak porównania";
  const amount = `${(decimals === 1 ? ONE_DECIMAL : INTEGER).format(Math.abs(deltaPct))}%`;
  if (deltaPct > 0) return `wzrost o ${amount}`;
  if (deltaPct < 0) return `spadek o ${amount}`;
  return `bez zmian (${amount})`;
}

/** The change from `previous` to `current` in percent; null when `previous` is 0. */
export function changePercent(current: number, previous: number): number | null {
  return previous === 0 ? null : ((current - previous) / previous) * 100;
}

/** The relative drop into each step after the first (`null` for the first),
 * as a whole percentage of the step before. */
export function stepDrops(values: number[]): (number | null)[] {
  return values.map((value, i) => {
    if (i === 0) return null;
    const before = values[i - 1];
    return before > 0 ? Math.round(((before - value) / before) * 100) : null;
  });
}

/** A step change as a signed whole percentage: „−52%” for a drop, „+12%” when
 * the step is larger than the one before, „0%” when equal. */
export function stepChangeText(drop: number): string {
  if (drop > 0) return `−${drop}%`;
  if (drop < 0) return `+${-drop}%`;
  return "0%";
}

/** The arrow for a step change: „↓” for a drop, „↑” for growth, „→” when equal. */
export function stepChangeArrow(drop: number): string {
  if (drop > 0) return "↓";
  if (drop < 0) return "↑";
  return "→";
}

/** The index of the step with the largest drop into it (the first on a tie),
 * or null when no step loses anyone. */
export function weakestStep(drops: (number | null)[]): number | null {
  let weakest: number | null = null;
  drops.forEach((drop, i) => {
    if (drop !== null && drop > 0 && (weakest === null || drop > (drops[weakest] ?? 0))) weakest = i;
  });
  return weakest;
}
