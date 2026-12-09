import type { PlanCode } from "../../api/plans";

/** The backend's 409 copy for a refused group create: „Masz już 3 z 3 grup —
 * to limit planu Użytkownik.”, singular genitive only for a limit of exactly 1
 * (the backend's `m == 1` rule), or the plan-off sentence for a limit of 0. */
export function groupLimitMessage(count: number, max: number, planName: string): string {
  if (max === 0) return `Zakładanie grup jest wyłączone w planie ${planName}.`;
  return `Masz już ${count} z ${max} ${max === 1 ? "grupy" : "grup"} — to limit planu ${planName}.`;
}

/** What follows the message on „Moje grupy”: the founding link for a person
 * („Usuń grupę albo załóż organizację.”), a delete hint for an Organization,
 * nothing when the plan turns groups off. */
export type GroupLimitTail = "upgrade" | "Usuń grupę, aby dodać nową." | null;

export function groupLimitHint(
  count: number,
  max: number,
  plan: PlanCode,
  planName: string,
): { message: string; tail: GroupLimitTail } {
  const tail: GroupLimitTail = max === 0 ? null : plan === "USER" ? "upgrade" : "Usuń grupę, aby dodać nową.";
  return { message: groupLimitMessage(count, max, planName), tail };
}
