# Specification: Sceny grupy, faza 3 — biblioteka scen użytkownika

## TL;DR
Any logged-in user gets a private scene library: `/scenes` lists „Moje sceny” and „Systemowe”, `/scenes/new` and `/scenes/<id>` host the scenes plugin editor as a full panel page, and group/term pickers offer both sections plus „＋ Utwórz własną scenę”.
Own scenes are `scene_templates` rows with `owner_party_id`. They are unmoderated, count against an admin limit (`app_settings.max_user_scenes`, default 20), are reusable, and deleting one detaches it through `ON DELETE SET NULL`. Admins can block a scene, after which it stops rendering and falls back.
All phase-2 per-group/term customization (commit 514546b, migrations 0119/0120, matrix row 85) is removed, and a new `0119` replaces those migrations.
Read paths keep their statement budgets: the blocked fall-through runs as a correlated subquery inside `effective_template_id`.

## Key Decisions
- **Own scenes live in `scene_templates`** (nullable `owner_party_id`, NULL = system), not in a new table. One resolution rule and one `scene_columns` select keep search, organization-page and term budgets unchanged.
- **Blocking is a nullable `blocked_at` column** limited to user scenes by a CHECK. A blocked scene is skipped inside `effective_template_id` (term → group → admin default), cannot be assigned unless it is the current value, and is read-only for its owner (PUT/upload 409). The owner can still delete it.
- **Detach on delete is done by the database.** The new 0119 recreates the groups/terms `scene_template_id` FKs with `ON DELETE SET NULL`. The `app_settings` default FK stays RESTRICT because own scenes can never be the default.
- **`/api/scenes` is login-only:** GET = READ, POST/PUT/DELETE = EDIT, no `mcp:*`. The owner always comes from the principal, and a foreign scene answers 404. The admin list is `/api/admin/user-scenes` (ADMIN). These are matrix rows 85–87, placed right after row 84.
- **One owner-aware assignability predicate** in `scenes/queries.py`: `(system AND published) OR (own AND NOT blocked) OR id = current`. It is used by `check_assignable`, and the caller's party id is threaded from `update_group`, `create_term` and `update_term`.
- **The plugin creates the draft.** `/scenes/new` frames plugin route `/mine/new`, which POSTs once and replaces its route with `/mine/<id>`. The host mirrors that route into `/scenes/<id>` through the forwarded `onRouteChange` (requirements.md). One listener per page, guarded while saving.
- **„Usuń scenę” lives in the host top bar** (per mockup), not in the plugin. The confirm shows usage counts from `GET /api/scenes/{id}`.
- **The picker link has no unsaved-changes dialog** (owner decision, 2026-12-01). „＋ Utwórz własną scenę” is a plain link to `/scenes/new`. The group and term form drafts already live in `AppDataContext` (`editGroupForm`, `termEdit`, `termDraft`, `firstTermDraft`), so the entered data is still there on return.
- **Delete is deadlock-safe by lock order.** It locks the referencing `groups` rows, then `terms` rows (each `ORDER BY id`, `FOR NO KEY UPDATE`), then the template `FOR UPDATE`. The group/term saves also run under `mapped_transaction_conflicts`, so any residual `40P01` becomes a 409.
- **`SceneResponse` returns to the phase-1 shape plus `is_user_scene: bool`.** The picker needs the flag to label a co-organizer's foreign scene. `background_dim` and `customized` are removed.
- **Migrations:** delete 0119/0120 and write a new `0119_user_scene_library` (`down_revision = "0118"`). Its downgrade is guarded while any user scene exists. Every dev DB must run `alembic downgrade 0118` before the old files are removed.

## Open Questions / Risks
- **Unmoderated public uploads** by any logged-in user, accepted by the owner. The only remedy is the admin block, applied after the fact.
- **Silent dev-DB mismatch:** a dev DB stamped at the old 0119 (not 0120) reads as the new 0119 already applied. The detection query (R3) is mandatory before switching to this branch.
- **Detach changes other organizers' groups** when an owner deletes a scene used in a co-organized group. This was accepted, and the confirm shows the counts.
- **Delete vs save concurrency** is addressed by the lock order in AC9.1 (referencing rows before the template, the same order the saves use) plus `mapped_transaction_conflicts` on the save side (AC12.5). A two-session test pins it. The residual risk is a 409 on a rare race, never a 500.
- **The dev-DB transition stays manual (R3).** No startup check is added (AC3.4).
- **Plugin deploy:** manifest re-registration per environment (`PUT /api/plugins/scenes/manifest`, `scene.editor` path `/mine`). The SDK context shape changes back (no `target`/`id`), so `npm run build:sdk` must run. Backend, web, nginx and plugin ship together.
- **Slug `scenes`:** run the organization slug-collision query before reserving it.
- **Statement budgets:** `test_search_scenes` (≤7/mode), `test_organizer_page_queries` (`LAYOUT_BUDGETS`, `GROUP_TERMS_BUDGET`) and `test_term_scenes` must pass unchanged after the revert and after the blocked fall-through.

## Goal
Let every logged-in user build their own scenes once and reuse them in any group or term they organize. Replace the unreleased phase-2 per-group/term customization with this library, and give admins a way to block abusive user scenes.

## User Stories
- As a **logged-in user**, I want a „Moje sceny” page where I create, edit and delete my own scenes, so that I can prepare a look for my meetings once.
- As an **organizer**, I want my own scenes next to the system scenes in the group and term pickers, so that I can reuse them; editing a scene updates every group and term that uses it.
- As an **organizer**, I want a „Utwórz własną scenę” link in the picker, so that I can create a missing scene without searching the menu.
- As a **co-organizer**, I want to keep or replace another organizer's scene already assigned to our group. I must not be able to edit it or reuse it elsewhere.
- As an **owner**, I want to see how many groups and terms use a scene before I delete it, and to know that they fall back to the group or default scene.
- As an **admin**, I want a list of user-created scenes with Block/Unblock, so that I can hide an abusive image everywhere at once.
- As an **admin**, I want to set how many own scenes one user may create.

---

## Core Requirements

Each requirement (R) has acceptance criteria (AC). Polish strings are exact.

### A. Data model and migration

**R1. Scene ownership and blocking on `scene_templates`**
- AC1.1 `SceneTemplate` gains `owner_party_id` (nullable UUID, FK `fk_scene_templates_owner_party_id_parties` → `parties.id`, no ON DELETE action, like `wants.seeker_party_id`; account deletion, when built, must handle it) with index `ix_scene_templates_owner_party_id`. NULL means a system template.
- AC1.2 `SceneTemplate` gains `blocked_at` (nullable naive-UTC `DateTime`). CHECK `ck_scene_templates_blocked_user_scene`: `blocked_at IS NULL OR owner_party_id IS NOT NULL`, so system templates can never be blocked.
- AC1.3 User scenes are always stored with `is_published = false` and `sort_order = 0`. Neither field is writable through `/api/scenes`.
- AC1.4 `groups.scene_template_id` and `terms.scene_template_id` FKs are `ON DELETE SET NULL`. `app_settings.default_scene_template_id` stays `RESTRICT`.
- AC1.5 `AppSettings` gains `max_user_scenes INTEGER NOT NULL` (server default 20) with CHECK `ck_app_settings_max_user_scenes_range` `max_user_scenes BETWEEN 0 AND 100`.
- AC1.6 `Group` and `Term` declare partial indexes `ix_groups_scene_template_id` and `ix_terms_scene_template_id` (`WHERE scene_template_id IS NOT NULL`). They back the FK `SET NULL` scan on delete, the delete's referencing-row locks (AC9.1) and the usage counts (AC5.3, AC15.2). Indexes add no statements, so every budget is unchanged.

**R2. New migration `0119_user_scene_library.py`** (`revision="0119"`, `down_revision="0118"`)
- AC2.1 Upgrade: `SET LOCAL lock_timeout = '5s'`. Add the owner column, FK and index, plus `blocked_at` and its CHECK. Drop and recreate `fk_groups_scene_template_id_scene_templates` and `fk_terms_scene_template_id_scene_templates` with `ondelete="SET NULL"` (same names). Add `max_user_scenes` and its CHECK. All names are explicit, per `standards/backend/migrations.md`.
- AC2.1a The two partial indexes (AC1.6) are built with `CREATE INDEX CONCURRENTLY` inside `op.get_context().autocommit_block()`, after the transactional part, following the 0053/0077 pattern in `standards/backend/migrations.md`. The downgrade drops them first (`DROP INDEX CONCURRENTLY IF EXISTS`, also in an autocommit block), before the guard-protected transactional reversal.
- AC2.2 Downgrade is guarded. While `SELECT count(*) FROM scene_templates WHERE owner_party_id IS NOT NULL` > 0 it raises an error naming the operator recovery:
  - restore the pre-0119 dump; or
  - by SQL in one transaction: insert `outbox_entries` `storage.objects_delete` rows (`{"keys": [...]}`, ≤1000 keys each, as in `0069_vinted_categories.py::_stage_photo_files_delete`) with the user scenes' rendition keys, then `DELETE FROM scene_templates WHERE owner_party_id IS NOT NULL` (the FKs null the references).

  Otherwise it reverses in dependency order: the `max_user_scenes` CHECK and column, the FKs recreated as `RESTRICT`, the blocked CHECK and column, then the index, FK and owner column.
- AC2.3 The old `0119_custom_scene_columns.py` and `0120_scene_media.py` are deleted. No other revision references them.

