# Scope Clarifications (Phase 2)

## TL;DR
All 10 gap decisions taken. Co-organizer may keep/replace another organizer's scene but not edit/reuse it; reuse the phase-2 `scene.editor` extension point; delete detaches via FK ON DELETE SET NULL; /api/scenes login-only; admin gets a list of user scenes with manual blocking; scene name/organizer role pass the text check; picker links to /scenes/new; per-user scene limit set by the admin in /admin/settings; keep generic phase-2 improvements, drop dim and 120 s timeouts; delete 0119/0120 and write a new 0119 after a local DB downgrade.

## Key Decisions
- C-1 co-organizer (rare: only an admin can add a second organizer via POST /api/leaderships; no UI for it): sees another organizer's own scene as the group's current scene, may keep or replace it, cannot edit it or use it elsewhere — user (Recommended). Backed by the current-id exception in check_assignable.
- C-2 plugin extension point: repurpose the unreleased phase-2 `scene.editor` with new paths for own-scene create/edit — user (Recommended).
- I-1 delete detaches through the database: groups/terms `scene_template_id` FKs become ON DELETE SET NULL in the new 0119 (app_settings default stays RESTRICT; own scenes can never be the default) — user (Recommended).
- I-2 /api/scenes is login-only (READ/EDIT, no mcp scopes) — user (Recommended).
- I-3 admin access — user (custom): **admin sees a list of user-added scenes and can manually moderate them — block a scene**. Blocking semantics to be specified in Phase 5 (e.g. blocked scene stops rendering → fallback, owner sees „Zablokowana”, cannot be assigned; unblock possible).
- I-4 text check: scene name and organizer role go through check_text + ensure_no_contact_info like group descriptions (new TextField entries) — user (Recommended). Images stay unmoderated (except admin blocking).
- I-5 picker link „Utwórz własną scenę” → /scenes/new behind the unsaved-changes guard, no automatic return — user (Recommended).
- I-6 per-user scene limit — user (custom): **a limit configured by the admin in app settings** (new app_settings column, e.g. `max_user_scenes`, default 20, edited in /admin/settings with the existing PUT /api/admin/settings token flow; 409 with a Polish message when reached).
- I-7 keep from phase 2: lock_owner FOR NO KEY UPDATE, bounded storage timeouts, ModalSheet/trapFocus/UnsavedChangesDialog fixes, onSaveState forwarding, generic SceneAutosaveAdapter with the PUT-only 409 rule, FitControls, the invalidateSceneQueries idea, the scene.editor plumbing, the nginx scene_uploads zone retargeted to /api/scenes uploads. Drop: background dim (+ seat pads) and the 120 s scene-route timeouts — user (Recommended).
- I-8 migrations: delete unreleased 0119/0120 and write a new 0119 (owner_party_id, FK changes, + admin-settings limit column and block columns as needed); every dev DB must run `alembic downgrade 0118` first (local: with a pg_dump) — user (Recommended).

## Open Questions / Risks
- Blocking semantics and admin list UI need a spec (what non-owners see, can the owner edit/unblock, notification?).
- A dev DB stamped at the old 0119 (not 0120) would be misread as the new 0119 — detection query required in the runbook/task notes.
- Unmoderated public images (only admin blocking after the fact).
