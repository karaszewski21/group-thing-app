import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { getChatBans, unbanChatParty, type ChatBanResponse } from "../api/adminChat";
import { extractProblemMessage } from "../api/problem";
import { useAuth } from "../auth/AuthContext";

/** Query-key prefix of the admin chat-ban list. */
export const ADMIN_CHAT_BANS_KEY = "admin-chat-bans";

const NO_BANS: ChatBanResponse[] = [];

interface UseAdminChatBansResult {
  data: ChatBanResponse[];
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  /** Lifts a chat ban; rejects with the server's message. */
  unban: (partyId: string) => Promise<void>;
}

/** The people banned from chat (ADMIN only) and the unban. */
export function useAdminChatBans(): UseAdminChatBansResult {
  const queryClient = useQueryClient();
  const { permissions } = useAuth();
  const query = useQuery({
    queryKey: [ADMIN_CHAT_BANS_KEY],
    queryFn: getChatBans,
    enabled: permissions.includes("ADMIN"),
  });
  const { refetch: queryRefetch } = query;
  const refetch = useCallback(async () => {
    await queryRefetch();
  }, [queryRefetch]);

  const unban = useCallback(
    async (partyId: string) => {
      try {
        await unbanChatParty(partyId);
      } catch (err) {
        throw new Error(extractProblemMessage(err));
      }
      await queryClient.invalidateQueries({ queryKey: [ADMIN_CHAT_BANS_KEY] });
    },
    [queryClient],
  );

  return {
    data: query.data ?? NO_BANS,
    loading: query.isPending,
    error: query.error ? extractProblemMessage(query.error) : null,
    refetch,
    unban,
  };
}
