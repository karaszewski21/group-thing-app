import type { ReactNode } from "react";

/** One clickable action rendered on a needed-item row. */
export interface TermActionVM {
  key: string;
  label: string;
  ariaLabel?: string;
  onClick: () => void;
  disabled?: boolean;
}

/** A "Potrzebne rzeczy" row; `inlineActions` render directly in the row. */
export interface NeededItemRowVM {
  key: string | number;
  title: ReactNode;
  subtitle?: ReactNode | null;
  inlineActions: TermActionVM[];
}

/** DOM id of an attendee's list entry — the scroll/focus target when their
 * avatar is clicked in the group visualization. */
export function attendeeElementId(partyId: string): string {
  return `attendee-${partyId}`;
}

/** DOM id of the attendee list — the scroll/focus target of the scene's "+N". */
export const ATTENDEE_LIST_ELEMENT_ID = "term-attendees";
