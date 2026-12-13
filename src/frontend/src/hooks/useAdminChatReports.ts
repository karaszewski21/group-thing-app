import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import {
  banFromChatReport,
  dismissChatReport,
  getChatReportCount,
  getChatReports,
  type ChatReportList,
  type ChatReportTab,
} from "../api/adminChat";
import { extractProblemMessage } from "../api/problem";
import { useAuth } from "../auth/AuthContext";
import { ADMIN_CHAT_BANS_KEY } from "./useAdminChatBans";

/** Query-key prefix of the admin chat-report reads, the nav counter included. */
export const ADMIN_CHAT_REPORTS_KEY = "admin-chat-reports";

const COUNT_POLL_MS = 60_000;

const NO_REPORTS: ChatReportList = { items: [], counts: { new: 0, resolved: 0 } };

interface UseAdminChatReportsResult {
  data: ChatReportList;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  /** Bans the reported person, resolving all their NEW reports; rejects with the server's message. */
  ban: (reportId: string) => Promise<void>;
  /** Resolves one report without a ban; rejects with the server's message. */
  dismiss: (reportId: string) => Promise<void>;
}

/** One tab of the chat-report queue (ADMIN only) with its ban and dismiss.
 * Both writes refresh every report read (both tabs and the nav counter) and
 * the ban list. */
export function useAdminChatReports(status: ChatReportTab): UseAdminChatReportsResult {
  const queryClient = useQueryClient();
  const { permissions } = useAuth();
  const query = useQuery({
    queryKey: [ADMIN_CHAT_REPORTS_KEY, status],
    queryFn: () => getChatReports(status),
    enabled: permissions.includes("ADMIN"),
  });
  const { refetch: queryRefetch } = query;
  const refetch = useCallback(async () => {
    await queryRefetch();
  }, [queryRefetch]);

  const resolve = useCallback(
    async (write: () => Promise<void>) => {
      try {
        await write();
      } catch (err) {
        throw new Error(extractProblemMessage(err));
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [ADMIN_CHAT_REPORTS_KEY] }),
        queryClient.invalidateQueries({ queryKey: [ADMIN_CHAT_BANS_KEY] }),
      ]);
    },
    [queryClient],
  );
  const ban = useCallback((reportId: string) => resolve(() => banFromChatReport(reportId)), [resolve]);
  const dismiss = useCallback((reportId: string) => resolve(() => dismissChatReport(reportId)), [resolve]);

  return {
    data: query.data ?? NO_REPORTS,
    loading: query.isPending,
    error: query.error ? extractProblemMessage(query.error) : null,
    refetch,
    ban,
    dismiss,
  };
}

/** The number of NEW chat reports for the admin nav counter: ADMIN only,
 * refreshed every minute and after every ban or dismiss; 0 otherwise. */
export function useAdminChatReportCount(): number {
  const { permissions } = useAuth();
  const query = useQuery({
    queryKey: [ADMIN_CHAT_REPORTS_KEY, "count"],
    queryFn: getChatReportCount,
    enabled: permissions.includes("ADMIN"),
    refetchInterval: COUNT_POLL_MS,
  });
  return query.data?.count ?? 0;
}