**R3. Dev-DB transition and runbook**
- AC3.1 Task notes and the runbook give the detection query to run before checking out this branch: `SELECT version_num FROM alembic_version;` plus `SELECT count(*) FROM information_schema.columns WHERE table_name = 'groups' AND column_name = 'custom_layout';`. A non-zero count means the DB carries the old 0119/0120.
- AC3.2 Required step: with the old code still checked out, run `pg_dump` (local), then `uv run alembic downgrade 0118` (or `docker compose run --rm --no-deps backend alembic downgrade 0118`), then start the backend once so the 0120 downgrade's staged `OBJECTS_DELETE` outbox rows are processed. Recovery if the files are already gone: restore the two files temporarily from `514546b` (`git show 514546b:<path>`), downgrade, then remove them. Alternatively, restore the dump.
- AC3.3 `architecture.md` gets a 0119 runbook:
  - `pg_dump` first;
  - the slug-collision query for `scenes`;
  - backend, web, nginx (rebuild of `nginx.Dockerfile`) and plugin deployed together;
  - the manifest re-registered with `PUT /api/plugins/scenes/manifest` per environment;
  - no image-only rollback past 0119;
  - the guard count before any downgrade;
  - `downgrade 0118` refused while user scenes exist, with the AC2.2 recovery (dump restore or SQL).
- AC3.4 No startup (lifespan) check for an old-0119 DB is added. The condition exists only on unreleased dev DBs and is loud at runtime: the first scene read fails on the missing `owner_party_id` column. Permanent code for a temporary dev state would break `minimal-implementation.md`. R3 stays the planner's first step.

### B. User scene API (`app/scenes`, `/api/scenes`)

**R4. Matrix rows 85–87**
- AC4.1 These rows go right after row 84 and before row 69, in this order:
  - 85: `(None, r"^/api/admin/user-scenes(/.*)?$", ("ADMIN",))`
  - 86: `(GET, r"^/api/scenes(/.*)?$", ("READ",))`
  - 87: `(POST, PUT, DELETE, r"^/api/scenes(/.*)?$", ("EDIT",))`

  The old row 85 (organizer scene editor) is removed, and the row number is reused.
- AC4.2 A token with only `mcp:read`/`mcp:edit` gets 403 on every `/api/scenes` route. A guest gets 401.
- AC4.3 Every route declares `Depends(require_any(...))` matching its row.

**R5. List own scenes** — `GET /api/scenes` → 200 `MySceneListResponse {scenes: MySceneResponse[], max_scenes: int}`
- AC5.1 Returns only the caller's scenes (blocked ones included), ordered by `lower(name)`, then `created_at`.
- AC5.2 `MySceneResponse` = the `SceneResponse` fields (`is_published` present and always `false`, `is_user_scene` always `true`) plus `blocked: bool`, `avatar_uploaded: bool`, `usage: {groups: int, terms: int}`, `created_at` and `updated_at` (the PUT token).
- AC5.3 Usage counts groups with `scene_template_id = id AND deleted_at IS NULL`, and terms with `scene_template_id = id` whose group is not soft-deleted, past terms included. They are correlated subqueries in the list statement, so the read is a constant number of statements (caller resolution, settings read, list), asserted with `count_queries`.
- AC5.4 `max_scenes` is the current `app_settings.max_user_scenes`.

**R6. Create a draft** — `POST /api/scenes` with `CreateSceneTemplateRequest {name, category, layout}` → 201 `MySceneResponse`
- AC6.1 Validation runs before any lock: `rules.validate_name/category/layout` (400 with their Polish messages), then the text check (R10).
- AC6.2 Under `mapped_transaction_conflicts`, the service:
  - locks the caller's party row `FOR NO KEY UPDATE` (the cap mutex, per the party-lock standard);
  - reads the limit;
  - counts the caller's scenes (blocked included).

  When the count is ≥ the limit it answers 409:
  - limit 0: „Dodawanie własnych scen jest wyłączone.”
  - otherwise: „Masz już {N} {scenę|sceny|scen} — to limit. Usuń nieużywaną scenę, żeby dodać nową.”
- AC6.3 The new row has `owner_party_id` = the caller, is unpublished, has no media and has `blocked_at` NULL.
- AC6.4 A concurrent second create at limit − 1 gets 409, never a count above the limit. This is pinned by a two-session test.

**R7. Read and update** — `GET /api/scenes/{id}` → 200 `MySceneResponse`; `PUT /api/scenes/{id}` with `UpdateSceneRequest {name, category, organizer_role, layout, background_fit, dark: StrictBool, updated_at}` (`extra="forbid"`) → 200 `MySceneResponse`
- AC7.1 A missing, system or foreign id returns 404 „Nie znaleziono sceny.” on every `/api/scenes/{id}` route.
- AC7.2 PUT validates as the admin PUT does (minus `sort_order`/`is_published`; sending either is a 400). The text check runs before the lock, with the stored values as `current`, so unchanged texts are not re-checked.
- AC7.3 Under lock (`FOR NO KEY UPDATE`, owner-filtered):
  - a blocked scene → 409 „Ta scena jest zablokowana przez administratora.”;
  - a stale `updated_at` → 409 „Ktoś inny zmienił tę scenę. Odśwież stronę.”

  The blocked check comes before the token compare.
- AC7.4 Editing a scene changes every group and term that uses it with no copying: the next group/term/search read shows the new layout and name.

**R8. Images** — `POST /api/scenes/{id}/background`, `POST /api/scenes/{id}/avatar` (multipart `file`), `DELETE /api/scenes/{id}/avatar` → 200 `MySceneResponse`
- AC8.1 These routes reuse `service._set_media` / `clear_avatar` with the owner scope. Behaviour is unchanged:
  - files go to `scenes/{id}/{slot}/{uuid}` (w1600/w400) with no lock held;
  - a lock is taken only for the key swap;
  - the old prefix goes to the `OBJECTS_DELETE` outbox;
  - a new background resets `background_fit`;
  - new files are deleted on failure.
- AC8.2 A blocked scene answers 409 (AC7.3 message). With storage off, the answer is 409 „Dodawanie zdjęć jest chwilowo niedostępne”. Image and size errors keep the existing `images.process_upload` 400s. Bodies over 15 MB are rejected as today.
- AC8.3 Clearing the avatar is idempotent for an active scene. The owner-scoped load checks `blocked_at` before the idempotent shortcut, so `DELETE …/avatar` on a blocked scene is always a 409, with or without an avatar.

**R9. Delete with detach** — `DELETE /api/scenes/{id}` → 204
- AC9.1 The scene is loaded owner-filtered (404 otherwise). Then, inside `mapped_transaction_conflicts`, in this fixed lock order:
  1. `SELECT id FROM groups WHERE scene_template_id = :id ORDER BY id FOR NO KEY UPDATE`;
  2. `SELECT id FROM terms WHERE scene_template_id = :id ORDER BY id FOR NO KEY UPDATE` (through Core refs in `scenes/infrastructure/groups_acl.py`);
  3. the template `FOR UPDATE`, owner-filtered (gone → 404);
  4. one `OBJECTS_DELETE` outbox row stages the background and avatar renditions (`rendition_keys` of each non-null prefix);
  5. `DELETE`.

  Saves lock their own group/term row first and the template second (AC12.5), so the delete never holds the template while waiting for a row a save already holds. A save that assigns the scene after step 1 meets the delete at the template lock: its `check_assignable` `FOR SHARE` waits, then finds no row → 400 (AC9.4).
- AC9.2 Groups and terms that used the scene get `scene_template_id = NULL` through the FK. A term then renders its group's scene, and a group renders the admin default.
- AC9.3 A blocked scene can be deleted.
- AC9.4 A stale form that later saves the deleted id gets the R12 400, never a 500.

**R10. Text check on scene texts**
- AC10.1 `app/moderation/text_guard.py` gains `TextField.SCENE_NAME` („Nazwa sceny narusza zasady społeczności. Zmień ją i spróbuj ponownie.”) and `TextField.SCENE_ORGANIZER_ROLE` („Rola organizatora narusza zasady społeczności. Zmień ją i spróbuj ponownie.”).
- AC10.2 User create and update run `check_text` on the name and, when set, on the role, plus `ensure_no_contact_info(name, role)`. They are reached through a new `app/scenes/infrastructure/moderation_acl.py`. The admin routes are unchanged.

### C. System-only paths

**R11. Admin, public and settings paths ignore user scenes**
- AC11.1 Admin `list_templates`, `get_template`, `update_template`, `set_background`, `set_avatar` and `clear_avatar` use the system scope (`owner_party_id IS NULL`). A user scene id answers 404 „Nie znaleziono szablonu sceny.”
- AC11.2 `GET /api/public/scene-templates` lists only `owner_party_id IS NULL AND is_published`.
- AC11.3 `app/settings/infrastructure/scenes_acl.py::lock_published` (calling `app/scenes/queries.py::lock_published`) accepts only `owner_party_id IS NULL AND is_published`. A user scene as `default_scene_template_id` is a 400 „Domyślna scena musi być opublikowanym szablonem.”

### D. Assignability and rendering

