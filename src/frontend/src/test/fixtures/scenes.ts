import type { OwnerMedia } from "../../api/media";
import type { OrganizerSceneResponse, SceneResponse, SceneTemplateListResponse } from "../../api/scenes";
import type { ScenePoint } from "../../features/scenes/sceneLayout";

/** Typed scene fixtures shared by the frontend tests. */

export function makeSeats(n: number): ScenePoint[] {
  return Array.from({ length: n }, (_, i): ScenePoint => [10 + (i % 14) * 10, 20 + Math.floor(i / 14) * 10]);
}

/** A published BASIC template with 12 seats and no media; pass overrides for the rest. */
export function makeScene(overrides: Partial<SceneResponse> & Pick<SceneResponse, "id" | "name">): SceneResponse {
  const seats = makeSeats(12);
  return {
    category: "BASIC",
    organizer_role: null,
    layout: { total: seats.length, rest: 0, seat_size: 5, organizer: [80, 20], rest_point: [80, 190], seats },
    background: null,
    background_fit: null,
    avatar: null,
    dark: false,
    is_published: true,
    background_dim: 0,
    customized: false,
    ...overrides,
  };
}

/** A `GET /api/public/scene-templates` body. */
export function makeSceneList(
  templates: SceneResponse[] = [],
  defaultTemplateId: string | null = null,
): SceneTemplateListResponse {
  return { templates, default_template_id: defaultTemplateId };
}

/** An own scene image of the organizer's group or term. */
export function makeOwnerMedia(overrides: Partial<OwnerMedia> & Pick<OwnerMedia, "id" | "kind">): OwnerMedia {
  return {
    status: "APPROVED",
    url: `https://cdn.test/${overrides.id}.webp`,
    thumb_url: `https://cdn.test/${overrides.id}-w400.webp`,
    sort_order: 0,
    ...overrides,
  };
}

/** A `GET /api/{groups|terms}/{id}/scene` body: a group on `template`, not customized. */
export function makeOrganizerScene(
  template: SceneResponse | null,
  overrides: Partial<OrganizerSceneResponse> = {},
): OrganizerSceneResponse {
  return {
    target: "group",
    inherits: false,
    template,
    layout: template?.layout ?? null,
    layout_customized: false,
    background: null,
    avatar: null,
    background_fit: null,
    background_dim: 30,
    scene_updated_at: null,
    own_template_id: template?.id ?? null,
    ...overrides,
  };
}
