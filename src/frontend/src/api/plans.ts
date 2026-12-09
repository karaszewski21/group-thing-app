import { api } from "./client";

export type PlanCode = "USER" | "ORGANIZATION_BASIC";

/** One number per capped feature: active led groups, featured items, own scenes. */
export interface PlanQuota {
  groups: number;
  featured: number;
  scenes: number;
}

/** The plan the caller would get by founding an Organization. */
export interface PlanUpgrade {
  plan: PlanCode;
  name: string;
  limits: PlanQuota;
}

/** `GET /api/plans/me`: the caller's plan, its limits, current usage (may exceed
 * a lowered limit) and the upgrade offer (`null` on ORGANIZATION_BASIC). */
export interface MyPlanResponse {
  plan: PlanCode;
  name: string;
  limits: PlanQuota;
  usage: PlanQuota;
  upgrade: PlanUpgrade | null;
}

/** One plan row as the admin edits it; `updated_at` is the token the PUT sends back. */
export interface AdminPlan {
  plan: PlanCode;
  name: string;
  max_active_groups: number;
  max_featured_items: number;
  max_user_scenes: number;
  updated_at: string;
}

export interface AdminPlansResponse {
  plans: AdminPlan[];
}

/** The PUT row: exactly these keys (the server forbids extra ones), so `name` is never sent. */
export interface AdminPlanUpdate {
  plan: PlanCode;
  max_active_groups: number;
  max_featured_items: number;
  max_user_scenes: number;
  updated_at: string;
}

/** A full replace of both plans; a stale `updated_at` on any row is a 409. */
export interface AdminPlansUpdateRequest {
  plans: AdminPlanUpdate[];
}

export function getMyPlan(): Promise<MyPlanResponse> {
  return api.get("/plans/me");
}

export function getAdminPlans(): Promise<AdminPlansResponse> {
  return api.get("/admin/plans");
}

export function updateAdminPlans(request: AdminPlansUpdateRequest): Promise<AdminPlansResponse> {
  return api.put("/admin/plans", request);
}
