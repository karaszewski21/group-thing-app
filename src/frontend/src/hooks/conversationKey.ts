/** Query-key prefix of one thread's header: `[CONVERSATION_KEY, username, id]`.
 * A leaf module (imports nothing), shared by `useConversation` and
 * `useChatSafety`, which invalidates the whole prefix. */
export const CONVERSATION_KEY = "conversation";
