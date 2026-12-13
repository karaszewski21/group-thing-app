import { api } from "./client";

export type NotificationKind =
  | "PLEDGE_CREATED"
  | "PLEDGE_WITHDRAWN"
  | "NEEDED_ITEM_REMOVED"
  | "TERM_ITEM_LISTING_TAKEN"
  | "SWAP_PROPOSED"
  | "SWAP_ACCEPTED"
  | "SWAP_REJECTED"
  | "SWAP_WITHDRAWN"
  | "TERM_CONFIRMATION_NEEDED"
  | "TERM_ALREADY_RESOLVED"
  | "ITEM_RESERVED_FOR_PICKUP"
  | "RESERVATION_CANCELLED"
  | "WANT_MATCH_FOUND"
  | "WANT_EXPIRING"
  | "CHAT_REPORTED";

export interface NotificationResponse {
  id: string;
  kind: NotificationKind;
  message: string;
  /** In-app route to open when the entry is clicked (or `null`). */
  link_path: string | null;
  /** `null` = unread. */
  read_at: string | null;
  created_at: string;
  /** Loose pointer at `SwapProposal.id`, populated only for
   * `SWAP_PROPOSED` — lets the global pending-actions modal call
   * `acceptSwapProposal`/`rejectSwapProposal` directly. `null`/absent for
   * every other kind. */
  proposal_id?: string | null;
  /** Loose pointer at `Reservation.id`, populated for
   * `TERM_CONFIRMATION_NEEDED` raised from a GIFT reservation and for every
   * event prompt (swap legs included) — lets the pending-actions modal
   * `confirmTransaction` on it directly. `null` for every other kind (and
   * for term SWAP prompts). */
  reservation_id: string | null;
}

export function getMyNotifications(): Promise<NotificationResponse[]> {
  return api.get("/notifications/mine");
}

export function getUnreadCount(): Promise<{ count: number }> {
  return api.get("/notifications/unread-count");
}

export function markNotificationRead(id: string): Promise<void> {
  return api.post(`/notifications/${id}/read`, undefined);
}

export function markAllNotificationsRead(): Promise<void> {
  return api.post("/notifications/read-all", undefined);
}