**R12. Owner-aware assignability**
- AC12.1 `queries.published_or_current` becomes `assignable(db, template_id, caller_party_id, current_id)`. It locks the template `FOR SHARE` and passes when the template is `(owner IS NULL AND is_published) OR (owner_party_id = caller AND blocked_at IS NULL) OR id = current_id`.
- AC12.2 `groups/infrastructure/scenes_acl.check_assignable(db, template_id, caller_party_id, current_id)` is called by `circles.update_group` and `terms.update_term` (with the row's current id) after their row lock. `terms.create_term` calls it with current `None`; there is no row yet, so only the template `FOR SHARE` applies. On failure it raises 400 „Wybierz scenę systemową albo jedną ze swoich scen.”
- AC12.3 A co-organizer can save a group whose current scene is another organizer's own scene (current-id exception), and can replace it. Assigning that scene to another group or term is a 400.
- AC12.4 A blocked own scene cannot be newly assigned (400). A row already pointing at it may keep it on save.
- AC12.5 The write transactions of `update_group`, `update_term` and `create_term` run inside `mapped_transaction_conflicts`, so a `40P01`/`40001` is a 409, never a 500. Their lock order stays: own group/term row first, template `FOR SHARE` second; `create_term` takes only the template. A two-session test (delete holding the referencing-row locks vs a concurrent group save of the same scene) ends in 204 + 400/409/200, never a 500.

**R13. Blocked scenes fall through in rendering**
- AC13.1 `queries.effective_template_id(*candidates)` wraps each assigned candidate in a correlated scalar subquery over a dedicated alias of `scene_templates`: `(SELECT st.id FROM scene_templates st WHERE st.id = <candidate> AND st.blocked_at IS NULL)`. The admin default subquery stays last and unwrapped. A blocked term scene therefore shows the group scene, and a blocked group scene shows the admin default.
- AC13.2 The alias never auto-correlates with the outer joined `SceneTemplate`. Pinned by a compile test and the fall-through tests.
- AC13.3 Statement counts are unchanged:
  - search ≤ 7 per mode;
  - `LAYOUT_BUDGETS` {LINKS 6, CLASSIC 14, SCHEDULE 13, EXCHANGE 14} and `GROUP_TERMS_BUDGET` 5;
  - `test_term_scenes` counts.

**R14. Embedded scene shape**
- AC14.1 `SceneResponse` = phase-1 fields (`id`, `name`, `category` non-null; `organizer_role`, `layout`, `background`, `background_fit`, `avatar`, `dark`, `is_published`) plus `is_user_scene: bool` (`owner_party_id IS NOT NULL`, selected through `scene_columns` as `scene_is_user_scene`). `background_dim` and `customized` are removed. No owner id or name is exposed on group, term, search or public reads.
- AC14.2 `scene_response_from_row` returns to the phase-1 form (`None` when `scene_id` is NULL). Search and organization-page tiles use `scene_avatar(storage, avatar_key, background_key, fit)` from `scene_columns` only.

### E. Admin

**R15. Admin user-scenes API**
- AC15.1 `GET /api/admin/user-scenes?blocked=&page=&size=` → 200 `AdminUserScenePage {items, total, page, size, counts: {all, active, blocked}}`. `blocked` absent means all, `true` blocked only, `false` active only. Ordered by `created_at DESC`, paged via `app/core/pagination.py`.
- AC15.2 Item `AdminUserSceneResponse {id, name, organizer_role, owner_party_id, owner_name, avatar: SceneAvatarResponse | null, usage: {groups, terms}, blocked, created_at}`. Owner names come from one batched lookup through `app/scenes/infrastructure/users_acl.py`. The whole read is a constant number of statements.
- AC15.3 `PUT /api/admin/user-scenes/{id}/blocked` with `{blocked: StrictBool}` → 200 `AdminUserSceneResponse`. It sets `blocked_at = utcnow()` or NULL under `FOR NO KEY UPDATE` and is idempotent. A system or missing id → 404. The ORM update bumps `updated_at`, so an open owner editor then gets the blocked 409.

**R16. Admin user-scenes page** `/admin/user-scenes` (English, Chakra, modelled on `PhotoModerationPage`)
- AC16.1 Contents:
  - heading „User scenes” and the line „Scenes created by users. Images are not moderated automatically — block a scene to hide it everywhere.”;
  - filter buttons „All (n)”, „Active (n)” and „Blocked (n)” with `aria-pressed`;
  - an `AdminTable` with the columns thumbnail (`SceneAvatar`), Scene (name plus „Rola: {role}” when set), Owner, Used in („2 groups, 1 term” / „—”), Created (`YYYY-MM-DD`), Status badge (Active/Blocked) and an action column;
  - `Pagination`.
- AC16.2 „Block” opens the Chakra `ConfirmDialog` titled „Block this scene?” with the body „„{name}” by {owner} is used in {usage}. They will show the group or default scene instead. The owner sees it as blocked and cannot assign it.” (with zero usage: „„{name}” by {owner} is not used anywhere. The owner sees it as blocked and cannot assign it.”) and the buttons Cancel/Block. „Unblock” applies at once.
- AC16.3 The nav entry „User scenes” comes after „Settings” in `Sidebar.tsx` and `MobileDrawer.tsx` (admin only). The route file is `app/admin/(shell)/user-scenes/page.tsx`.

**R17. Admin settings limit**
- AC17.1 `AppSettingsResponse` gains `max_user_scenes`. `AppSettingsUpdateRequest` gains a required `max_user_scenes: StrictInt`. The service validates 0–100 with the Polish 400s „Limit scen na użytkownika musi być liczbą całkowitą ≥ 0.” and „… ≤ 100.”. It goes through the same `updated_at` compare as today (409 on a stale token).
- AC17.2 `/admin/settings` shows the field „Limit scen na użytkownika” after the meeting-avatar block, styled like the featured-items field. It follows the integer-input standard (`type="text" inputMode="numeric" pattern="[0-9]*"`, a shared parser `parseMaxUserScenes` in `settingsForm.ts`, an inline `role="alert"` error, submit disabled while invalid). The help text reads „Ile własnych scen może utworzyć jeden użytkownik (0–100). Obniżenie limitu zostawia istniejące sceny; użytkownicy powyżej limitu nie dodadzą nowych.”
- AC17.3 Lowering the limit keeps existing scenes. Users at or above it get the R6 409 and see the limit state on `/scenes`.
- AC17.4 The default-scene help text says that only system scenes can be the default, and the default picker lists only the public (system) list (the phase-2 `SettingsPage:232` change is reverted).

### F. Frontend library

**R18. `/scenes` page** (`features/scenes/SceneLibraryView.tsx`, modelled on `PlacesView`)
- AC18.1 Header: the back link „‹ Konto” to `/account`, the `h1` „Sceny” and the intro „Twoje sceny możesz wybrać w każdej swojej grupie i terminie.”
- AC18.2 „Moje sceny” section:
  - an `h2` with the counter „{n} z {max}”;
  - a tile grid whose first tile is „＋ Nowa scena” (a `Link` to `/scenes/new`);
  - one tile per own scene: a 4:5 `SceneAvatar`, the bold name, the meta (`seatCountLabel(seats)` plus „ + reszta {rest}” when rest > 0) and the usage tag;
  - each tile links to `/scenes/<id>`.
- AC18.3 Usage tag: „Używana: {g} {grupa|grupy|grup}, {t} {termin|terminy|terminów}”, with a zero part omitted, or „Nieużywana”. A blocked tile is greyed and carries the tag „Zablokowana przez administratora”.
- AC18.4 Empty state (0 own scenes, limit > 0): an info box „Nie masz jeszcze własnej sceny. Ułóż miejsca, dodaj tło i używaj jej w swoich grupach.” and the primary button „＋ Nowa scena”.
- AC18.5 Limit state (count ≥ max): a warn box with the R6 message (count-based; the limit-0 text when max is 0), and „＋ Nowa scena” rendered `aria-disabled="true"` with `aria-describedby` on the warning and a handler guard.
- AC18.6 „Systemowe” section:
  - the `h2` „Systemowe”;
  - the line „Sceny przygotowane przez administratora. Możesz je wybrać w grupie.”;
  - category sub-headings in `SCENE_CATEGORY_LABELS` order;
  - read-only tiles (avatar, name, seat label) from `useSceneTemplates`.
- AC18.7 Loading and error states use the panel's existing patterns. A load error shows the `extractProblemMessage` text.

**R19. Editor host page `/scenes/new` and `/scenes/<id>`** (`features/scenes/SceneEditorPage.tsx`, one component; `scenes/new/page.tsx` and `scenes/[id]/page.tsx` are thin route files)
- AC19.1 Top bar:
  - „‹ Sceny” (a `Link` to `/scenes`);
  - the bold scene name (from `useMyScene(id)`; „Nowa scena” until an id is known);
  - a save-status `role="status"` showing „Zapisywanie…” while saving, „Nie zapisano” on error, and „Zapisano” after the first saving → idle transition (as in `SceneEditorModal`);
  - „Usuń scenę”, a danger small button, `aria-disabled` while there is no id or while saving.
- AC19.2 Below the bar a full-height `PluginFrame` for the first `scene.editor` extension point is rendered with `contextType=SCENE_EDITOR`, the path `{point.path}/new` or `{point.path}/{id}`, and the title „Kreator sceny”. The page owns exactly one `usePluginMessageHandler`, and no `PluginHost` exists in the panel.
- AC19.3 `usePluginMessageHandler` forwards `onRouteChange` (next to `onSaveState`). When the page's plugin reports `/mine/<uuid>`, the host calls `replaceAddress('/scenes/<uuid>')` and uses that id. The frame keeps its first `src`, so it does not reload.
- AC19.3a The iframe stays mounted across that adoption. The frame `path` is computed once from the initial route (`/mine/new` stays `/mine/new`) and kept in a ref. `resolveSceneEditorView()` (`sceneEditorViewState.ts`) returns `editor` for a page opened at `/scenes/new` (no id yet), and for an id adopted from the plugin while `useMyScene(id)` is pending, refetching or erroring transiently. Only a loaded `blocked: true` → `blocked`, or a 404 → `notFound`, may leave `editor` once it is shown. A page opened directly at `/scenes/<id>` shows `loading` until the first load. The `PluginFrame` is therefore never unmounted and remounted after `/scenes/new`, so `/mine/new` runs once and creates a single draft.
- AC19.4 `useNavigationGuard(() => saveState !== "idle")` blocks leaving while a save is running or failed. Leaving the document is blocked too. The page shows `UnsavedChangesDialog` with „Zapis zmian w kreatorze jeszcze trwa albo się nie udał. Wyjście może je utracić.”
- AC19.5 On every saving → idle transition the host invalidates the `my-scenes` prefix (so the top bar name refreshes). On unmount it calls `invalidateSceneQueries` (all scene-bearing prefixes plus a silent panel `load`).
- AC19.6 „Usuń scenę” refetches `useMyScene(id)` and opens `ConfirmDeleteDialog` (`tone` danger) with the title „Usunąć scenę?”, the buttons „Anuluj” / „Usuń scenę”, and one of these bodies:
  - groups and terms: „Scena „{name}” jest używana w {g} {grupie|grupach} i {t} {terminie|terminach}. Po usunięciu pokażą one scenę grupy albo scenę domyślną.”;
  - only one kind: „… jest używana w {g} {grupie|grupach}. Po usunięciu …”;
  - unused: „Scena „{name}” nie jest nigdzie używana. Usunięcie jest nieodwracalne.”

  An error stays inline in the dialog. Confirm runs this order:
  1. `DELETE /api/scenes/{id}`;
  2. on success, the page marks itself deleted (disabling `useMyScene`) and calls `queryClient.removeQueries({ queryKey: [MY_SCENES_KEY, id], exact: true })`, so the deleted scene is never refetched and the 404/not-found view never renders;
  3. navigate with `replace` to `/scenes`;
  4. then `invalidateSceneQueries` (not awaited before the navigation). The unmount invalidation of AC19.5 is skipped after a delete.
- AC19.7 A scene that is `blocked` at load renders no iframe. Instead it shows a card with the tag „Zablokowana przez administratora” and „Ta scena nie jest pokazywana w grupach i terminach — w jej miejscu wyświetla się scena domyślna. Nie możesz jej wybrać w nowej grupie. Możesz ją usunąć.”, and the top-bar delete stays available.
- AC19.8 A 404 from `GET /api/scenes/{id}` renders the panel not-found state through the routing facade's `notFound`. Without a `scene.editor` point, the page shows „Kreator scen jest chwilowo niedostępny.”
- AC19.9 `PanelSection` (`features/panel/AppPage.tsx`) renders `/scenes/new` and `/scenes/:id` unpadded and full-height, like the chat thread. `/scenes` keeps the padded scroller.

**R20. Hooks and API**
- AC20.1 `api/scenes.ts` gains:
  - types `MySceneResponse`, `MySceneListResponse`, `SceneUsage`, `AdminUserSceneResponse`, `AdminUserScenePage`;
  - calls `getMyScenes`, `getMyScene`, `deleteMyScene`, `getAdminUserScenes(blocked, page)`, `setUserSceneBlocked(id, blocked)`.

  The organizer calls and `SceneTarget` are removed. `SceneResponse` matches R14.
- AC20.2 `hooks/myScenesKey.ts` (a leaf, `MY_SCENES_KEY = "my-scenes"`) is used by:
  - `hooks/useMyScenes.ts` (list, `remove` mutation awaiting invalidation);
  - `hooks/useMyScene.ts` (`[MY_SCENES_KEY, id]`, enabled with an id);
  - `invalidateSceneQueries` (prefixes `MY_SCENES_KEY`, `TERM_KEY`, `GROUP_ACCESS_KEY`, `GROUP_TERMS_KEY`, `ORGANIZATION_GROUP_TERMS_KEY`, `ORGANIZATION_LAYOUT_KEY` from `hooks/useOrganizationLayout.ts`, `GROUP_KEY`, `SEARCH_KEY`).

  `hooks/useAdminUserScenes.ts` reads the admin list and `setBlocked` invalidates its own prefix.
- AC20.3 The Polish plural and usage strings live in a `features/scenes/sceneUsage.ts` module shared by the list, editor and picker. The standard forbids helpers in `.tsx` files.

### G. Picker

**R21. `ScenePicker` with „Moje sceny” and „Systemowe”**
- AC21.1 Order:
  1. the first option (unchanged copy: group „Domyślna scena ({name})” / „Bez sceny”; term „Jak w grupie (…)”);
  2. the category heading „Moje sceny” with the caller's non-blocked scenes from `useMyScenes`;
  3. the link „＋ Utwórz własną scenę”;
  4. headings „Systemowe · {kategoria}” per category with published system scenes.

  The group title stays „Scena spotkań” and the term title „Wygląd spotkania”.
- AC21.2 The link is a plain `Link` to `/scenes/new` (owner decision 2026-12-01). It has no unsaved-changes dialog, no guard and no automatic return. The mockup's „Odrzucić zmiany?” dialog is intentionally not built (see Visual Design).
- AC21.2a The form draft survives the round trip. After following the link, creating a scene and coming back (browser back, or reopening the form), the form shows the values entered before the link was followed, and the new scene appears in „Moje sceny”, ready to pick. The drafts are:
  - group edit: `editGroupForm`/`editingGroupId`;
  - term edit: `termEdit`;
  - add term: `termDraft`;
  - first-term stepper: `firstTermDraft`.

  All live in `AppDataContext`. Following the link must not clear the draft and must not trigger the `leaving` cleanup that drops a draft on save or cancel. If any of the four forms drops its draft on unmount today, it is changed to keep it until save or cancel.
- AC21.3 A current value that is the caller's own blocked scene shows in „Moje sceny” greyed with the tag „Zablokowana przez administratora”, selectable only while it is the value.
- AC21.4 A current value that is in neither list (a co-organizer's foreign scene) shows as a selected option at the top of „Moje sceny”, built from `saved.scene`, with the tag „Scena innego organizatora” and the note „Możesz ją zostawić albo wybrać inną. Nie możesz jej edytować ani użyć w innych grupach.” This applies when `saved.scene.id === saved.scene_template_id` and `is_user_scene`. A non-user unpublished template keeps the phase-1 „niedostępny – wycofany przez admina” badge. When the resolved scene differs (blocked foreign), the option reads „Scena niedostępna” without an avatar.
- AC21.5 DOM and keyboard: the picker renders two `role="radiogroup"` containers that share one selected value:
  - (1) the first option plus „Moje sceny”;
  - (2) „Systemowe”, with its category sub-headings as non-interactive text.

  The link sits between them, outside both radiogroups. Each radiogroup is labelled (`aria-labelledby`) by the picker title plus its section heading, and keeps its own roving tabindex. Its tab stop is the checked option, or its first option when the value is in the other group. Tab order: group 1 → link → group 2. Exactly one option is `aria-checked="true"` across both. The first-option behaviour is unchanged.
- AC21.6 Callers render only the picker. The phase-2 `GroupSceneSection`, `TermSceneSection` and `ScenePick` are removed from `GroupEditView`, `GroupFormFields`, `TermEditForm`, `termDraft` and `AppDataContext` (the files phase 2 changed). `AddTermView` and `FirstTermStepperOrganizer` are verify-only: they keep rendering `ScenePicker` and need no edit beyond AC21.2a if their drafts already persist.

### H. Plugin (`plugins/scenes`)

**R22. Own-scene mode**
- AC22.1 Routes: `/` and `/templates/:id` (admin, unchanged), `/mine/new` and `/mine/:id`. `/customize` and `CustomizePage` are removed.
- AC22.2 `/mine/new`:
  - reports `saveState("saving")`;
  - POSTs `/api/scenes` once with `{name: "Nowa scena", category: "BASIC", layout: defaultLayout()}`, guarded by a ref against the StrictMode double effect;
  - on success, `navigate('/mine/<id>', {replace: true})`;
  - a 409 shows the server message in `role="alert"` with no retry and reports `idle`;
  - another error shows `MESSAGES.createFailed` own-mode text „Nie udało się utworzyć sceny.” with „Spróbuj ponownie”.
- AC22.3 `/mine/:id` is `TemplateEditPage` parameterised by a mode object (loader, adapter, visible fields). Own mode:
  - no back link or `h1` (the host shows them);
  - keeps the inline „Ponów”/„Odśwież” and the status message only on error or conflict;
  - hides „Kolejność” and „Opublikowany”;
  - groups the editor into „Dane sceny” (Nazwa, Kategoria, Rola organizatora, hint „Nazwa i rola są sprawdzane jak inne teksty w aplikacji.”), „Układ” (`SceneEditor`), „Tło” (`BackgroundSection` with „Zmień tło”/„Wgraj tło”, `FitControls` „Powiększenie”, hint „JPG, PNG lub WebP, do 15 MB.”, „Ciemne tło” switch) and „Awatar sceny” (`AvatarSection` „Wgraj awatar”/„Użyj tła sceny”);
  - on a phone, the tabs „Układ”, „Tło”, „Awatar”, „Dane” (the `section-tabs`/`tab-hidden` pattern moved from `CustomizePage`).
- AC22.4 `domain.ts`:
  - gains the `OwnScene` type (`MySceneResponse`), `getOwnScene`, `createOwnScene` and `ownSceneAutosave(id)` (`SceneAutosaveAdapter`: PUT `/api/scenes/{id}`, upload POST `/api/scenes/{id}/{slot}`, clear DELETE `/api/scenes/{id}/avatar`, `tokenOf` = `updated_at`, `afterMedia` resetting the fit after a new background);
  - loses the organizer types and functions (`OwnerMedia`, `OrganizerScene`, `OwnerSceneValue`, `OwnerClearSlot`, `ModerationStatus`, `getOwnerScene`, `putOwnerScene`, `uploadOwnerSceneImage`, `clearOwnerSceneImage`, `restoreOwnerScene`, `ownerSceneAutosave`, `OwnerSceneTemplate`, `MESSAGES.sceneLoadFailed`).
- AC22.5 `useSceneAutosave` is unchanged (a PUT 409 → conflict with the server message, so the blocked 409 shows „Ta scena jest zablokowana przez administratora.” and „Odśwież”). Loading a scene with `blocked: true` in own mode shows that message and no editor.
- AC22.6 `manifest.json` `scene.editor`: `{"type": "scene.editor", "label": "Scena", "path": "/mine", "priority": 50}`. `menu.main` is unchanged.
- AC22.7 These lose the dim, the seat pads and the moderation-status handling:
  - `Stage.tsx`, `SceneEditor.tsx`, `BackgroundSection.tsx`;
  - `AvatarSection.tsx` (`ModerationTag`, the `status` prop, the „Odrzucone”/„W weryfikacji” copy);
  - `styles.css` (the dim, moderation and media-status rules; `section-tabs`/`tab-hidden` are kept).

  The `vite.config.ts` comment loses its `sceneCopy.ts` mention. `FitControls` is kept.

### I. Navigation and routing plumbing

**R23. Routes and registries**
- AC23.1 `routing/paths.ts`:
  - `View` gains `"scenes"`;
  - helpers `scenePath(id)` and `SCENE_NEW_PATH = "/scenes/new"`;
  - `"/scenes"` added to `PROTECTED_PREFIXES` (proxy login gate).
- AC23.2 `ACCOUNT_SUBVIEWS` gains `"scenes"`. `AccountView` gains the row „Moje sceny” → `viewPath("scenes")` after „Moje terminy”, with no meta.
- AC23.3 Reserved slug `scenes` is added on both stacks (`app/organizations/slugs.py`, `routing/reservedSlugs.ts`), with the parity test.
- AC23.4 Route files `app/(public)/(panel)/scenes/{page,loading,error,not-found}.tsx`, `scenes/new/page.tsx` and `scenes/[id]/page.tsx` follow the `places` pattern. `src/test/routeManifest.test.ts` is updated in all three lists:
  - PANEL gains `/scenes`, `/scenes/new` and `/scenes/[id]`;
  - ADMIN gains `/admin/user-scenes`;
  - the `View[]` path-helper list gains `"scenes"`.

  The `src/test/panelPages.ts` registry lists the panel routes.
- AC23.5 `PluginMessageHandler.UPLOAD_IMAGE_RULES` replaces the group/term rule with `^/api/scenes/{UUID}/(background|avatar)$` (15 MB, JPEG/PNG/WebP). The admin and events rules are unchanged.
- AC23.6 nginx: the `scene_uploads` zone (6 r/min, burst 6) is retargeted to `location ~ ^/api/scenes/[^/]+/(background|avatar)$` (rate limit, 429 envelope, `client_max_body_size 16m`) with no extra timeouts. The two `/api/(groups|terms)/…/scene` locations and their 120 s timeouts are removed. `nginx.Dockerfile` copies only `sceneLayout.ts` again.
- AC23.7 SDK context: `target`/`id` are removed from `plugins/sdk.ts`, `plugin-sdk/types.ts` and `plugin-sdk/context.ts`, so the context returns to its phase-1 shape. `scene.editor` stays in `ExtensionPointType` and the `PluginFrame` prefix map.

### J. Phase-2 removal

**R24. Remove every phase-2 customization artifact** (inventory: `analysis/codebase-analysis.md`, commit 514546b)
- AC24.1 **Backend, delete:**
  - `groups/application/scene.py`, `groups/router/scene.py`, `groups/infrastructure/media_acl.py`, `scenes/infrastructure/media_acl.py`;
  - migrations 0119/0120;
  - the tests `test_custom_scene_migrations`, `test_scene_media` (after moving `test_lockOwner_heldLock_partyReferencingInsertDoesNotWait_secondLockDoes` to `test_media_organization.py`), `test_scene_privacy` (after re-homing `customize_group`/`seed_scene_media` users: drop those cases from `test_organizer_page_queries`/`test_term_scenes`), `test_scene_resolution`, `test_scene_end_to_end`, `test_organizer_scene_api` and `test_scene_owner_rule`.
- AC24.2 **Backend, revert hunks:**
  - `scenes/queries.py` (`owner_scene_columns`, `term_owns_scene`, `_owner`, `_visible`, the owner chain in `scene_response_from_row`), `scenes/schemas.py`, `scenes/domain/layout.py` (`validate_dim`, `DIM_RANGE`, `DEFAULT_DIM`, `DIM_MESSAGE`);
  - groups `models.py` (`custom_*`, `scene_updated_at`, CHECKs), `schemas.py`, `visibility.py` (`own_scene_media_visible_to`), `public_view.py`, `repository.py`, `circles.py` (`_lock_template_change`), `terms.py` (`_reset_to_group_scene` and the media locks), `router/circles.py`, `router/terms.py`, `infrastructure/scenes_acl.py`;
  - `media/models.py` and `media/service.py` scene kinds, targets and paths, keeping `lock_owner`;
  - `media/__init__.py` re-exports: drop `SCENE_MEDIA_KINDS`, `SceneTarget`, `copy_scene_media`, `delete_scene_media` and `load_scene_media`. Keep `lock_owner`, plus `PROFILE_MEDIA_KINDS`/`UNSUPPORTED_KIND_MESSAGE` only if the users/organizations routers still import them after their revert;
  - `storage/service.py`: keep the timeouts, but reword the comment „(the scene copy-on-write)” to „(uploads that swap keys under a row lock)”;
  - `moderation/service.py` scene labels;
  - `users/router.py` and `organizations/router.py` (`PROFILE_MEDIA_KINDS` back to its phase-1 use);
  - `search/application/search.py`, `search/infrastructure/scenes_acl.py`, `pages/application/organization_page.py`, `pages/infrastructure/scenes_acl.py`;
  - `main.py` (the scene router);
  - `authorization_matrix.py` (row 85);
  - the test hunks in `test_authorization_matrix`, `test_media_moderation`, `test_media_migration`, `test_media_organization`, `test_search_scenes`, `test_term_scenes`, `test_organizer_page_queries`, the `SCENE_KEYS` sets in `test_group_scenes`/`test_scene_templates_api` (plus `ADMIN_KEYS` there, which gains `is_user_scene`) and `test_scene_layout`.
- AC24.3 **Backend, keep:**
  - `media/service.lock_owner`;
  - the bounded storage client timeouts in `storage/service.py` and `test_storage_client.py`;
  - `test_media_gates.py`;
  - `.gitignore` `*.dump`;
  - the root `package.json` `server` script.
- AC24.4 **Frontend, delete:**
  - `SceneEditorModal.tsx`, `SceneCustomizeControls.tsx`, `CustomSceneSummary.tsx`, `customScene.ts`, `sceneCopy.ts`, `hooks/useOrganizerScene.ts`, `hooks/organizerSceneKey.ts`;
  - the tests `CustomSceneSummary.test`, `SceneEditorModal.test`, `sceneCopy.test`, `useOrganizerScene.test`, `pluginSdkContext.test`.
- AC24.5 **Frontend, revert hunks:**
  - `api/media.ts` scene kinds and `api/scenes.ts` organizer calls;
  - `SceneView.tsx` dim and pads;
  - `ScenePicker.tsx` custom option, summary and actions;
  - `GroupEditView`, `GroupFormFields`, `TermEditForm`, `termDraft`, `AppDataContext`;
  - `SettingsPage.tsx:232`;
  - `PhotoModerationCard.tsx`/`PhotosTab.tsx` scene labels;
  - the test hunks (`AppPage`, `GroupFormDescription`, `GroupVisualization`, `PhotoModerationCard`, `SceneView`, `ScenePicker`, `SettingsPage`, `TermEditForm`, `TermPage`, `fixtures/scenes.ts`, `ssrSafety`, `themeTokenUsage`).

  `GroupFormScene.test`/`TermEditFormScene.test` are rewritten for the library picker (see Testing).
- AC24.6 **Frontend, keep:**
  - the `ModalSheet` `size` variant, the `trapFocus` and `UnsavedChangesDialog` fixes;
  - `usePluginMessageHandler` `onSaveState`;
  - the exported `GROUP_KEY` reused by `useTermAttendees`;
  - `invalidateSceneQueries` (repurposed per AC20.2);
  - `PluginMessageHandler.test` (updated rules).
- AC24.7 **Plugin:**
  - delete `CustomizePage.tsx`, `test/CustomizePage.test.tsx` and `test/ownerScene.ts`;
  - revert the hunks listed in AC22.7 (`AvatarSection.tsx`, `styles.css`, `vite.config.ts`) and the `domain.ts` removals in AC22.4;
  - keep `FitControls`, `BackgroundSection` (simplified) and its test, and the `SceneAutosaveAdapter` with the PUT-only 409 rule.
- AC24.8 After removal, `grep` finds none of these in `src/` or `plugins/scenes/src`:
  - `custom_layout`, `scene_updated_at`, `owner_scene_columns`, `background_dim`, `SCENE_BACKGROUND`;
  - `SCENE_MEDIA_KINDS`, `SceneTarget`, `copy_scene_media`, `ModerationTag`, `ownerScene`;
  - `organizer-scene`, `/customize`, `sceneCopy`.

  Docs and `.maister/tasks` are exempt.

### K. Documentation

**R25. Docs updated in the same change**
- AC25.1 `architecture.md`:
  - replace the phase-2 text (lines ~142, 586, 593, 595, 599–615, 1129–1140) with the library: owner column, blocking, rows 85–87, the user API, detach FKs, `max_user_scenes`, the panel host and the 0119 runbook (R3);
  - list the extra `app/scenes/infrastructure/` ACLs (`users_acl`, `moderation_acl`, `party_acl`, `groups_acl` as Core table refs).
- AC25.2 `INDEX.md` architecture summary, root `CHANGELOG.md` Unreleased (replace the phase-2 entries with the library entry), `plugins/CLAUDE.md` (`scene.editor` = own-scene editor at `/mine`, no context fields), `docs/feature-sceny-grupy.md` §10–12.
- AC25.3 Standards from 14bdc5a:
  - `models.md` "Second Editor of a Row" is dropped (no code follows it any more);
  - `queries.md` "Scene Rows Select Both Column Sets" is rewritten to "every joining read selects `scene_columns(...)` via its ACL; the blocked fall-through is a correlated subquery inside `effective_template_id`, so budgets stay unchanged";
  - the party-lock examples add the scene-create cap lock;
  - the `components.md` shared-code list keeps only `sceneLayout.ts`;
  - the `data-fetching.md` leaf-module example becomes `hooks/myScenesKey.ts`;
  - the `error-handling.md` bounded-storage note drops "scene routes: 120 s";
  - the INDEX.md summaries are updated to match.

---

## Assumptions (open details resolved by this spec)
1. **„Usuń scenę” is in the host top bar** (mockup `.topbar .danger`), not in the plugin. The list page has no delete.
2. **`/scenes/new`:** the plugin route `/mine/new` creates the draft (POST once, ref-guarded) and replaces its route with `/mine/<id>`; the host mirrors that through `replaceAddress('/scenes/<id>')` without reloading the frame. The list tile „＋ Nowa scena” links to `/scenes/new`.
3. **Draft defaults:** name „Nowa scena”, category `BASIC`, `defaultLayout()` from `sceneLayout.ts`.
4. **Usage count:** live (not soft-deleted) groups plus all terms of live groups, past terms included.
5. **Admin route names:** `/api/admin/user-scenes` (list) and `PUT /api/admin/user-scenes/{id}/blocked {blocked}`. Page `/admin/user-scenes`, nav label „User scenes”.
6. **Block field:** a single `blocked_at` timestamp (no `blocked_by`, no reason, no notification).
7. **Limit:** 0–100, default 20. 0 disables creation (own text). Lowering it keeps existing scenes; only creation is refused. Blocked scenes count toward the limit.
8. **A blocked scene is read-only for its owner** (PUT/upload/clear → 409). It can be deleted, and `/scenes/<id>` shows the native blocked card instead of the editor.
9. **The admin settings field label stays Polish** („Limit scen na użytkownika”, as in the mockup and the existing Polish `/admin/settings` labels). Its help text is the Polish rendering of the mockup's English help.
10. **List order:** own scenes by name (case-insensitive), then creation. The admin list is newest first.
11. **Tiles show `SceneAvatar`.** The seat dots in the mockups stand for the scene image, not a new renderer.
12. **„Ciemne tło”** stays editable in the own editor („Tło” group) although the mockup does not show it, because `dark` drives contrast on every surface.
13. **AccountView row** „Moje sceny” has no count meta (no extra request on the account page).
14. **No picker guard** (owner decision 2026-12-01): the link navigates directly, and the `AppDataContext` drafts carry the form data across the round trip (AC21.2a).
15. **`is_published` is on the wire and always `false` for user scenes**, and `is_user_scene` distinguishes them. `sort_order` is not on the user shapes. The picker checks `is_user_scene` before showing the unpublished badge.
16. **nginx rate limit** also applies to `DELETE /api/scenes/{id}/avatar` (same location), as it did in phase 2.
17. **No startup check for an old-0119 DB** (AC3.4). The manual R3 step is the first planner step.
18. **Blocked wins over the idempotent avatar clear:** `DELETE …/avatar` on a blocked scene is always a 409 (AC8.3).
19. **The two partial scene-template indexes are built `CONCURRENTLY`** in an autocommit block, for consistency with the project's index standard, even though the tables are small today.

---

## Visual Design

Mockups in `analysis/design-context/` are binding inputs. The implementation-planner will attach `Visual References` to UI task groups. Fidelity: mid/high HTML mockups using the app tokens (primary `#1b8168`, ink, line, cream, Bricolage Grotesque / Figtree). The admin screens echo the Chakra admin shell.

| ID | Mockup | Requirements | Key elements |
|----|--------|--------------|--------------|
| `screen:scenes-library` | `analysis/design-context/mockups/moje-sceny-lista-scenes.html` | R18, R23.2 | Phone panel: „‹ Konto”, h1 „Sceny”, intro, „Moje sceny” + „3 z 20”, tile grid („＋ Nowa scena” first, own tiles with meta and usage tag, blocked greyed), „Systemowe” with category sub-headings; empty, limit-reached and blocked-details states |
| `screen:scene-editor-page` | `analysis/design-context/mockups/kreator-sceny-scenes-new-i-scenes-id.html` | R19, R22 | Host top bar (‹ Sceny, name, save dot plus „Zapisano”/„Zapisywanie…”, „Usuń scenę”), full-page iframe; desktop stage left, side groups Dane sceny / Układ / Tło / Awatar sceny; delete dialog with counts; phone tabs Układ/Tło/Awatar/Dane |
| `screen:scene-picker-sections` | `analysis/design-context/mockups/wyb-r-sceny-w-grupie-i-terminie-moje-systemowe.html` | R21, R12.3 | Group „Scena spotkań” and term „Wygląd spotkania”: first option, „Moje sceny”, „＋ Utwórz własną scenę”, „Systemowe · {kategoria}”; co-organizer foreign tile with the „Scena innego organizatora” tag and note. **Deviation:** the mockup's „Odrzucić zmiany?” dialog is not built (owner decision 2026-12-01; the drafts persist, AC21.2/AC21.2a), and the link sits between two radiogroups (AC21.5) |
| `screen:admin-user-scenes` | `analysis/design-context/mockups/admin-sceny-u-ytkownik-w-z-blokowaniem.html` | R15, R16 | Nav order Dashboard…Settings, User scenes; heading and description, filters with counts, table columns, Block/Unblock, block confirm |
| `screen:admin-settings-scene-limit` | `analysis/design-context/mockups/admin-ustawienie-limitu-scen.html` | R17 | „Limit scen na użytkownika” numeric field after Max featured items / Default scene / Meeting avatar; help text; Save |
| `component:scene-usage-tag` | `moje-sceny-lista-scenes.html` (`.tag.used`) | AC18.3, AC20.3 | „Używana: N grup, M termin” / „Nieużywana” (grey) |
| `component:scene-blocked-tag` | `moje-sceny-lista-scenes.html` (`.tile.blocked`, `.tag.block`) | AC18.3, AC19.7, AC21.3 | „Zablokowana przez administratora” tag and greyed tile |

Deviation from the mockups: only the picker's „Odrzucić zmiany?” dialog (`screen:scene-picker-sections`) is dropped, by owner decision. All other copy and layout is followed.

Layout notes: the tiles are 4:5, 2-up on a phone with a 16 px gutter. The editor host has no panel padding and takes the full height. Admin pages follow `PhotoModerationPage` spacing.

---

## Reusable Components

### Existing Code to Leverage
| Need | Reuse | Path |
|------|-------|------|
| Scene row, validation, uploads, token | `SceneTemplate`, `rules.validate_*`, `service._set_media`/`clear_avatar`/`_lock` pattern, `SceneTemplateChangedException`, `mapped_transaction_conflicts`, outbox `OBJECTS_DELETE` | `src/backend/app/scenes/{models,service}.py`, `app/scenes/domain/layout.py` |
| Resolution and response builders | `effective_template_id`, `scene_columns`, `scene_response`, `scene_avatar`, `rendition_keys` | `src/backend/app/scenes/queries.py` |
| Settings Core ref | `default_template_id_subquery` table ref, extended with `max_user_scenes` | `src/backend/app/scenes/infrastructure/settings_acl.py` |
| Caller profile | `get_profile_by_principal` wrapped like `wants/infrastructure/users_acl.get_caller_profile` | `src/backend/app/wants/infrastructure/users_acl.py` |
| Display names batch | pattern of `points/infrastructure/users_acl.display_names` | `src/backend/app/points/infrastructure/users_acl.py` |
| Party cap lock | `select(Party.id)….with_for_update(key_share=True)` as `media/service.lock_owner` | `src/backend/app/media/service.py` |
| Text check | `check_text`, `TextField`, `ensure_no_contact_info` (via ACL like `wants/infrastructure/moderation_acl.py`) | `src/backend/app/moderation/text_guard.py`, `rules.py` |
| Cap pattern | `_ensure_below_cap` | `src/backend/app/wants/application/writes.py` |
| Settings PUT token flow | `update_settings`, `_validate`, `AppSettingsChangedException` | `src/backend/app/settings/service.py` |
| Admin paging | `Page[T]`, `PageParams` | `src/backend/app/core/pagination.py` |
| Personal list page | `PlacesView` (header, list, focus handling) | `src/frontend/src/features/places/PlacesView.tsx` |
| Tiles and labels | `SceneAvatar`, `seatCountLabel`, `SCENE_CATEGORY_LABELS`, `defaultLayout` | `src/frontend/src/features/scenes/{SceneAvatar.tsx,sceneLayout.ts}` |
| System list | `useSceneTemplates` | `src/frontend/src/hooks/useSceneTemplates.ts` |
| Plugin host plumbing | `SceneEditorModal` (save-state text, single listener), `PluginPageRoute` (guard, `routeOf` → `replaceAddress`), `PluginFrame`, `resolveExtensionPoints`, `usePlugins` | `src/frontend/src/features/scenes/SceneEditorModal.tsx` (model only), `features/admin/PluginPageRoute.tsx`, `plugins/slots/PluginFrame.tsx` |
| Dialogs and guard | `ConfirmDeleteDialog`, `UnsavedChangesDialog`, `useNavigationGuard`, Chakra `ConfirmDialog` | `components/shared/`, `features/editor/UnsavedChangesDialog.tsx`, `routing/navigation.tsx` |
| Invalidation | `invalidateSceneQueries` (repurposed) | `src/frontend/src/features/scenes/invalidateSceneQueries.ts` |
| Admin list page | `PhotoModerationPage`, `AdminTable`, `Pagination`, `EmptyState` | `features/admin/PhotoModerationPage.tsx`, `components/shared/AdminTable.tsx` |
| Settings field | `parseMaxFeaturedItems` pattern | `features/admin/settingsForm.ts`, `SettingsPage.tsx` |
| Full-height panel exception | `PanelSection` thread exception | `features/panel/AppPage.tsx` |
| Plugin editor | `TemplateEditPage`, `SceneEditor`, `AvatarSection`, `BackgroundSection`, `FitControls`, `useSceneAutosave`, `SceneAutosaveAdapter`, the `CustomizePage` phone-tab pattern | `plugins/scenes/src/**` |
| Plural | `pluralPl` | `src/frontend/src/utils/plural.ts` |

### New Components Required
| New | Why reuse is not enough |
|-----|-------------------------|
| Migration `0119_user_scene_library.py` | New columns, FK actions and CHECKs. |
| `scenes/router.py` `user_router` + `admin_user_router` and service functions with owner/system scope | No owner-scoped or user-scene admin route exists. The existing admin service is extended through a scope parameter, not copied. |
| `scenes/infrastructure/{users_acl,moderation_acl,party_acl,groups_acl}.py` | The module boundary forbids importing users, moderation, party and groups outside `infrastructure/`. The `groups_acl` uses Core table refs for the usage counts and the delete's referencing-row locks (no import cycle with `app.groups`). |
| `SceneLibraryView.tsx`, `SceneEditorPage.tsx`, `sceneUsage.ts` | No library list or panel-page plugin host exists. The modal host is removed with phase 2. |
| `useMyScenes`, `useMyScene`, `myScenesKey.ts`, `useAdminUserScenes` | New endpoints (data-fetching standard). |
| `features/admin/UserScenesPage.tsx` | New admin list (Photos page is media-specific). |
| Plugin `/mine/new` page, own mode config, `ownSceneAutosave` | New API surface. The edit page itself is parameterised, not forked. |

---

## Technical Approach

- **Scope parameter, not duplication.** `service.py` `_load`/`_lock` take a scope: `SYSTEM` (`owner_party_id IS NULL`) or a caller party id. A mismatch raises a 404 with the scope's message. Admin routes pass `SYSTEM`. User routes pass the caller resolved by `users_acl.get_caller_profile(principal)` in the router. Response builders: `_admin_response` (admin) and a new `_my_response` (user, with `blocked`, `usage`).
- **Data flow, create:** the plugin `/mine/new` → `hostApp.request POST /api/scenes` → validation and text check → party lock → limit → insert → 201 → plugin route `/mine/<id>` → `RouteReporter` → host `onRouteChange` → `replaceAddress('/scenes/<id>')`.
- **Data flow, edit:** the plugin's autosave queue → PUT or upload through the host (the upload allowlist checks the path first) → the owner-scoped service → `saveState` messages → host status and guard → `my-scenes` invalidation on idle → full `invalidateSceneQueries` on unmount.
- **Data flow, render:** unchanged joins through each consumer ACL (`resolve_scene`/`group_scene` → `effective_template_id`), now with the blocked filter inside the COALESCE candidates.
- **Lock orders:**
  - create: party (`FOR NO KEY UPDATE`) → settings (plain read) → insert;
  - update, upload swap and clear: template `FOR NO KEY UPDATE`;
  - delete: referencing `groups` rows → referencing `terms` rows (each `ORDER BY id`, `FOR NO KEY UPDATE`) → template `FOR UPDATE` → FK `SET NULL` (rows already held) (AC9.1);
  - group/term save: own row (`FOR NO KEY UPDATE`) → template `FOR SHARE`, inside `mapped_transaction_conflicts` (AC12.5); term create: template `FOR SHARE` only;
  - admin template PUT: settings `FOR SHARE` → template (unchanged);
  - block: template `FOR NO KEY UPDATE`.
- **Module boundaries:** `_SCENES_IMPORTERS` is unchanged. `app.scenes` outside `infrastructure/` still imports only core/db/storage/outbox/scenes. The new ACLs import `app.users.service`, `app.moderation` and `app.party.models`, or use Core table refs. They never import `app.settings` or `app.groups` modules (the existing guard `test_scenesAcls_importingOwnSchemasOrSettings_none` stays green).
- **Frontend state:** `SceneEditorPage` derives `view.kind` (`loading | notFound | blocked | noEditor | editor`) in a pure `resolveSceneEditorView()` (`sceneEditorViewState.ts`, table-tested), per the components standard. The `editor` state is sticky for an adopted id while the query is pending or refetching (AC19.3a), and a deleted page never resolves to `notFound` (AC19.6).
- **Ordering of work** (for the planner):
  1. Dev-DB downgrade.
  2. Phase-2 removal back to a green baseline; run the budget tests.
  3. New 0119 and the model.
  4. Backend gates and the user API.
  5. Admin API.
  6. Frontend library, host and picker.
  7. Plugin.
  8. nginx and docs.

---

## Implementation Guidance

### Testing Approach
- Write 2–8 focused tests per implementation step group. Test verification runs only the new and changed tests for that group, not the entire suite. The budget suites listed below are re-run explicitly.
- **Committed rows are cleaned up (M5).** Any backend test that commits user scenes outside the rolled-back `db_session` deletes them in `finally`, together with the parties/groups/terms it committed, before restoring the alembic head. This covers the concurrent-create cap test, the delete-vs-save deadlock test and the migration refusal test. A leftover user scene would make the new 0119 guard refuse the downgrades in `test_scene_migrations.py` (0114/0116/0117), depending on test order. The cleanup deletes `scene_templates WHERE owner_party_id IS NOT NULL` created by the test, then `alembic upgrade head` plus `engine.dispose()`.
- Backend: `uv run --no-sync python -m pytest tests/<file>` from `src/backend`. Frontend: `npx vitest run <file>`. Plugin: `npx vitest run` in `plugins/scenes`.

**Backend, new files**
- `test_user_scene_migration.py`: downgrade-then-upgrade head (the concurrent indexes exist afterwards); the guarded downgrade refusal with a committed user scene (in `finally`: delete that scene, restore head, `engine.dispose()`); deleting a template nulls the groups/terms FKs; both CHECKs reject invalid rows.
- `test_user_scenes_api.py`: create 201 (owner, unpublished); list only mine with `usage` and `max_scenes` at a constant query count; foreign/system 404 on GET/PUT/DELETE; PUT token 409; PUT with `is_published` 400; text check 400 (monkeypatched `check_text`); limit 409, limit-0 text, and the concurrent-create cap.
- `test_user_scene_uploads.py` (modelled on `test_scene_template_uploads`): background/avatar upload, old prefix staged in the outbox, clear avatar idempotent when active, blocked 409 on upload and on clear (with and without an avatar), foreign 404.
- `test_user_scene_delete.py`: a term falls back to the group scene; a group falls back to the default; one outbox row with both prefixes; a blocked scene can be deleted; a stale group save of a deleted id is a 400; a two-session race (the delete holding the referencing-row locks vs a concurrent `update_group` assigning or keeping the same scene) ends without a 500, either 409 or 400 on the save, committed rows cleaned in `finally`.
- `test_user_scene_assignability.py`: own assignable on group, term create and term update; foreign 400; co-organizer keeps a current foreign scene and can replace it but not reuse it; blocked own 400 unless current; unpublished-system rule unchanged.
- `test_user_scene_blocking.py`: admin list filters, counts, usage and owner name at a constant query count; block/unblock idempotent; a system id 404; a blocked scene falls through on group GET, term GET, search tile and organization page; an owner editor's PUT then gets the blocked 409.

**Backend, changed**
- `test_scene_templates_api.py`: user scenes absent from the admin and public lists; admin GET/PUT/upload of a user scene is a 404; `SCENE_KEYS` gains `is_user_scene` and loses `background_dim`/`customized`.
- `test_app_settings_api.py`: `max_user_scenes` read/put/range 400s/token 409; a user scene as default is a 400.
- `test_authorization_matrix.py`: rows 85–87 in order right after row 84 (replacing the row-85 organizer tests); an `mcp:read`/`mcp:edit` token gets 403 on `/api/scenes` while a login token reaches 200/404.
- `test_group_scenes.py`: `SCENE_KEYS` updated (adds `is_user_scene`, drops `background_dim`/`customized`); `UNPUBLISHED_MESSAGE` becomes „Wybierz scenę systemową albo jedną ze swoich scen.”; adds an own-scene case.
- `test_scene_templates_api.py`: `ADMIN_KEYS` also gains `is_user_scene` (inherited through `_admin_response`).
- `test_module_boundaries.py`: unchanged allowlists still pass.
- The slug parity test includes `scenes`.
- `test_media_organization.py` receives the moved `lock_owner` pinning test.
- Budget suites run unchanged: `test_search_scenes`, `test_search_api`, `test_organizer_page_queries`, `test_term_scenes`.
- Scene key-set assertions exist only in `test_group_scenes` and `test_scene_templates_api` (above). `test_public_term`, `test_group_access`, `test_term_pricing`, `test_circles_router`, `test_group_description` and `test_organizer_page` assert no scene sub-keys and need no edit.

**Backend, deleted:** the seven phase-2 files in AC24.1.

**Frontend, new**
- `SceneLibraryView.test.tsx`: sections and counter, usage tag plurals, blocked tile, empty state, limit state with `aria-disabled`, Systemowe grouped by category.
- `SceneEditorPage.test.tsx`: frames `/mine/<id>` and `/mine/new`; the reported route mirrors through `replaceAddress`; exactly one `message` listener; guard while saving; delete confirm with counts → DELETE → `removeQueries` → `/scenes` (replace) with not-found never rendered and the deleted id never refetched; `/scenes/new` → reported `/mine/<id>` → the iframe element is the same node (not remounted) while `useMyScene` is pending, and the plugin path stays `/mine/new`; a blocked scene renders the card and no iframe; a 404 renders not-found.
- `sceneEditorViewState.test.ts` (`it.each`, including the rows „new + adopted id + pending → editor”, „adopted id + refetching → editor”, „adopted id + loaded blocked → blocked”, „direct id + pending → loading”, „deleted → no notFound”) and `sceneUsage.test.ts`.
- `UserScenesPage.test.tsx`: filters with counts, block confirm copy, unblock.

**Frontend, changed**
- `ScenePicker.test.tsx`: section order; two radiogroups with exactly one checked option and the link outside both (`closest('[role=radiogroup]')` is null); link to `/scenes/new` with no dialog; foreign current with tag and note; own blocked current; blocked own scenes hidden otherwise; an unpublished badge only for non-user scenes.
- `GroupFormScene.test`/`TermEditFormScene.test` rewritten (2–3 each): picking a „Moje sceny” tile sends its id; following the link leaves the `AppDataContext` draft intact (the values are still there after remounting the form, AC21.2a). Add-term and stepper draft survival is covered in `AddTermView`/`FirstTermStepperOrganizer` tests only if AC21.2a requires a change there.
- Forms embedding the picker mock `getMyScenes` in `../api/scenes`.
- `PluginMessageHandler.test`: the `/api/scenes/{uuid}/(background|avatar)` rule, group/term paths rejected.
- A `usePluginMessageHandler` test for `onRouteChange` forwarding.
- `SettingsPage.test`: the limit field parse/error/submit.
- `AccountView` row; `reservedSlugs`, `routeManifest` (PANEL, ADMIN `/admin/user-scenes` and the `View` list `"scenes"`), `panelPages`, `proxy.test` (`/scenes` protected); `AppPage.test` (full-height editor routes); `Sidebar`/`MobileDrawer` nav; `ssrSafety` unchanged.

**Frontend, deleted:** the tests in AC24.4.

**Plugin**
- `OwnSceneNewPage.test.tsx`: one POST under StrictMode; navigate replace; the 409 message.
- `TemplateEditPage` own-mode test: no Kolejność/Opublikowany; tabs on a phone; the blocked message.
- `useSceneAutosave.test` unchanged; `BackgroundSection.test` updated without status/dim; `SceneEditor.test` without dim.
- Delete `CustomizePage.test`.

### Standards Compliance
- `standards/backend/migrations.md`: explicit names, `SET LOCAL lock_timeout`, guarded downgrade with a named recovery, downgrade-then-upgrade test, refusal test restoring head.
- `standards/backend/models.md`: string enums, naive-UTC timestamps, cross-module references as plain FK ids, `updated_at` as the token.
- `standards/backend/queries.md`: party `FOR NO KEY UPDATE`; correlated subqueries keep statement budgets; `count_queries` constant.
- `standards/backend/security.md`: matrix rows with `require_any`; owner from the principal; 404 before 403; no mcp scopes on personal routes.
- `standards/backend/api.md`: storage-derived URLs built in the service layer, never `model_validate(orm)` in the router.
- `standards/global/error-handling.md`: `mapped_transaction_conflicts` maps 40P01/40001 to 409; bounded storage I/O (uploads put before locks).
- `standards/global/validation.md`: Polish 400s; the integer input pattern for the settings field.
- `standards/frontend/components.md`: thin route files, `resolve…View()` state, routing facade only, no helpers exported from `.tsx`, shared plugin code without imports.
- `standards/frontend/data-fetching.md`: hooks in `src/hooks`, prefix invalidation awaited, leaf key module.
- `standards/frontend/accessibility.md`: `ConfirmDeleteDialog` for Tailwind pages, `aria-disabled` plus `aria-describedby` for the limit, `useNavigationGuard`, open-sheet registration.
- `standards/testing/*`: flat test files, camelCase naming, 2–8 tests per feature, `renderWithRoute`, `createQueryWrapper`, typed fixtures.
- `standards/global/minimal-implementation.md`: no speculative fields (no `blocked_by`, no reason, no notification).

## Out of Scope
- Image moderation or AI scanning of user scene images, and `/admin/photos` entries for them.
- Sharing scenes between users, organization-owned scenes, admins editing user scenes, and promoting a user scene to a system one.
- Notifications on block or unblock, block reasons, and audit of who blocked.
- An automatic return from `/scenes/new` to the form that linked to it (drafts in `AppDataContext`).
- An account-deletion rule for `owner_party_id` (recorded as a future obligation).
- `mcp:*` access to `/api/scenes`.

## Success Criteria
- A logged-in user can create, edit (autosaved), reuse and delete own scenes. A deleted scene detaches with the documented fallback.
- System lists, the admin template editor and the settings default never show or accept a user scene. Every scope test passes.
- A blocked scene renders nowhere, cannot be newly assigned and is read-only for its owner. Unblocking restores it.
- The budget suites pass with unchanged numbers: search ≤ 7 per mode, `LAYOUT_BUDGETS`, `GROUP_TERMS_BUDGET`, and the term counts.
- Matrix order tests pass with rows 85–87. `mcp` tokens get 403 on `/api/scenes`.
- `grep` finds no phase-2 identifiers in code (AC24.8). The backend, frontend and plugin suites, `tsc`, `mypy` and `ruff` stay at the recorded baselines (mypy 15, ruff 64, 32 pre-existing vitest failures).
- The new 0119 downgrade/upgrade and the refusal tests pass. The runbook and dev-DB detection steps are documented.

---

## Audit resolution
Resolves `verification/spec-audit.md` (pass-with-concerns: 0 critical, 1 high, 5 medium, 11 low).

| Finding | Resolution |
|---------|------------|
| H1 | Owner decision 2026-12-01: no guard or dialog on the picker link (AC21.2). New AC21.2a: the `AppDataContext` drafts survive the round trip. The mockup deviation is noted in Visual Design. Key Decision and Assumption 14 updated. The form tests check draft survival instead of a guard. |
| M1 | AC9.1: delete locks the referencing groups, then terms (`ORDER BY id`, `FOR NO KEY UPDATE`), then the template `FOR UPDATE`, inside `mapped_transaction_conflicts`. New AC12.5: the group/term saves run inside `mapped_transaction_conflicts`. Lock orders in the Technical Approach. Two-session test in `test_user_scene_delete.py`. The risk note is corrected. |
| M2 | AC1.6 and AC2.1a: partial indexes `ix_groups_scene_template_id` and `ix_terms_scene_template_id` (`WHERE scene_template_id IS NOT NULL`), built `CONCURRENTLY` in an autocommit block and dropped first on downgrade. Budgets are unchanged (indexes add no statements). |
| M3 | AC19.6: DELETE → mark deleted plus `removeQueries([MY_SCENES_KEY, id])` → navigate (replace) to `/scenes` → `invalidateSceneQueries`. The unmount invalidation is skipped. Covered in `SceneEditorPage.test` and the view-state rows. |
| M4 | AC19.3a: the editor view is sticky for an adopted id while pending or refetching. The frame path is fixed at mount and the iframe is never remounted, so there is a single draft. Covered by `it.each` rows and the same-node iframe test. |
| M5 | Testing Approach: committed user scenes (and parties/groups/terms) are deleted in `finally` before restoring head. Applies to the cap, race and migration-refusal tests. |
| L1 | AC24.2 adds `media/__init__.py` re-exports and the `storage/service.py` comment. AC22.4 adds `OwnerSceneTemplate` and `MESSAGES.sceneLoadFailed`. AC22.7/AC24.7 add `AvatarSection.tsx`, `styles.css` and `vite.config.ts`. The AC24.8 grep is extended. |
| L2 | AC21.6 names only the files phase 2 touched. `AddTermView` and `FirstTermStepperOrganizer` are verify-only. |
| L3 | AC5.2 and Assumption 15: `is_published` is on the wire and always `false` for user scenes. The picker checks `is_user_scene` first. |
| L4 | AC11.3 names `app/settings/infrastructure/scenes_acl.py::lock_published` → `app/scenes/queries.py::lock_published`. |
| L5 | AC23.4: `routeManifest.test.ts` PANEL, ADMIN (`/admin/user-scenes`) and the `View` list (`"scenes"`). |
| L6 | Testing, backend changed: `test_group_scenes` `UNPUBLISHED_MESSAGE` updated. |
| L7 | Testing: the key-set work is limited to `test_group_scenes` `SCENE_KEYS` and `test_scene_templates_api` `SCENE_KEYS`/`ADMIN_KEYS`. The six phantom files are explicitly unchanged. |
| L8 | Decided against: no lifespan check (AC3.4, Assumption 17). R3 stays manual and first. |
| L9 | AC21.5: two radiogroups sharing one value, with the link between them outside both. Tested. |
| L10 | AC8.3 and Assumption 18: the blocked check comes before the idempotent shortcut, so avatar clear on a blocked scene is always a 409. |
| L11 | AC12.2: `create_term` takes only the template `FOR SHARE`. AC2.2/AC3.3: the recovery is a dump restore or SQL (stage `storage.objects_delete` outbox keys, then delete the user scenes), not the owner-only API. AC20.2: `ORGANIZATION_LAYOUT_KEY` added. |

