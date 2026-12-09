export interface PlanRow {
  label: string;
  /** „{usage} z {limit}”, or „wyłączone” for a limit of 0. */
  text: string;
  /** Usage at or over a non-zero limit (usage may exceed a lowered limit). */
  atLimit: boolean;
  /** A limit of 0: the feature is off on this plan, no bar is drawn. */
  disabled: boolean;
  /** Bar fill, 0–100. */
  percent: number;
}

export function planRow(label: string, usage: number, limit: number): PlanRow {
  if (limit === 0) return { label, text: "wyłączone", atLimit: false, disabled: true, percent: 0 };
  return {
    label,
    text: `${usage} z ${limit}`,
    atLimit: usage >= limit,
    disabled: false,
    percent: Math.min(100, Math.round((usage / limit) * 100)),
  };
}
