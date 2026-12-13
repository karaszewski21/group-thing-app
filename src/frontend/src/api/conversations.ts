import { api } from "./client";
import { hasStatus, serverMessageOr } from "./problem";

export type ConversationKind = "ITEM" | "GROUP" | "TERM" | "EVENT" | "TERM_ORG";

/** Why a conversation is read-only, in the server's precedence order. */
export type ReadOnlyReason =
  | "CHAT_BANNED"
  | "GROUP_DELETED"
  | "GROUP_PUBLIC"
  | "ORGANIZER_CHANGED"
  | "BLOCKED_BY_ME"
  | "BLOCKED"
  | "ARCHIVED"
  | null;

export type InboxView = "active" | "archived";

export interface ConversationItemRef {
  id: string;
  name: string;
  deleted: boolean;
  /** The owner's Organization slug, else their party id: the item page's prefix. */
  owner_slug: string;
}

interface ConversationBase {
  id: string;
  kind: ConversationKind;
  /** Built by the server (item name, group name, event name, or "Termin: śr 29.10 17:00"). */
  title: string;
  /** ITEM only. */
  item: ConversationItemRef | null;
  /** ITEM and TERM_ORG only: the other side of the conversation. */
  counterpart_name: string | null;
  /** GROUP and TERM only. */
  group_name: string | null;
  /** TERM and TERM_ORG only. */
  term_id: string | null;
  /** TERM and TERM_ORG only: naive Warsaw wall-clock time, never converted. */
  term_occurs_on: string | null;
  /** TERM_ORG only: true for the asker, whose counterpart is the organizer. */
  counterpart_is_organizer: boolean;
  unread_count: number;
  read_only_reason: ReadOnlyReason;
}

export interface LastMessage {
  body: string;
  sender_name: string;
  is_mine: boolean;
  sender_is_organizer: boolean;
  /** Naive UTC. */
  created_at: string;
}

export interface InboxRow extends ConversationBase {
  last_message: LastMessage;
}

export interface ConversationResponse extends ConversationBase {
  /** GROUP, TERM and EVENT only. */
  participant_count: number | null;
  /** The current archive setting: days without activity before a chat is archived. */
  archive_after_days: number;
}

/** One inbox page, newest activity first; `next_cursor` is opaque, `null` on the last page. */
export interface InboxPageResponse {
  items: InboxRow[];
  next_cursor: string | null;
  archive_after_days: number;
}

/** The owner names the other side of an ITEM chat by their open reservation
 * or pending swap proposal on the item (at most one of them). */
export interface ItemCounterpart {
  reservationId?: string;
  proposalId?: string;
}

export type ChatReportReason = "NATARCZYWY" | "BOT" | "SPAM";

export interface ReportConversationRequest {
  reason: ChatReportReason;
  comment?: string;
  also_block: boolean;
}

/** A person the caller blocked; `created_at` (naive UTC) is when. */
export interface BlockedPartyResponse {
  party_id: string;
  name: string;
  created_at: string;
}

export interface MessageResponse {
  id: string;
  body: string;
  /** Naive UTC. */
  created_at: string;
  is_mine: boolean;
  sender_name: string;
  sender_is_organizer: boolean;
}

/** Ascending by `(created_at, id)`. Without a cursor or with `before`,
 * `has_more` means older messages exist; with `after`, newer ones do. */
export interface MessagePage {
  items: MessageResponse[];
  has_more: boolean;
}

export type MessageCursor = { before: string } | { after: string };

export function getConversations(view: InboxView, cursor: string | null): Promise<InboxPageResponse> {
  const params = new URLSearchParams({ view });
  if (cursor !== null) params.set("cursor", cursor);
  return api.get(`/conversations?${params.toString()}`);
}

export function getUnreadMessageCount(): Promise<{ count: number }> {
  return api.get("/conversations/unread-count");
}

export function getOrCreateItemConversation(
  itemId: string,
  counterpart: ItemCounterpart = {},
): Promise<ConversationResponse> {
  const body: Record<string, string> = { item_id: itemId };
  if (counterpart.reservationId !== undefined) body.reservation_id = counterpart.reservationId;
  if (counterpart.proposalId !== undefined) body.proposal_id = counterpart.proposalId;
  return api.post("/conversations/item", body);
}

/** Without `partyId` the caller asks the term's organizer; with it the
 * current organizer writes to that attendee. */
export function getOrCreateTermOrgConversation(termId: string, partyId?: string): Promise<ConversationResponse> {
  const body: Record<string, string> = { term_id: termId };
  if (partyId !== undefined) body.party_id = partyId;
  return api.post("/conversations/term-org", body);
}

export function getOrCreateGroupConversation(groupId: string): Promise<ConversationResponse> {
  return api.post("/conversations/group", { group_id: groupId });
}

export function getOrCreateTermConversation(termId: string): Promise<ConversationResponse> {
  return api.post("/conversations/term", { term_id: termId });
}

export function getOrCreateEventConversation(eventId: string): Promise<ConversationResponse> {
  return api.post("/conversations/event", { event_id: eventId });
}

export function getConversation(id: string): Promise<ConversationResponse> {
  return api.get(`/conversations/${id}`);
}

export function getMessages(id: string, cursor?: MessageCursor): Promise<MessagePage> {
  const query = cursor ? `?${new URLSearchParams(cursor).toString()}` : "";
  return api.get(`/conversations/${id}/messages${query}`);
}

export function postMessage(id: string, body: string): Promise<MessageResponse> {
  return api.post(`/conversations/${id}/messages`, { body });
}

export function markConversationRead(id: string, messageId: string): Promise<void> {
  return api.post(`/conversations/${id}/read`, { message_id: messageId });
}

/** Brings an archived chat back to the active list; a no-op otherwise. */
export function reopenConversation(id: string): Promise<ConversationResponse> {
  return api.post(`/conversations/${id}/reopen`, {});
}

/** Blocks the other side of a 1:1 chat (idempotent). */
export function blockCounterpart(id: string): Promise<void> {
  return api.put(`/conversations/${id}/block`, {});
}

/** Lifts the caller's block on the other side of a 1:1 chat (idempotent). */
export function unblockCounterpart(id: string): Promise<void> {
  return api.delete(`/conversations/${id}/block`);
}

export function reportConversation(id: string, request: ReportConversationRequest): Promise<{ id: string }> {
  return api.post(`/conversations/${id}/report`, request);
}

/** The people the caller blocked, newest first. */
export function getChatBlocks(): Promise<BlockedPartyResponse[]> {
  return api.get("/conversations/blocks");
}

export function unblockParty(partyId: string): Promise<void> {
  return api.delete(`/conversations/blocks/${partyId}`);
}

/** Polish copy for every messaging error: fixed text for 403/404, the
 * server's own Polish message for 400/409/429/503, otherwise `fallback`. */
export function chatErrorMessage(err: unknown, fallback: string): string {
  if (hasStatus(err, 403)) return "Nie masz dostępu do tego czatu.";
  if (hasStatus(err, 404)) return "Nie znaleziono — mogło zostać usunięte.";
  return serverMessageOr(err, fallback);
}
