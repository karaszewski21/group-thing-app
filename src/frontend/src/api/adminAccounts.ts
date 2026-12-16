import { api } from "./client";
import { pageParams, type Page } from "./pagination";

/** A registered account in the admin list; `party_id` is the person's profile id. */
export interface AdminAccountResponse {
  party_id: string;
  display_name: string;
  email: string | null;
  email_verified: boolean;
  has_password: boolean;
  has_google: boolean;
  permissions: string[];
  organization: { name: string; slug: string } | null;
  created_at: string;
}

/** `GET /api/admin/users`: newest first; `q` matches the name or e-mail. */
export function getAdminAccounts(q: string, page: number): Promise<Page<AdminAccountResponse>> {
  const query = new URLSearchParams(pageParams(page));
  if (q.trim()) query.set("q", q.trim());
  return api.get(`/admin/users?${query}`);
}
