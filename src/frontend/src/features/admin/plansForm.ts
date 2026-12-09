// Deliberate departure from `global/validation.md`'s `null`/number/`undefined`
// parser: like `pointsConfigForm.ts` (and the `settingsForm.ts` it replaces),
// an admin limit parses to a value or a Polish error for the inline per-field
// message. The ranges mirror `app/plans/service.py`.
export const PLAN_LIMIT_MAX = { groups: 100, featured: 20, scenes: 100 } as const;

export type ParsedPlanLimit = { value: number; error: null } | { value: null; error: string };

/** A whole number 0–`max` typed in the form, or the inline Polish error. */
export function parsePlanLimit(raw: string, max: number): ParsedPlanLimit {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return { value: null, error: "Wpisz liczbę całkowitą." };
  }
  const value = Number(trimmed);
  if (value > max) {
    return { value: null, error: `Najwyżej ${max}.` };
  }
  return { value, error: null };
}
