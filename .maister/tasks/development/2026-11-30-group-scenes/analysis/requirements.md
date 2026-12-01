# Requirements: Group scenes, phase 1

## TL;DR
The admin builds scene templates in a new iframe plugin (`plugins/scenes`, served by a custom nginx image). The admin also picks one published template as the default scene, and uploads a system meeting avatar in /admin/settings. Organizers can optionally set a group scene and override it per term. The scene used is the term's, then the group's, then the admin default, then none. Search shows terms, events, groups and organizations as 4:5 tiles. No starter templates are seeded, and `layout_mode` is removed without mapping.

## Key Decisions
- The base spec is `analysis/input/feature-sceny-grupy.md`. The clarifications in `clarifications.md` and `scope-clarifications.md` and the decisions below override it.
- Unpublishing the template that is the current default scene is blocked with 409: "To domyślna scena. Najpierw wybierz inną w ustawieniach."
- Reuse: `app/settings` (`updated_at` compare → 409), `set_event_banner` (w1600/w400 + outbox delete), `LayoutTab.tsx` (radio tiles), `plugins/events` (plugin structure, save progress), `FamilySlot`/`GhostSeat`/`OrganizerAvatar`. The drag editor and autosave are written from scratch.
- Binding visuals: `mockups/sceny-grupy.html` (stage and editor) plus the 6 Phase 4 mockups (INDEX.md). The external canvas is inspiration only.

## Initial description
Implement phase 1 of `docs/feature-sceny-grupy.md` with the plugin/app split (§2.1) and the term override. The later decisions are listed in the next section.

## Consolidated functional requirements
1. **Scene templates** (`app/scenes`, table `scene_templates`):
   - Fields: key, name, category, organizer_role, layout JSON (160 × 200, the §4.1 rules), background_media_key, background_fit, avatar_media_key, dark, is_published, sort_order.
   - Admin CRUD without DELETE: GET list, POST draft, GET/PUT with an `updated_at` compare → 409, and POST background, POST avatar, DELETE avatar.
   - Uploads go through `app/storage`, with no moderation and outbox delete of old files.
   - Public GET returns published templates for the picker.
   - Unpublishing the current default → 409.
2. **No seed:**
   - No `scene_templates.json`, no `public/scenes/*.svg`, no `background_static` column.
   - The editor has no "N grup" counts.
3. **App settings additions:**
   - `default_scene_template_id`: nullable FK; must point to a published template; validated on PUT with a Polish 400.
   - `meeting_avatar_key`: uploaded via `POST`/`DELETE /api/admin/settings/meeting-avatar`.
   - Public `GET /api/public/settings/meeting-avatar` returns `{url, thumb_url}` or null; tiles read it through a cached hook.
   - `/admin/settings` UI per mockup `screen:admin-settings-scenes`.
4. **Group:**
   - Nullable `groups.scene_template_id`, PATCH-able, null allowed.
   - Validation: published, or the group's current template.
   - No picker on create.
   - Picker "Wygląd grupy" in group edit per mockup.
5. **Term:**
   - Nullable `terms.scene_template_id`; null means inherit.
   - Create and update accept the field: omitted = unchanged/null, null = inherit, id = override with the same validation.
   - Picker "Wygląd spotkania" in all term forms (add term, first-term stepper, edit) per mockup.
6. **Resolution:**
   - `resolve_scene`: term → group → admin default → none.
   - Responses carry a resolved `scene` (or null) for the term view and public view, plus the raw `scene_template_id`.
   - Group responses carry the group's own scene plus the resolved scene (group → default).
   - Batched lookup; no N+1.
7. **Term page:**
   - With a resolved scene: `SceneView` (seats, ghost seats, "+N" rest, organizer, viewer first via `GroupAccessDetails.viewer_party_id`).
   - Without one: no scene section, and an organizer-only hint "Dodaj scenę grupy".
8. **Avatar fallback on tiles:** template avatar → template background → system meeting avatar → brand colour with initial.
9. **Search:**
   - LEFT JOIN on `COALESCE(term, group, default)`; `scene_avatar` is null when there is none.
   - 4:5 tiles for term, event (4:3 banner), group and organization in one responsive grid (2/3/4 columns), per mockup.
   - ≤ 7 statements per mode kept.
   - Avoid name clashes with the existing `TermCard`/`EventCard`.
10. **Organization page:** `GroupCard` uses the group scene avatar; `CircleVisualMini` becomes a mini `SceneView` or the avatar.
11. **Plugin `plugins/scenes`:**
    - Vite app on :3005, `menu.main` "Sceny"; list and editor pages per the mockups.
    - `SceneEditor` with drag, keyboard, sliders and fields per spec §5.
    - Autosave (§5.4): `pluginFetch`, `uploadImage`, and a new `saveState` message.
    - The host forwards `saveState` through the existing `PluginProvider` listener (no second listener) to `useNavigationGuard` in `PluginPageRoute`.
    - Upload rules at 15 MB.
    - Vitest set up in the plugin.
    - Shared `sceneLayout.ts`: dependency-free, imported relatively.
12. **Admin navigation:** plugin `menu.main` items are also shown in `MobileDrawer.tsx`.
13. **Hosting:**
    - A custom nginx image builds and serves the plugin at `/plugins/scenes/`, with deep-link fallback, and serves the SDK from the same origin.
    - Manifest registration is a runbook step.
    - The `scenes` slug is reserved in the backend `RESERVED_SLUGS`.
14. **Migrations:**
    - 0115 `scene_templates`.
    - 0116 the group and term FK columns.
    - 0117 drop `layout_mode`; the downgrade restores it with all `CIRCLE`.
    - 0118 app settings columns.
    - Each with a round-trip test and the `lock_timeout` standard; runbook in `architecture.md`; CHANGELOG entry (existing groups lose their visualization).

## Q&A (Phase 5)
- Unpublishing the default scene → "Zablokuj z komunikatem".
- User journeys (admin: plugin plus Settings; organizer: group edit plus term forms; participant: term page; everyone: tiles) → confirmed.
- Reuse patterns → confirmed.
- Visual assets → no additional ones; the binding set is as listed above.

## Similar features / reuse
`app/settings`, `app/points/application/config.py`, `app/events/service.py::set_event_banner`, migration 0069 style (no seed now), `features/editor/LayoutTab.tsx`, `components/shared/rovingIndex.ts`, `ModalSheet`, `useNavigationGuard`, `plugins/events`, `plugins/warehouse` (menu.main manifest), `test_app_settings_api.py`, `test_event_banners.py`, `test_featured_items_migration.py`.

## Scope boundaries
- **In scope:** phase 1 as above.
- **Out of scope:**
  - phase 2 (organizer customisation, own background, AI prompt, `scene.editor` extension point);
  - events' own scenes;
  - per-family seat assignment;
  - animations;
  - usage counts;
  - starter templates.

## Technical considerations
- Avoid double `saveState` handling.
- `SafeImage` and `isValidImageUrl` reject relative paths. Template images are absolute storage URLs, but `SceneAvatar` must not depend on `SafeImage` for its fallbacks.
- Strict Polish 400s go through the service `_validate` or `PydanticCustomError`.
- The `updated_at` version column bumps on any update.
- Test baselines: mypy 19, ruff 64, eslint 39, plus the known pre-existing failures.
- Never print secrets.
