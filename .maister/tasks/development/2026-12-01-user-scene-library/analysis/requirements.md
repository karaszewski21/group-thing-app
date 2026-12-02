# Requirements: group scenes phase 3 — user scene library

## TL;DR
Any logged-in user keeps a private library of own scenes at /scenes (sections „Moje sceny” and „Systemowe”), creates them at /scenes/new and edits them at /scenes/<id> in the scenes plugin editor hosted as a full panel page; group/term pickers offer both sections plus „Utwórz własną scenę”. Own scenes live in `scene_templates` with an owner; images are unmoderated; admins list user scenes and can block them; a per-user limit is set in admin settings. All phase-2 per-group/term customization is removed and migrations 0119/0120 are replaced by a new 0119.

## Key Decisions
- Entry: „Moje sceny” in the Konto menu; picker link „Utwórz własną scenę” → /scenes/new behind the unsaved-changes guard (no auto return); /scenes is login-only (PROTECTED_PREFIXES); a new scene starts as a draft with the default layout and immediately gets /scenes/<id>; autosave like the admin editor — user confirmed.
- Reuse: own scenes are `scene_templates` rows with `owner_party_id` (NULL = system); the editor is the same plugin without „Opublikowany”/„Kolejność”; /scenes modelled on „Moje lokalizacje” (features/places/PlacesView.tsx); the admin user-scenes list modelled on /admin/photos — user confirmed.
- Visual source: phase-4 mockups only (analysis/design-context/), plus the existing admin editor look — user confirmed.
- Blocking (confirmed at the Phase 4 gate): a blocked scene is not rendered where used (term → group scene → admin default fallback), cannot be assigned, the owner sees it greyed with „Zablokowana przez administratora”; admins can unblock.

## Binding decisions from phases 1–2 (analysis/clarifications.md, analysis/scope-clarifications.md)
- No image moderation for user scenes (public files on scene_templates like admin templates); phase-2 media scene kinds/targets removed.
- Delete of an own scene in use = delete and detach: groups/terms FKs `ON DELETE SET NULL` in the new 0119 (term falls back to group scene, group to admin default); confirm shows usage counts; files via outbox. app_settings default FK stays RESTRICT (own scenes can never be the default).
- No PRIVATE image gate: own-scene images are visible to anyone who can see the group/term.
- Native /scenes list; plugin framed full-page only for /scenes/new and /scenes/<id>; reuse the phase-2 `scene.editor` extension point with new paths.
- Co-organizer (rare, admin-assigned): may keep or replace another organizer's own scene assigned to the group; cannot edit or reuse it (current-id exception in check_assignable).
- /api/scenes login-only (READ/EDIT, no mcp scopes).
- Admin: list of user-added scenes with manual Block/Unblock.
- Text check (check_text + ensure_no_contact_info) on scene name and organizer role.
- Per-user scene limit configured by the admin in app settings (new app_settings column, default 20, edited in /admin/settings via PUT /api/admin/settings with the updated_at token; 409 when reached).
- Keep generic phase-2 improvements (lock_owner FOR NO KEY UPDATE, bounded storage timeouts, ModalSheet/trapFocus/UnsavedChangesDialog fixes, onSaveState forwarding, generic SceneAutosaveAdapter + PUT-only 409 rule, FitControls, invalidateSceneQueries idea, scene.editor plumbing, nginx scene_uploads zone retargeted to /api/scenes uploads); drop background dim/seat pads and the 120 s scene-route timeouts.
- Migrations: delete 0119/0120 (unreleased), write a new 0119 (owner_party_id, groups/terms FKs ON DELETE SET NULL, blocking column(s), app_settings limit column); every dev DB runs `alembic downgrade 0118` first (local: with a pg_dump); detection query for a DB stamped at the old 0119.

## Q&A (phase 5)
1. Entry and save model → confirmed.
2. Reuse → confirmed.
3. Visual assets → phase-4 mockups only.

## Visual assets
analysis/design-context/INDEX.md — screen:scenes-library, screen:scene-editor-page, screen:scene-picker-sections, screen:admin-user-scenes, screen:admin-settings-scene-limit; component:scene-usage-tag, component:scene-blocked-tag.

## Functional requirements summary
- Backend: owner-aware scene_templates; user API /api/scenes (list own + usage counts, create draft respecting the limit, get, put with updated_at token, background/avatar upload and avatar clear, delete with detach); system-only filtering on admin list/get/put, public list and settings default; owner-aware assignability `(system AND published AND NOT blocked) OR (own AND NOT blocked) OR current`; blocked scenes excluded from rendering resolution (effective_template_id falls through) — statement budgets unchanged; admin user-scenes list + block/unblock; app_settings limit column; text check; matrix rows after row 84.
- Frontend: /scenes page; /scenes/new and /scenes/[id] full-page plugin host (single listener, save-state guard, route mirroring via onRouteChange forwarding); picker sections + link; AccountView entry; reserved slug + PROTECTED_PREFIXES + route manifest/panel pages registry; admin user-scenes page + settings field; upload allowlist rule ^/api/scenes/{uuid}/(background|avatar)$.
- Plugin: own-scene mode of the template list/editor (no Opublikowany/Kolejność; name/category/role editable), user adapter; manifest scene.editor paths; delete from the host top bar or plugin (decide in spec).
- Removal: everything phase 2 added that is not kept (inventory in analysis/codebase-analysis.md).

## Scope boundaries
- Out: image moderation/AI scan of user scenes, sharing scenes between users, admin editing user scenes, notifications on block, organization-owned scenes.

## Technical considerations
- Search ≤7 statements per mode, organization page LAYOUT_BUDGETS, term count_queries — blocked filter must live inside the existing join/COALESCE.
- Matrix row order tests (row 84 = 83+1; nothing after 69 except email rows).
- Module boundaries for app.scenes (needs a party ACL or the router passes the party id).
- Dev DB downgrade before deleting 0119/0120; runbook for the new 0119.
