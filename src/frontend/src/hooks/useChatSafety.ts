import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import {
  blockCounterpart,
  chatErrorMessage,
  getChatBlocks,
  reopenConversation,
  reportConversation,
  unblockCounterpart,
  unblockParty as unblockPartyRequest,
  type BlockedPartyResponse,
  type ReportConversationRequest,
} from "../api/conversations";
import { useAuth } from "../auth/AuthContext";
import { CONVERSATION_KEY } from "./conversationKey";
import { CONVERSATIONS_KEY } from "./useConversations";
import { UNREAD_MESSAGES_KEY } from "./useUnreadMessages";

/** Query-key prefix of the caller's blocked people. */
export const CHAT_BLOCKS_KEY = "chat-blocks";

const NO_BLOCKS: BlockedPartyResponse[] = [];

interface UseChatSafetyResult {
  /** Blocks the other side of a 1:1 chat. */
  block: (conversationId: string) => Promise<void>;
  /** Lifts the caller's block from inside the chat. */
  unblock: (conversationId: string) => Promise<void>;
  report: (conversationId: string, request: ReportConversationRequest) => Promise<void>;
  /** Brings an archived chat back to the active list. */
  reopen: (conversationId: string) => Promise<void>;
  /** Lifts a block from the blocked-people list. */
  unblockParty: (partyId: string) => Promise<void>;
}

/** The chat safety writes. Each rejects with an `Error` carrying Polish copy
 * and, on success, awaits a refresh of the thread header, the inbox, the
 * blocked-people list and the unread badge, since any of them may change. */
export function useChatSafety(): UseChatSafetyResult {
  const queryClient = useQueryClient();

  const run = useCallback(
    async (write: () => Promise<unknown>, fallback: string) => {
      try {
        await write();
      } catch (err) {
        throw new Error(chatErrorMessage(err, fallback));
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [CONVERSATION_KEY] }),
        queryClient.invalidateQueries({ queryKey: CONVERSATIONS_KEY }),
        queryClient.invalidateQueries({ queryKey: [CHAT_BLOCKS_KEY] }),
        queryClient.invalidateQueries({ queryKey: UNREAD_MESSAGES_KEY }),
      ]);
    },
    [queryClient],
  );

  const block = useCallback(
    (id: string) => run(() => blockCounterpart(id), "Nie udało się zablokować — spróbuj ponownie"),
    [run],
  );
  const unblock = useCallback(
    (id: string) => run(() => unblockCounterpart(id), "Nie udało się odblokować — spróbuj ponownie"),
    [run],
  );
  const report = useCallback(
    (id: string, request: ReportConversationRequest) =>
      run(() => reportConversation(id, request), "Nie udało się wysłać zgłoszenia — spróbuj ponownie"),
    [run],
  );
  const reopen = useCallback(
    (id: string) => run(() => reopenConversation(id), "Nie udało się wznowić rozmowy — spróbuj ponownie"),
    [run],
  );
  const unblockParty = useCallback(
    (partyId: string) => run(() => unblockPartyRequest(partyId), "Nie udało się odblokować — spróbuj ponownie"),
    [run],
  );

  return { block, unblock, report, reopen, unblockParty };
}

interface UseChatBlocksResult {
  data: BlockedPartyResponse[];
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

/** The people the caller blocked, newest first. */
export function useChatBlocks(): UseChatBlocksResult {
  const { token, username } = useAuth();
  const query = useQuery({
    queryKey: [CHAT_BLOCKS_KEY, username],
    queryFn: getChatBlocks,
    enabled: token !== null,
  });
  const { refetch: queryRefetch } = query;
  const refetch = useCallback(async () => {
    await queryRefetch();
  }, [queryRefetch]);

  return {
    data: query.data ?? NO_BLOCKS,
    loading: query.isPending,
    error: query.error ? chatErrorMessage(query.error, "Nie udało się wczytać listy zablokowanych") : null,
    refetch,
  };
}
