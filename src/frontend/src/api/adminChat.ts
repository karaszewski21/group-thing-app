import { api } from "./client";
import type { ChatReportReason } from "./conversations";

export type ChatReportTab = "NEW" | "RESOLVED";

export type ChatReportStatus = "NEW" | "BANNED" | "DISMISSED";

/** One of the reported person's messages at report time; `created_at` is naive UTC. */
export interface ChatReportSnapshotEntry {
  body: string;
  created_at: string;
}

/** `reports_against_count` counts every report against the reported person,
 * whatever its status; times are naive UTC; `snapshot` is oldest first. */
export interface ChatReportResponse {
  id: string;
  reported_party_id: string;
  reported_name: string;
  reports_against_count: number;
  reason: ChatReportReason;
  reporter_name: string;
  comment: string | null;
  status: ChatReportStatus;
  created_at: string;
  resolved_at: string | null;
  snapshot: ChatReportSnapshotEntry[];
}

export interface ChatReportList {
  items: ChatReportResponse[];
  counts: { new: number; resolved: number };
}

/** `reason` is the reason of the report that caused the ban (`null` once that
 * report is gone); `created_at` is naive UTC. */
export interface ChatBanResponse {
  party_id: string;
  name: string;
  created_at: string;
  reason: ChatReportReason | null;
  reports_against_count: number;
}

/** The 100 newest reports of a tab plus both tab counts (ADMIN only). */
export function getChatReports(status: ChatReportTab): Promise<ChatReportList> {
  return api.get(`/admin/chat-reports?status=${status}`);
}

/** The number of NEW reports, for the admin nav counter. */
export function getChatReportCount(): Promise<{ count: number }> {
  return api.get("/admin/chat-reports/count");
}

/** Bans the reported person and resolves every NEW report against them. */
export function banFromChatReport(reportId: string): Promise<void> {
  return api.post(`/admin/chat-reports/${reportId}/ban`, {});
}

/** Resolves this one report without a ban. */
export function dismissChatReport(reportId: string): Promise<void> {
  return api.post(`/admin/chat-reports/${reportId}/dismiss`, {});
}

export function getChatBans(): Promise<ChatBanResponse[]> {
  return api.get("/admin/chat-bans");
}

/** Lifts a chat ban (idempotent). */
export function unbanChatParty(partyId: string): Promise<void> {
  return api.delete(`/admin/chat-bans/${partyId}`);
}
