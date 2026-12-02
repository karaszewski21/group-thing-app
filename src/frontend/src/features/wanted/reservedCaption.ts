import type { WantMatchResponse } from "../../api/wants";

type ReservableCard = Pick<WantMatchResponse, "reserved_by_me" | "meta">;

/** The reservation caption of a want's item card: the viewer's own
 * reservation first, then anyone's; a proposal has its own pill. */
export function reservedCaption(item: ReservableCard): string | undefined {
  if (item.reserved_by_me) return "Zarezerwowane przez Ciebie";
  return item.meta.reserved ? "Zarezerwowane" : undefined;
}
