/** The messages inbox route. */
export const INBOX_PATH = "/messages";

/** The archived conversations of the inbox. */
export const ARCHIVE_PATH = `${INBOX_PATH}/archive`;

/** The people the caller blocked in chat. */
export const BLOCKED_PATH = `${INBOX_PATH}/blocked`;

/** The route of one conversation's thread. */
export function threadPath(conversationId: string): string {
  return `${INBOX_PATH}/${conversationId}`;
}
