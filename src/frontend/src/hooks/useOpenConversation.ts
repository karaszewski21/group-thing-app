import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import {
  chatErrorMessage,
  getOrCreateEventConversation,
  getOrCreateGroupConversation,
  getOrCreateItemConversation,
  getOrCreateTermConversation,
  getOrCreateTermOrgConversation,
  type ConversationKind,
  type ConversationResponse,
} from "../api/conversations";
import { CONVERSATIONS_KEY } from "./useConversations";

const OPEN_FALLBACK = "Nie udało się otworzyć rozmowy — spróbuj ponownie";

/** The fields each kind of chat target carries besides its `kind`. */
interface ChatTargetFields {
  /** The item; the owner names the other side by one open reservation or pending proposal. */
  ITEM: { id: string; reservationId?: string; proposalId?: string };
  /** The term; without `partyId` the caller asks its organizer, with it the organizer writes to that attendee. */
  TERM_ORG: { id: string; partyId?: string };
  GROUP: { id: string };
  TERM: { id: string };
  EVENT: { id: string };
}

/** What to open a chat about. */
export type ChatTarget = { [K in ConversationKind]: { kind: K } & ChatTargetFields[K] }[ConversationKind];

const GET_OR_CREATE: { [K in ConversationKind]: (target: ChatTargetFields[K]) => Promise<ConversationResponse> } = {
  ITEM: ({ id, reservationId, proposalId }) => getOrCreateItemConversation(id, { reservationId, proposalId }),
  TERM_ORG: ({ id, partyId }) => getOrCreateTermOrgConversation(id, partyId),
  GROUP: ({ id }) => getOrCreateGroupConversation(id),
  TERM: ({ id }) => getOrCreateTermConversation(id),
  EVENT: ({ id }) => getOrCreateEventConversation(id),
};

function getOrCreate<K extends ConversationKind>(kind: K, target: ChatTargetFields[K]): Promise<ConversationResponse> {
  return GET_OR_CREATE[kind](target);
}

/** Get-or-create entry point: resolves to the conversation id to navigate
 * to, or rejects with an `Error` carrying Polish copy. */
export function useOpenConversation(): { openConversation: (target: ChatTarget) => Promise<string> } {
  const queryClient = useQueryClient();

  const openConversation = useCallback(
    async (target: ChatTarget) => {
      let conversation: ConversationResponse;
      try {
        conversation = await getOrCreate(target.kind, target);
      } catch (err) {
        throw new Error(chatErrorMessage(err, OPEN_FALLBACK));
      }
      await queryClient.invalidateQueries({ queryKey: CONVERSATIONS_KEY });
      return conversation.id;
    },
    [queryClient],
  );

  return { openConversation };
}
