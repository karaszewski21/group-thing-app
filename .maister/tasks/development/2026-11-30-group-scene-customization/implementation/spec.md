# Specification: Group scenes, phase 2 (organizer scene customization)

## TL;DR
- The active organizer customizes the scene of a group or of one term: the seat layout, their own background (crop, dim 0–60 %) and their own scene avatar. They do it in a `scene.editor` modal that hosts the scenes plugin's new `/customize` page. Every change saves by itself.
- Groups and terms get `custom_layout`, `custom_background_fit`, `custom_background_dim` and a dedicated `scene_updated_at` token (migration 0119). Scene images go into `app/media` as `SCENE_BACKGROUND`/`SCENE_AVATAR` rows with a group or term target (migration 0120). They are approved at upload, and an admin can take them down later in `/admin/photos`.
- A single SQL rule in `app/scenes/queries.py` decides who owns the scene (the term, otherwise the group), then which layout, background, dim and avatar to show. It is folded into the existing SELECTs, so the statement budgets stay the same. In a PRIVATE group, only members and organizers see the own images.
- Organizer API: `GET`/`PUT /api/{groups|terms}/{id}/scene`, `POST`/`DELETE …/scene/background|avatar`, `DELETE …/scene/custom`. Matrix row 85 covers the PUT and DELETE routes. Revised after the spec audit: every finding is resolved (see Audit resolution).

## Key Decisions
- **The scene endpoints live in `app/groups`, not `app/scenes`.** The columns and the organizer rule (`holds_active_leadership`) belong to groups. `app/scenes` stays a leaf that holds the rules: the validators, the resolution SQL and the response builders.
- **Scene media go into `app/media`, with two nullable FKs `scene_group_id`/`scene_term_id` (RESTRICT) and a CHECK.** This gives the takedown, the `/admin/photos` list, `set_public`, the audit log and the outbox for free. `owner_party_id` is the group's party, so the existing owner lock serializes a group and all its terms.
- **Post-moderation.** Scene media are always inserted APPROVED with public files, whatever `moderation_image_enabled` says. The VPS B cron claims PENDING rows only, so it never sees them, and no AI scan runs. This replaces the PENDING flow in doc §10.2/§10.3 and acceptance criterion 17.
- **`scene_updated_at` is the editor's 409 token.** Organizer scene writes use Core `update()`, so they never bump the ORM `version_id_col` (`updated_at`). The group and term edit forms therefore get no spurious 409. The token is compared with `IS NOT DISTINCT FROM` (it may be NULL).
- **Who owns the scene.** A term owns its scene when it has its own `scene_template_id`, a `custom_layout`, or any scene media of its own. Otherwise the group owns it. A term's first scene write is a copy-on-write. It pins the effective template and copies the resolved layout, the group's fit and dim, and the group's APPROVED scene images as fresh files.
- **Template change** (PATCH group or term with a different `scene_template_id`) clears only `custom_layout` on the server, and the UI confirms first. Choosing **„Jak w grupie”** (PATCH term with `scene_template_id: null`) on a term that owns its scene is a full reset: template, custom columns, own images (deleted through the outbox) and token. **„Przywróć szablon”** (`DELETE …/scene/custom`) clears the custom columns and the own images, and a term keeps its pinned template.
- **PRIVATE gating** is one predicate, `groups_visible`-style: PUBLIC, or the viewer is in `group_ids_for(viewer)`. It applies in every groups read (GET group, the group list, group terms, GET term, PATCH/POST responses, the public term view). Search and the organization page need no gating: search shows a PRIVATE row only to its members, and the organization page lists PUBLIC groups only. The custom layout is never gated, only the images.
- **„Gotowe” is a host button, not a plugin message.** The binding mockup puts it in the sheet chrome next to the host's save status (on desktop in the header, on a phone at the bottom). Gotowe, ✕, the overlay, and Esc from host chrome all take the same guarded close path, which always invalidates the seven scene-bearing query prefixes (R11.7). The plugin sends no `done`, so the SDK `done` payload is not widened.
- **The plugin's organizer mode is a separate `/customize` page** built from `SceneEditor`, `Stage` and `AvatarSection`, plus a new `BackgroundSection`. `useSceneAutosave` gets an injected adapter. The admin page behaves exactly as before.
- **One plugin listener per page in the panel.** It lives inside the `scene.editor` modal (`usePluginMessageHandler` with `onSaveState`), so it exists only while the modal is open. The modal ignores `routeChange`, so the address bar is never rewritten.
- **Template-less scenes are allowed.** A scene whose owner has a `custom_layout` but no template at all (no group template and no admin default) renders with `SceneResponse.id/name/category = null`.
- **No takedown notification.** The organizer sees „Odrzucone” in the editor and in the customized summary, and the scene falls back to the template image.

- **The term edit draft follows the saved scene.** `TermEditForm` sends `scene_template_id` only after an explicit pick in the picker. This prevents a copy-on-write or restore in the modal from being undone (or a term being wiped) by a later „Zapisz” (audit C1).
- **Scene kinds are never accepted on the profile or organization media routes** (Polish 400 before any processing). `upload_media` also refuses a kind/target mismatch before any work (audit H3).

## Open Questions / Risks
- **No automated scan of scene images.** Rows inserted APPROVED never reach the cron. Admins see them only by browsing `/admin/photos` under the „All” or „Approved” status filters (there is no kind filter), labelled „Scene: <group name>” or „Scene: <group name> · term <date>”. This is an accepted risk, recorded in `architecture.md`.
- **A takedown reaches only the rejected row's own target (audit M5, accepted risk; option a).** Term copies made by copy-on-write are separate rows with the same `content_sha256`. They stay APPROVED until the admin rejects them too. Each copy is listed separately with its term label, and dedup is per target, so the same image can be re-uploaded on another term. **Owner decision (2026-12-01):** no cascade — a takedown does not reject the term copies; the admin rejects them separately (option b rejected).
- **PRIVATE own images are stored as public-read objects (audit L5, accepted risk).** Gating applies to API responses only. The URLs are unguessable (`media/{party}/{uuid}`), as for every other approved media file. Recorded in `architecture.md`.
- **Esc inside the plugin iframe does not close the editor (audit M1, accepted limitation).** Key events in the cross-document iframe never reach the host. Esc works from host chrome (header, Gotowe, ✕). Forwarding Esc would need a new SDK message, which this phase avoids.
- **Copy-on-write copies files under the group party lock.** That is up to 2 images × 2 renditions, once per term. This is accepted, as in `copy_media` during Organization founding. Copied files are deleted when the surrounding transaction fails (R5.13).
- **No image-only rollback past 0120.** An old image would fail to parse the new `media.kind` values in the moderation list. `downgrade 0118` is unguarded and lossy: every customization and scene image is lost, and the files go through the outbox.
- **Statement budgets on hot paths.** `effective_template_id` is now joined by correlated scalar subqueries and one correlated EXISTS (the term-owner rule). `test_search_scenes.py`, `test_search_api.py` (≤ 7 per mode), `LAYOUT_BUDGETS` and the `test_term_scenes.py` `count_queries` pins must stay unchanged.
- **External repo `../group-thing-ai`** needs no code change. After deploy, verify that the cron's `REQUIRED_PRIVILEGES` self-check still passes, since `media.kind` is widened and two columns are added.
- **The mockup shows the background file name („tlo-boisko.jpg”).** It is not stored. The section shows the local file name only right after an upload in that session, and „Własne tło” otherwise.
- **„W weryfikacji” (PENDING) never occurs with post-moderation.** It is kept in the status mapping because mockup `screen:term-edit-scene` shows it.

## Audit resolution
Resolves `verification/spec-audit.md` (critical 1, high 3, medium 6, low 9). The user decisions are unchanged.

| ID | Resolution in this spec |
|---|---|
| C1 | R11.6: the term draft holds `scenePick` (saved / template / group); the picker shows the refreshed saved value, and `scene_template_id` is sent only after an explicit pick. Regression test in Testing (plain „Zapisz” after customizing and after restore keeps the scene); AC 22 |
| H1 | R12.2: `plugin-sdk/context.ts` parses and validates `target`/`id`; the SDK bundle is rebuilt and shipped with web/nginx (R14.3); parser unit test |
| H2 | R11.7: `invalidateSceneQueries` with the exact prefixes `organizer-scene`, `term`, `groupAccess`, `groupTerms`, `organizationGroupTerms`, `group`, `search` plus `load({silent:true})`; `GROUP_KEY` exported; the modal test pins the list; AC 22 names them |
| H3 | R3.6/R3.9: kind/target guard in `upload_media` before any work; `PROFILE_MEDIA_KINDS` allowlist with a Polish 400 on `/api/people/me/media` and `/api/organizations/{id}/media`; one test per route |
| M1 | R12.5: Esc works from host chrome only (accepted limitation, Open Questions); focus sentinels keep Tab inside the sheet; iframe `title`; AC 22 adjusted |
| M2 | R3.6, R3.7, R5.13: `copy_scene_media` returns the copied keys, and every scene write deletes them after a failed transaction; duplicate-on-inheriting-term test |
| M3 | R5.9, R5.11, R13.4: DELETE background/avatar on an inheriting term does the copy-on-write and then removes that image; DELETE custom stays a no-op there and the editor hides restore while inheriting; tests |
| M4 | R6.1–R6.3: whenever the template id differs, party lock → row `FOR NO KEY UPDATE` → only then test and clear `custom_layout`; race test |
| M5 | Option (a): accepted risk in Open Questions and `architecture.md`; moderation labels name the target („Scene: <group>” / „… · term <date>”); AC 17 reworded; option (b) rejected by the owner (2026-12-01) |
| M6 | R4.4: `_scene()` sets `background_dim=0`, `customized=False`; Testing lists the existing tests and fixtures to update |
| L1 | R12.5: `UnsavedChangesDialog` `discardLabel` prop for „Zamknij mimo to” |
| L2 | Open Questions reworded: scene rows appear under the All/Approved status filters, there is no kind filter |
| L3 | R3.8 reworded: not `app.moderation.service` or `app.groups`; gate test gains `app.groups` |
| L4 | R13.1: manifest entry gets `"priority": 50` |
| L5 | Accepted risk in Open Questions and `architecture.md` (unguessable public-read URLs) |
| L6 | R11.2: per-variant group copy (title everywhere, intro edit-only); R10.3 names the term variant's first option; R11.5: target-specific restore body, reused by the plugin (R13.4) |
| L7 | R8.3: English admin labels „Scene background” / „Scene avatar”; owner labels in English |
| L8 | R7.3: names the authenticated endpoints through which a PRIVATE non-member meets the scene, and that the privacy tests cover them |
| L9 | R5.5: a profile-less principal gets 404; R3.7/R5.8/R5.10: no-storage behaviour; R5.8: `on_locked` re-checks deletion and the organizer under the lock, with a test |

No finding is left open. M5 option (b) was rejected by the owner (2026-12-01).

## Goal
Let the active organizer of a group make the group's scene, or one term's scene, their own (seat layout, background, avatar) without admin help. Their images must be visible at once to the people allowed to see them, and an admin must be able to take them down.

## User Stories
- As an **organizer**, I want to rearrange the seats, the number of people and the avatar size of my group's scene, so that it matches how we really sit.
- As an **organizer**, I want to upload a photo of our real meeting place, crop it and darken it, so that the term page and tiles look like our group.
- As an **organizer**, I want my own scene avatar on the tiles, and a one-click way back to the scene background.
- As an **organizer**, I want one special term (for example the Christmas meeting) to have its own scene, while the other terms keep following the group.
- As an **organizer**, I want to restore the template at any time, and to be warned before a template change replaces my seat layout.
- As a **member of a PRIVATE group**, I want to see our own scene images. As a **non-member**, I see only the template images of that group.
- As an **admin**, I want to see scene images in `/admin/photos` with the group name, and to take an inappropriate one down.

## Core Requirements

### R1. Migration `0119_custom_scene_columns` (schema; `src/backend/alembic/versions/`)
1. Verify that `0118` is still the head before creating the migration. Revision 0119 revises 0118.
2. Add the same four nullable columns to **`groups`** and **`terms`**, with no backfill:

   | Column | Type | Notes |
   |---|---|---|
   | `custom_layout` | JSONB | doc §4.1 format; NULL = the template's layout |
   | `custom_background_fit` | JSONB | `{zoom, x, y}` of the own background; NULL = `{1, 0, 0}` |
   | `custom_background_dim` | SmallInteger | 0–60; NULL is read as 30; `ck_groups_custom_background_dim_range` / `ck_terms_custom_background_dim_range` (`IS NULL OR BETWEEN 0 AND 60`) |
   | `scene_updated_at` | DateTime (naive UTC) | the editor's 409 token; NULL = never written |

3. Use `SET LOCAL lock_timeout = '5s'`. The ORM models (`groups/models.py` `Group`, `Term`) get the mapped columns.
4. The downgrade drops the CHECKs, then the columns. It is lossy (every customization is lost) and unguarded.

### R2. Migration `0120_scene_media` (schema; separate from 0119 per `standards/backend/migrations.md`)
1. Widen `media.kind` from VARCHAR(10) to VARCHAR(20). This is metadata-only in PostgreSQL. `media/models.py` uses `_enum_column(MediaKind, 20)`.
2. Add the nullable columns `media.scene_group_id` (FK `fk_media_scene_group_id_groups`, ON DELETE RESTRICT) and `media.scene_term_id` (FK `fk_media_scene_term_id_terms`, ON DELETE RESTRICT). Add the partial indexes `ix_media_scene_group_id` and `ix_media_scene_term_id` (`WHERE … IS NOT NULL`).
3. Add CHECK `ck_media_scene_target`. The scene kinds (`SCENE_BACKGROUND`, `SCENE_AVATAR`) have exactly one of the two targets set; every other kind has neither (`num_nonnulls`).
4. Rebuild the unique keys with the target, using `NULLS NOT DISTINCT` (PG 18):
   - Drop `uq_media_owner_party_id_kind_content_sha256`. Create `uq_media_owner_party_id_kind_scene_target_content_sha256` on `(owner_party_id, kind, scene_group_id, scene_term_id, content_sha256)`, and mirror it in `Media.__table_args__`.
   - Recreate `uq_media_one_pending_per_slot` on `(owner_party_id, kind, scene_group_id, scene_term_id)` with `WHERE status IN ('PENDING','NEEDS_REVIEW') AND kind IN ('LOGO','AVATAR','COVER','SCENE_BACKGROUND','SCENE_AVATAR')`. It stays migration-only, as today.
5. Use `SET LOCAL lock_timeout = '5s'`. The docstring says „Schema only; lossy downgrade; stop the VPS B cron before downgrading”.
6. **Downgrade (lossy, unguarded, as in the 0115 precedent):**
   - stage `storage.objects_delete` outbox rows with `{"keys": [...]}` (both renditions, ≤ 1000 keys per row) for every row with a scene target;
   - delete those rows;
   - recreate the old unique keys and drop `ck_media_scene_target`;
   - drop the indexes, FKs and columns;
   - narrow `kind` back to VARCHAR(10).

### R3. Media module (`app/media/`)
1. `MediaKind` gains `SCENE_BACKGROUND` and `SCENE_AVATAR`. They are **not** added to `_SLOT_KINDS`, so `load_public_media`, `copy_media` and the profile editor never see them. `load_owner_media` filters them out explicitly with `kind NOT IN` the scene kinds. `_KIND_ORDER` and `_DUPLICATE_MESSAGES` get entries: „To zdjęcie jest już dodane jako tło sceny.” and „To zdjęcie jest już dodane jako awatar sceny.”
2. **Scene target.** A small frozen value type `SceneTarget` has exactly one of `group_id` and `term_id`. It is exported from `app/media` for the groups ACL.
3. **Target-aware slots.** `_slot_filter`, `_reject_duplicate`, `_prepare_slot` and `retire_older_slot_rows` take an optional `target`. With a target they match `scene_group_id`/`scene_term_id` by equality; without one, both columns must be `IS NULL`. Existing profile and organization behaviour is unchanged.
4. **`after_media_decide`** and **`_delete_media`** pass the target of the decided or deleted row (from the row, or from the DELETE's `RETURNING`), so a takedown or admin delete retires only that target's older rows.
5. **`sweep_superseded_media`** also covers the scene kinds. The `exists()` correlation adds `scene_group_id IS NOT DISTINCT FROM` and `scene_term_id IS NOT DISTINCT FROM`.
6. **Uploads.** `upload_media` gains keyword-only `target: SceneTarget | None = None` and `on_locked: Callable[[AsyncSession], Awaitable[list[str]]] | None = None`.
   - **Kind/target guard first.** A scene kind without a target, or a profile kind with one, raises `ValueError("Nieobsługiwany rodzaj zdjęcia.")` (400). The check runs before `db.rollback()`, processing and any put, so the insert can never reach `ck_media_scene_target` (audit H3).
   - `on_locked` returns the storage keys it created (the copy-on-write copies). The `except` path deletes them together with the upload's own keys (R5.13).
   - Scene kinds are inserted **APPROVED with public files** regardless of `moderation_image_enabled`.
   - `on_locked` runs after the owner lock and before the slot preparation. The groups scene service uses it for the row lock, the copy-on-write, the fit reset and the token bump.
   - Processing, puts and the failure cleanup stay as they are.
7. **New helpers** for the groups ACL. Each takes the owner lock, or expects the caller to hold it, and the caller commits:
   - `lock_owner(db, owner_party_id)`: the public name of today's `_lock_owner`.
   - `delete_scene_media(db, target, kinds)`: deletes every row (any status) of the target for the given scene kinds and stages their files.
   - `copy_scene_media(db, storage, from_target, to_target, owner_party_id, uploaded_by_user_id) -> list[str]`: copies the newest APPROVED row per scene kind with fresh files (`media/{owner}/{new id}`), status APPROVED and public. It follows the `copy_media` get/put pattern, deletes its own files if it fails itself, and returns the copied keys so the caller can delete them if the transaction fails later. When `storage` is `None` it copies nothing and returns `[]`, as `copy_media` does.
   - `load_scene_media(db, storage, target)`: returns `{kind: OwnerMediaResponse}` with the newest row per scene kind, in any status, for the editor. One statement. Without storage it returns `{}` (images null in the response).
8. `media` must not import `app.groups` or `app.moderation.service` (it already imports `app.moderation.status`). `test_media_gates.py` stays green, and a case for `app.groups` is added to it.
9. **Profile and organization routes stay on profile kinds (audit H3).** `users/router.py::upload_my_media` (`/api/people/me/media`) and `organizations/router.py::upload_organization_media` (`/api/organizations/{id}/media`) take `kind` from the query string. They check it against an allowlist of `LOGO`/`AVATAR`/`COVER`/`GALLERY` (a `PROFILE_MEDIA_KINDS` constant in `app/media`) and answer `ValueError("Nieobsługiwany rodzaj zdjęcia.")` → 400 for a scene kind, before reading the file. The OpenAPI type of the query parameter stays `MediaKind`.

### R4. Scenes module (`app/scenes/`)
1. **`domain/layout.py`** gains `validate_dim(value)`: an integer 0–60, otherwise `ValueError("Przyciemnienie musi być od 0 do 60%.")`, plus a `DEFAULT_DIM = 30` constant. `validate_layout` and `validate_fit` are reused unchanged.
2. **`infrastructure/media_acl.py`** (new) is an ad-hoc Core `table("media", column(...))` reference, following the `settings_acl.py` precedent, so `app.scenes` never imports `app.media`. It exposes:
   - `newest_approved_scene_key(kind, *, group_id=None, term_id=None)`: a correlated scalar subquery (`status = 'APPROVED'`, `ORDER BY created_at DESC, id DESC LIMIT 1`), as in `search/infrastructure/media_acl.py::_newest_approved_key`;
   - `has_scene_media(term_id)`: a correlated EXISTS over `scene_term_id`.
3. **`queries.py` — the one owner rule**, next to `effective_template_id` (which is unchanged):
   - `owner_scene_columns(group, term, own_media_visible)`. It takes column expressions for the group's `id`/`custom_*`, the term's (optional; `None` for group reads), and a boolean SQL expression or literal. It returns labelled columns `scene_custom_layout`, `scene_own_background_key`, `scene_own_background_fit`, `scene_own_background_dim` and `scene_own_avatar_key`.
   - **Term owns** ⇔ `term.scene_template_id IS NOT NULL OR term.custom_layout IS NOT NULL OR has_scene_media(term.id)`. Every owner column is a `CASE` on that predicate.
   - The own media keys are wrapped in `CASE WHEN own_media_visible`.
   - The dim column is `COALESCE(dim, 30)` only when an own background key is present, and 0 otherwise.
4. **Response building.**
   - `scene_response_from_row` reads the template columns plus the owner columns:
     - **layout** = custom, else the template's;
     - **background** = own APPROVED visible background, else the template's, else none;
     - **`background_fit`** = own fit with the own background, else the template's;
     - **`background_dim`** = dim with the own background, else 0;
     - **avatar** = `scene_avatar(own_avatar, own_background, own_fit)`, else `scene_avatar(template_avatar, template_background, template_fit)`;
     - **`customized`** = custom layout present, or an own image shown.
   - It returns `None` only when there is neither a template nor a custom layout. `dark`, `organizer_role` and `is_published` come from the template (`false`/`null` without one).
   - **Template-only builders (audit M6).** `_scene()` / `scene_response()` also build the public template list (`GET /api/public/scene-templates`), the admin responses and `OrganizerSceneResponse.template`. They set `background_dim = 0` and `customized = False` explicitly. The new fields have no model defaults, so every builder has to decide.
5. **`SceneResponse`** (`schemas.py`):
   - `id`, `name` and `category` become nullable (null only for a template-less custom scene);
   - new fields `background_dim: int` and `customized: bool`.

   `SceneTemplateAdminResponse` re-declares `id`, `name` and `category` as required. `SceneAvatarResponse` is unchanged.
6. **Allowed imports and importers are unchanged.** Outside `infrastructure/`, the module imports only core/db/storage/outbox/scenes, and `_SCENES_IMPORTERS` stays as it is. `test_module_boundaries.py` stays green.

### R5. Organizer scene API (`app/groups`)
1. **Files:**
   - `groups/router/scene.py` (new, mounted in `app/main.py` with the other groups routers);
   - `groups/application/scene.py` (new);
   - `groups/infrastructure/media_acl.py` (new; the only `app.groups` module importing `app.media`);
   - `groups/infrastructure/scenes_acl.py` (extended);
   - `groups/schemas.py`, or the scenes schemas re-exported through the ACL, without importing `..schemas` into ACLs.
2. **Contract.** `{t}` is `groups` or `terms`. Every route resolves the caller's profile.

   | Method | Path | Matrix | Request | Response | Errors |
   |---|---|---|---|---|---|
   | GET | `/api/{t}/{id}/scene` | row 26 / 32 (READ, mcp:read) | – | `OrganizerSceneResponse` | 404, 403 |
   | PUT | `/api/{t}/{id}/scene` | **row 85** (EDIT, mcp:edit) | `UpdateOwnerSceneRequest` | `OrganizerSceneResponse` | 404, 403, 400, 409 stale token |
   | POST | `/api/{t}/{id}/scene/background` | row 27 / 33 (EDIT, mcp:edit) | multipart `file` (≤ 15 MB, JPEG/PNG/WebP) | `OrganizerSceneResponse` | 404, 403, 400 image, 409 duplicate / storage off |
   | DELETE | `/api/{t}/{id}/scene/background` | row 85 | – | `OrganizerSceneResponse` | 404, 403 |
   | POST | `/api/{t}/{id}/scene/avatar` | row 27 / 33 | multipart `file` | `OrganizerSceneResponse` | as background |
   | DELETE | `/api/{t}/{id}/scene/avatar` | row 85 | – | `OrganizerSceneResponse` | 404, 403 |
   | DELETE | `/api/{t}/{id}/scene/custom` | row 85 | – | `OrganizerSceneResponse` | 404, 403 |

3. **`UpdateOwnerSceneRequest`** (`extra="forbid"`, structure only) is a full replace of the three custom columns:

   | Field | Type |
   |---|---|
   | `layout` | `SceneLayout` |
   | `background_fit` | `BackgroundFit \| None` |
   | `background_dim` | `StrictInt` |
   | `scene_updated_at` | `datetime \| None` |

4. **`OrganizerSceneResponse`:**

   | Field | Meaning |
   |---|---|
   | `target` | `"group"` or `"term"` |
   | `inherits` | true for a term that does not own its scene (the editor then shows the group's scene, which the copy-on-write will copy) |
   | `template` | the effective template as `SceneResponse` (term → group → admin default; the template alone, no custom data), or null |
   | `layout` | the resolved layout to edit (custom, else template), or null |
   | `layout_customized` | `custom_layout IS NOT NULL` at the owner |
   | `background` / `avatar` | `OwnerMediaResponse` (`id`, `kind`, `status`, `url`, `thumb_url`, `sort_order`) of the owner's newest scene image of that kind, or null. For an inheriting term, the group's APPROVED images |
   | `background_fit` | the owner's custom fit or null |
   | `background_dim` | the owner's dim, else 30 |
   | `scene_updated_at` | the target row's token (null before the first write; always the **target's**, also when `inherits`) |

5. **Order of checks:**
   1. 404: the group is missing or soft-deleted, or the term is missing or its group soft-deleted. Polish text „Nie znaleziono grupy.” / „Nie znaleziono terminu.”, or the existing `EntityNotFoundException`. A principal without a profile (OAuth or mcp client) gets the same 404 from `get_profile_by_principal` as on PATCH group/term (audit L9).
   2. 403: `is_active_group_organizer(group, caller)`; ADMIN gets no exception.
   3. 400: `validate_layout`, `validate_fit`, `validate_dim` before any lock (Polish `ValueError` → `value_error_handler`).
   4. Locks, then 409.
6. **Lock order for every write:**
   1. the group's party: `media.lock_owner`, Party `FOR UPDATE`, the same lock as every media write;
   2. the target row `FOR NO KEY UPDATE`;
   3. for a term, the group row `FOR SHARE` when it copies from the group.

   All of it runs inside `app/db.py::mapped_transaction_conflicts` (`40P01`/`40001` → 409).
7. **PUT:** compare the token. A mismatch raises `SceneChangedException` (409, „Ktoś inny zmienił tę scenę. Odśwież stronę.”). Then a copy-on-write if the term inherits (R5.10), then a Core `update()` of `custom_layout`, `custom_background_fit`, `custom_background_dim` and `scene_updated_at = utcnow`, then commit and return the fresh state.
8. **POST background/avatar:**
   - `upload_media(kind=SCENE_*, target=…, on_locked=…)`. Processing and puts happen before any lock.
   - `on_locked` does the following, in this order:
     1. it locks the target row;
     2. it **re-checks under the lock** that the group is not soft-deleted (404) and the caller is still its active organizer (403), because `upload_media` ended the check transaction before processing (audit L9);
     3. it does the copy-on-write if needed;
     4. it resets `custom_background_fit` to NULL for a background (as admin `set_background` does);
     5. it bumps `scene_updated_at`.

     All writes go through Core `update()`. It returns the copied storage keys.
   - Uploads carry no token, as in phase 1. The new token comes back in the response.
   - Without storage, the upload answers the existing 409 „Dodawanie zdjęć jest chwilowo niedostępne”.
9. **DELETE background/avatar** („Usuń tło” / „Użyj tła sceny”):
   - lock, then `delete_scene_media(target, [kind])`;
   - for the background, also reset the fit to NULL; bump the token; commit.
   - **On an inheriting term (audit M3)**, it first does the copy-on-write (R5.10), then deletes that kind from the term's copies. The result: the term owns its scene with the group's other image still copied, and only the chosen image removed. This matches „the first change copies the group's scene”.
   - Otherwise it is idempotent. Repeating it on a term that already owns its scene changes nothing but the token.
10. **Copy-on-write** (the first write on a term that does not own its scene), in the same transaction:
    - `terms.scene_template_id` = the group's template, else the admin default (the value of `effective_template_id(group)` at that moment);
    - `custom_layout` = the group's resolved layout (custom, else template; NULL when none);
    - `custom_background_fit`/`custom_background_dim` = the group's;
    - `copy_scene_media(group → term)` for the group's APPROVED images.

    The request's own change is applied afterwards. Without storage, the images are not copied (`copy_scene_media` returns `[]`), and the template, layout, fit and dim still are.
11. **DELETE `/scene/custom`** („Przywróć szablon”): clear the three custom columns, `delete_scene_media(target, both kinds)`, bump the token. A term keeps its `scene_template_id`, so it stays its own scene on that template, or goes back to the group when it has none. Idempotent. On an inheriting term it is a no-op: no copy, and the token is not bumped.
12. **No `version_id_col` bump.** No scene route flushes an ORM `Group`/`Term` with changed attributes. Responses are built after `populate_existing` or a fresh select.
13. **Cleanup of copied files (audit M2).** Every scene write that may copy (PUT, POST, DELETE background/avatar) collects the keys returned by `copy_scene_media`. If the transaction then fails for any reason, the copied files are deleted after the rollback, in the same `except` path that already deletes an upload's own files. A deletion failure is logged with `logger.exception`, as `upload_media` does. This covers:
    - the duplicate 409 from `_prepare_slot`, for example an upload equal to the image just copied from the group;
    - a `40001`/`40P01` caught by `mapped_transaction_conflicts`;
    - a failing Core update or commit.

### R6. PATCH group / term: template change and „Jak w grupie” (`application/circles.py::update_group`, `application/terms.py::update_term`)
1. **Group:** when `scene_template_id` is in `model_fields_set` **and differs from the current value** (compared on the unlocked read):
   1. take the group party lock (`media_acl.lock_owner`);
   2. refresh the group row `FOR NO KEY UPDATE`;
   3. **only then** test `custom_layout IS NOT NULL`. If it is set, set `custom_layout = NULL` and `scene_updated_at = utcnow`.

   Testing after the lock means a concurrent scene PUT, which takes the same party → row order, can never slip a custom layout past the new template (audit M4).

   The own images, fit and dim stay. An equal value takes no party lock and is a no-op; the group form always sends the field.
2. **Term, non-null id that differs:** the same as the group rule, locks first, then the test (only `custom_layout` is cleared).
3. **Term, `scene_template_id: null` in the fields while the term owns its scene** (own template, custom layout or own media; tested after the locks) is a **full reset**:
   - party lock, then the term row;
   - `scene_template_id`, `custom_layout`, `custom_background_fit` and `custom_background_dim` set to NULL;
   - `media_acl.delete_scene_media(term, both kinds)` with outbox staging;
   - `scene_updated_at = NULL`.

   A term that does not own its scene is unaffected. This keeps phase-1 AC 13: „Jak w grupie” returns to the group's scene.
4. `check_assignable` keeps its place: it locks the template `FOR SHARE` after the row.

### R7. Read paths and PRIVATE gating
1. **Predicate.** `groups/infrastructure/visibility.py` gains `own_scene_media_visible_to(viewer, group)`, reusing `_groups_visible(group, viewer, VisibilityScope.ALL)`. It is PUBLIC, or `group.id IN group_ids_for(viewer)`. A guest (`None`) gets PUBLIC only.
2. **`groups/infrastructure/scenes_acl.py`:**
   - `load_term_scenes` and `load_group_scenes` take a **required keyword `viewer_party_id: uuid.UUID | None`**, select `owner_scene_columns(...)` with that predicate, and stay **one statement each**;
   - `scene_from_row` builds the extended response.
3. **Callers that pass the viewer:**

   | Caller | Viewer |
   |---|---|
   | `router/circles.py::_group_response` (create, create mine, create additional, PATCH, GET by id) | the caller's party; GET by id uses `_caller_party_id`, `None` for a profile-less OAuth client |
   | `list_groups` (GET `/api/groups`) | the caller's party |
   | `router/terms.py::_term_response` (create, GET, PATCH) | the caller's party |
   | `application/terms.py::list_group_terms_page` / `_term_responses(with_scenes=True)` | the caller's party |
   | `application/public_view.py` | `viewer_party_id`. The gate equals `include_private_content` for PRIVATE groups, and is true for PUBLIC |

   **Where a PRIVATE non-member meets a customized scene (audit L8).** The public term view never returns a term to a PRIVATE non-member: it gives the reduced response with `term=None`. The mockup state „template images with the own layout” is reached only through the authenticated reads `GET /api/terms/{id}`, `GET /api/groups/{id}/terms`, `GET /api/groups` and `GET /api/groups/{id}`. The privacy tests cover exactly those, plus the public view for a member and an anonymous visitor of a PUBLIC group.

4. **Organization page** (`pages/application/organization_page.py::_group_tile`, `groups/infrastructure/repository.py::list_owner_public_groups`, `pages/infrastructure/scenes_acl.py`): `owner_scene_columns(group, None, true)`, since only PUBLIC groups are listed. `LAYOUT_BUDGETS` is unchanged.
5. **Search** (`search/application/search.py`, `search/infrastructure/scenes_acl.py`):
   - `_row` gains `scene_own_avatar_key`, `scene_own_background_key` and `scene_own_background_fit`;
   - `_terms_branch` feeds the term and group columns, and `_groups_branch` the group columns only, with `own_media_visible = true`;
   - `_scene_avatar` applies the own-then-template chain through `scenes_acl.scene_avatar` twice.

   It stays one `UNION ALL` with ≤ 7 statements per mode. There is no change to the cache headers.
6. **Tile avatar chain:** own avatar APPROVED → own background APPROVED (its fit) → template avatar → template background → `null`. The client then uses the system meeting avatar, then the brand colour (phase 1, unchanged).

### R8. Moderation (`app/moderation/service.py`, frontend admin)
1. `_media_branch` outer-joins `Group` on `Group.party_id == Media.owner_party_id`, and `Term` on `Term.id == Media.scene_term_id`. The admin shell is English, so the labels say the target (audit M5, L7):
   - a group row reads „Scene: <group name>”;
   - a term row reads „Scene: <group name> · term <YYYY-MM-DD>”, from the term's `occurs_on` date.

   The name becomes `coalesce(Organization.name, UserProfile.display_name, <that label>, '')`.
2. `decide()`, `delete_upload` and the list need no other change. Takedown (APPROVED → REJECTED) hides the files through `set_public(False)`, and `after_media_decide` retires older rows of the **same target**. Term copies of a rejected group image are not touched (accepted risk, see Open Questions).
3. Frontend: `api/media.ts` `MediaKind` gets `SCENE_BACKGROUND`/`SCENE_AVATAR`. `features/admin/moderation/PhotoModerationCard.tsx` `MEDIA_KIND_LABELS` gets „Scene background” / „Scene avatar”, matching the existing English labels („Logo”, „Avatar”).

### R9. Authorization matrix (`app/core/authorization_matrix.py`)
1. Add **row 85**: methods `PUT`, `DELETE`, pattern `^/api/(groups|terms)/[^/]+/scene(/(background|avatar|custom))?$`, requirement `("EDIT", "mcp:edit")`. Place it next to rows 70/71, before row 26 (and therefore before row 32), with a comment that the organizer check lives in the service.
2. GET falls under rows 26/32 and POST uploads under rows 27/33. No other row changes. The existing order tests (`row 84 follows 83`, catch-all last) stay green.

### R10. Frontend renderer and types (`src/frontend/src/`)
1. `api/scenes.ts`:
   - `SceneResponse.id`, `name` and `category` become `… | null`;
   - add `background_dim: number` and `customized: boolean`;
   - add `OrganizerSceneResponse`, `getOrganizerScene(target, id)` and `restoreOrganizerScene(target, id)`.

   Fixtures in `src/test/fixtures/scenes.ts` are fully typed (no casts).
2. `features/scenes/SceneView.tsx`:
   - when `background_dim > 0`, a dim layer `rgba(10,20,15,dim/100)` sits above the background;
   - a light pad (diameter `seat_size × 1.32`, white 32 %) sits under every seat position, ghost or filled.

   The layer order becomes background → dim → pads → ghost seats → families → rest point → organizer.
3. Consumers that show a scene name fall back to „własna scena” when `name` is null. This covers the **term** variant's first option „Jak w grupie (…)” in `ScenePicker` (`ScenePicker.tsx` term first option) and the group variant's „Domyślna scena (…)”. In the term variant, the group scene's `customized` flag adds „, dostosowano” to the first option.

### R11. Frontend edit forms (scene section)
1. **Hook** `hooks/useOrganizerScene.ts` (new):
   - `ORGANIZER_SCENE_KEY = "organizer-scene"`, key `[ORGANIZER_SCENE_KEY, target, id]`, enabled only for the active organizer on an edit screen;
   - returns the app-shaped `{data, loading, error, refetch}` plus `restore()`. `restore()` awaits `invalidateSceneQueries()` (R11.7).
2. **Group picker copy** (`ScenePicker` group variant, used by the group create and edit forms): section title „Scena spotkań” instead of „Wygląd grupy”.
   - On edit, the intro is „Wybierz scenę albo dostosuj ją do swojej grupy.”
   - On create, the intro stays the phase-1 text („Scena pokazuje się na stronie terminu i na kaflach w wyszukiwarce.”), since there is no „Dostosuj” there.

   **Group edit** (`features/groups/GroupFormFields.tsx` via `GroupEditView`; the following only in edit, never on create):
   - not customized: the template tiles, then „🎨 Dostosuj scenę” with the hint „Ustaw miejsca, własne tło i awatar.”;
   - customized (`layout_customized` or an own image): the **custom-scene summary** (R11.4) replaces the selected tile, followed by „🎨 Dostosuj scenę” and „↺ Przywróć szablon” (danger), and below them „Zmień szablon” with the tiles.
3. **Term edit** (`features/terms/TermEditForm.tsx`; never in `AddTermView` or `FirstTermStepperOrganizer`):
   - intro „Domyślnie termin wygląda jak grupa.”;
   - first option „Jak w grupie (<group scene name>[, dostosowano])”, with the subtitle „Zmiany sceny grupy zmienią też ten termin.” when inheriting, or „Wraca do sceny grupy.” when the term is customized;
   - label „Inny szablon tylko dla tego terminu” above the tiles;
   - inheriting: „🎨 Dostosuj dla tego terminu” plus the info box „Pierwsza zmiana skopiuje scenę grupy do terminu: układ, tło z przyciemnieniem i awatar. Potem termin zmienia się niezależnie.”;
   - customized: a selected option „Ten termin ✓ Dostosowano” with the summary („Szablon: <name>”, bullets), then „🎨 Dostosuj scenę” and „↺ Przywróć szablon”.
4. **Custom-scene summary** (`features/scenes/CustomSceneSummary.tsx`, new):
   - a 4:5 `SceneAvatar` thumbnail and „<template name> ✓ Dostosowano”;
   - bullets: „Własny układ: S miejsc + reszta R” (when the layout is customized), „Własne tło (przyciemnienie D%)”, „Awatar: tło sceny” or „Własny awatar”;
   - each own image carries the **moderation status tag**: „Odrzucone” (REJECTED) or „W weryfikacji” (PENDING/NEEDS_REVIEW); nothing for APPROVED.
5. **Confirmations** use `components/shared/ConfirmDeleteDialog` (Polish labels, `tone`):
   - **template change on a customized layout:** „Zmienić szablon?”, body „Twoje ustawienie miejsc zostanie zastąpione układem szablonu „<name>”. Własne tło i awatar zostają.”, buttons „Anuluj” / „Zmień szablon”. Anuluj reverts the pick. The change is saved with the form („Zapisz”).
   - **restore:** „Przywrócić szablon?”, buttons „Anuluj” / „Przywróć szablon” (danger). Saved **immediately** with `restore()`, without „Zapisz”. The body depends on the target (audit L6):
     - **group:** „Usuniemy własny układ miejsc, własne tło i własny awatar sceny. Grupa i terminy bez własnej sceny wrócą do szablonu „<name>”.”
     - **term:** „Usuniemy własny układ miejsc, własne tło i własny awatar sceny tego terminu. Termin zostanie przy szablonie „<name>”.”, or „… Termin wróci do sceny grupy.” when it has no template.
   - **„Jak w grupie” on a customized term:** „Wrócić do sceny grupy?”, body „Ten termin straci własny układ miejsc, własne tło i własny awatar sceny. Obrazy zostaną usunięte.”, buttons „Anuluj” / „Jak w grupie”. The confirm sets the draft's explicit reset (R11.6), applied on „Zapisz” (R6.3).
6. **Term draft follows the saved scene (audit C1).**
   - The term draft (`features/terms/termDraft.ts`, `AppDataContext` `termEdit`) gets a `scenePick` field: `{ kind: "saved" }` by default, `{ kind: "template", id }` after an explicit tile pick, or `{ kind: "group" }` after an explicit „Jak w grupie” pick (confirmed when the term is customized).
   - While `scenePick` is `"saved"`, the picker shows the term's **current saved** value. That is the refreshed `term.scene_template_id`, or the „Ten termin ✓ Dostosowano” option when the term owns a customized scene. The draft never holds its own copy of the id. A copy-on-write, a restore or a change by another tab made while the form is open therefore changes what the form shows, but never what it sends.
   - `TermEditForm` adds `scene_template_id` to the PATCH **only** when `scenePick` is not `"saved"`: the id for `"template"`, `null` for `"group"`. A plain „Zapisz” after customizing in the modal sends no scene field, so the layout and images stay.
   - After a successful save, and when the modal closes or `restore()` resolves, `scenePick` returns to `"saved"`, unless the organizer has made an explicit pick that is not yet saved.
7. **One invalidation helper (audit H2).** `features/scenes/invalidateSceneQueries.ts` (new; a `*.ts` module) awaits `queryClient.invalidateQueries` for exactly these key prefixes, then calls `AppDataContext.load({ silent: true })`:

   | Prefix | Defined in | What it refreshes |
   |---|---|---|
   | `organizer-scene` | `hooks/useOrganizerScene.ts` | the summary and the term draft's saved value |
   | `term` (`TERM_KEY`) | `hooks/useTerm.ts` | the term detail and the edit form's `term` |
   | `groupAccess` (`GROUP_ACCESS_KEY`) | `hooks/useTermAccess.ts` | the term page scene (`TermVisualization` reads `group.term.scene`) |
   | `groupTerms` (`GROUP_TERMS_KEY`) | `hooks/useNearestGroupTerm.ts` | the group's term lists |
   | `organizationGroupTerms` (`ORGANIZATION_GROUP_TERMS_KEY`) | `hooks/useOrganizationGroupTerms.ts` | the organization page group terms |
   | `group` (`GROUP_KEY`) | `hooks/useGroupDetails.ts` | the group details (and the same prefix in `useTermAttendees.ts`) |
   | `search` (`SEARCH_KEY`) | `hooks/useSearch.ts` | the search tiles |

   `GROUP_KEY` in `useGroupDetails.ts` is exported for this; the literal `"group"` in `useTermAttendees.ts` is replaced by that import. The `SceneEditorModal` test pins this exact list.
8. „Dostosuj” is shown only for the active organizer, on edit screens, and only while a registered, enabled plugin declares `scene.editor` (`usePlugins` + `resolveExtensionPoints`). Without one, the button is hidden and the pickers and scenes keep working.

### R12. Plugin host in the panel
1. `plugins/extensionPoints.ts`: `SCENE_EDITOR = "scene.editor"` joins the union. `slots/PluginFrame.tsx`: `CONTEXT_TYPE_PREFIX[SCENE_EDITOR] = "RENDER"`, and the context data `{target, id}` is passed through.
2. **SDK context (audit H1):**
   - `plugin-sdk/types.ts` and `plugins/sdk.ts`: `PluginContext` gains optional `target?: "group" | "term"` and `id?: string`.
   - `plugin-sdk/context.ts::parseContextString` copies them from the context JSON. Today it builds the result from an explicit field list and drops every other key. `target` is kept only when it is `"group"` or `"term"`, and `id` only when it is a string; otherwise they are left out.
   - The SDK bundle `public/assets/plugin-sdk.js` is rebuilt (`npm run build:sdk`, also run by `predev`/`prebuild`) and ships with the `web` and nginx images (R14.3).
   - A unit test covers the parser: both fields are kept; an invalid `target` is dropped; a context without them is unchanged.
3. `plugins/host/PluginMessageHandler.ts`: `UPLOAD_IMAGE_RULES` gains `^/api/(groups|terms)/<uuid>/scene/(background|avatar)$` (15 MB, JPEG/PNG/WebP). `usePluginMessageHandler` forwards `onSaveState` (today it forwards only `onFilterChange`/`onDone`).
4. `components/shared/ModalSheet.tsx` gains:
   - `size?: "default" | "wide"`. `wide` is a large centered dialog on desktop (about `max-w-[1100px]`, `h-[90vh]`) and full height on a phone (`h-dvh`, no rounded top), with the body able to host a full-height iframe;
   - an optional `headerActions?: ReactNode` before ✕ and an optional `subtitle`.

   The default size is unchanged.
5. `features/scenes/SceneEditorModal.tsx` (new). Props: `target`, `id`, `title`, `templateName`.
   - **Frame:** a `ModalSheet size="wide"` with the title „Scena grupy „<name>”” (group, desktop), „Scena grupy” on a phone, or „Scena terminu” (term). Subtitle „Szablon: <name> · zmiany zapisują się same”, or „Bez szablonu · zmiany zapisują się same”.
   - **Header actions:** the save status („Zapisywanie…” for saving, „Zapisano” after a save, „Nie zapisano” for error) and „Gotowe” (primary). On a phone, „Gotowe” is a full-width bottom button.
   - **Plugin:** a `PluginFrame` with `contextType={SCENE_EDITOR}`, the extension point's `path` (`/customize`) and `contextData={{target, id}}`. A single `usePluginMessageHandler({ onSaveState })` is mounted only while the modal is open. `routeChange` is ignored.
   - **Guarded close:** Gotowe, ✕, the overlay, and Esc pressed while focus is in host chrome all call one guarded close. When saveState ≠ `idle`, it shows `features/editor/UnsavedChangesDialog` with the body „Zapis zmian w kreatorze jeszcze trwa albo się nie udał. Zamknięcie może je utracić.” and the buttons „Wróć do edycji” / „Zamknij mimo to”. `UnsavedChangesDialog` gains a `discardLabel` prop (default „Odrzuć”, unchanged elsewhere) for the „Zamknij mimo to” label (audit L1).
   - **Keyboard and focus (audit M1):**
     - Esc inside the plugin iframe is not seen by the host (accepted limitation); the plugin does not forward it.
     - Two focusable sentinel elements (`tabIndex=0`, visually hidden), placed before and after the iframe, send focus back into the sheet when Tab leaves the iframe. Leaving forwards goes to the first host control (✕). Leaving backwards goes to the last (Gotowe). Focus therefore never leaves the `aria-modal` sheet.
     - The iframe has `title="Kreator sceny"`.
   - **Leaving the page:** while the modal is open with saveState ≠ `idle`, `useNavigationGuard` blocks leaving the page with the same dialog.
   - **On every close:** await `invalidateSceneQueries()` (R11.7).

### R13. Plugin `plugins/scenes`
1. `manifest.json` adds `{ "type": "scene.editor", "label": "Scena", "path": "/customize", "priority": 50 }`. `priority` is required by `api/plugins.ts` and used by `resolveExtensionPoints` (audit L4). `src/main.tsx` adds the route `/customize` → `pages/CustomizePage.tsx`. `RouteReporter` stays as it is; the host ignores the route there.
2. `src/domain.ts` gains `OrganizerScene` types and `getOwnerScene`, `putOwnerScene`, `uploadOwnerSceneImage(slot)`, `clearOwnerSceneImage(slot)` and `restoreOwnerScene`, all through `pluginFetch` or `uploadImage` with `/api/{groups|terms}/{id}/scene…`. They read `target` and `id` from `getContext()`.
3. `hooks/useSceneAutosave.ts` takes an injected adapter `{ save(value, token), upload(slot, file), clear(slot) }`. It keeps the queue, the 600 ms debounce, latest-wins, the token from each response, 409 → conflict and saveState. `TemplateEditPage` passes an adapter over the existing admin functions, and its behaviour and tests are unchanged.
4. **`pages/CustomizePage.tsx`:**
   - **Layout:** on desktop, a two-column layout: on the left `Stage` with `dim` and the line „Zaznaczono miejsce N. Przeciągnij albo użyj strzałek. Ctrl+Z cofa.”; on the right the sections **Układ** (the `SceneEditor` layout fields and sliders), **Tło** and **Awatar sceny**, then „↺ Przywróć szablon”. Below about 640 px, the stage is followed by the tabs „Układ” / „Tło” / „Awatar”.
   - **No template metadata:** no name, category, publish or order.
   - **Template-less start:** when the loaded `layout` is null, the page starts from `defaultLayout()`, and an upload first flushes a PUT of the current layout through the same queue.
   - **Restore:** „Przywróć szablon” asks with an inline plugin confirm, using the target-specific text of R11.5 (group or term body). It then runs `restoreOwnerScene` through the queue and reloads the state. It is hidden while `inherits` is true, because the restore is a no-op there (R5.11).
   - **Inherited images (audit M3):** while `inherits` is true, the Tło and Awatar sections show the group's images with their normal buttons. „Usuń tło” or „Użyj tła sceny” triggers the server copy-on-write and then removes only that image from the term (R5.9). The page then reloads the state, now with `inherits: false`.
5. **`components/BackgroundSection.tsx`** (new):
   - **No own background:** „Wgraj tło”.
   - **With one:**
     - a thumbnail;
     - the name (the local file name after an upload in this session, otherwise „Własne tło”);
     - for APPROVED, the text „Widoczne od razu. Admin może je odrzucić.”;
     - for REJECTED, the tag „Odrzucone” with „Admin odrzucił ten obraz. Scena pokazuje tło szablonu. Wgraj inne.”;
     - for PENDING, the tag „W weryfikacji”.
   - **Buttons:** „Zmień zdjęcie” and „Usuń tło” (danger).
   - **Crop and dim (only while an own background exists):**
     - „Kadrowanie” with a segmented „Poziomo | Pionowo” toggle choosing which offset slider is shown;
     - „Powiększenie”;
     - „Przyciemnienie” 0–60 % with the hint „0–60%. Przy przyciemnieniu miejsca dostają jasną podkładkę.”

   The fit controls are extracted from `SceneEditor` into a shared `FitControls` component. `SceneEditor` gets a `showFit` prop (default true; false on `/customize`).
6. **`components/AvatarSection.tsx`** gains an optional `status`. The REJECTED text is „Admin odrzucił ten obraz. Kafelki pokazują tło sceny. Wgraj inny.” Buttons: „Wgraj awatar” and „Użyj tła sceny”.
7. **`components/Stage.tsx`** gains `dim`: the overlay and the seat pads, the same rule as R10.2.
8. **Errors:** the existing banners „Nie udało się zapisać. Ponów” and „Ktoś inny zmienił tę scenę. Odśwież” (409). Upload errors are „Plik jest za duży (maks. 15 MB).” and „Nieobsługiwany plik — dodaj zdjęcie JPG, PNG lub WebP.” (`MESSAGES`).

### R14. Documentation and operations
1. Update `docs/feature-sceny-grupy.md`:
   - **§10.2:** post-moderation instead of PENDING, and the media FKs;
   - **§10.3:** status wording „W weryfikacji” / „Odrzucone”, Gotowe in the host, the copy-on-write of images, „Jak w grupie” as a full reset;
   - **§11:** acceptance criteria 16–20 replaced by the ones below;
   - **§12:** close the questions with the decisions taken.
2. `architecture.md`: the 0119–0120 runbook (R14.3), the owner rule and gating, and the accepted risks: no scan, a takedown not reaching term copies, PRIVATE images stored public-read, Esc not seen inside the iframe. Also update `CHANGELOG.md`, `.maister/docs/INDEX.md` and `plugins/CLAUDE.md` (the `scene.editor` point, the context `{target, id}` and the modal host).
3. **Runbook outline:**
   1. `pg_dump`.
   2. Build the backend, web (with the rebuilt SDK bundle `public/assets/plugin-sdk.js`) and nginx (plugin) images, and deploy them together. The backend comes first in the same rollout; the web image is never ahead of the backend.
   3. The migrations 0119 and 0120 run on start.
   4. Re-register the manifest with `PUT /api/plugins/scenes/manifest` (absolute URL with the trailing slash), so `scene.editor` is listed.
   5. Verify the VPS B cron self-check, and that `/admin/photos` lists a scene upload.
   6. **Rollback:** no image-only rollback past 0120. Stop the cron, then run `downgrade 0118` from the new image. It is lossy and unguarded; the outbox deletes the files. As an informational count before it, run `SELECT count(*) FROM media WHERE scene_group_id IS NOT NULL OR scene_term_id IS NOT NULL`.

## Acceptance Criteria (phase 2; replace doc §11 items 16–20)
16. The organizer clicks „🎨 Dostosuj scenę” in group edit, or „🎨 Dostosuj dla tego terminu” in term edit. In the editor modal they move seats and change the number of people, the rest and the avatar size. Every change saves by itself. From then on, admin edits of the template's layout no longer change it. „Przywróć szablon” (after a confirm) returns to the template at once, without „Zapisz”.
17. **(Rewritten for post-moderation.)** The organizer uploads their own background, crops it and sets the dim to 0–60 %. It shows **at once** with that crop, the dim and light seat pads: to everyone for a PUBLIC group, and only to members and organizers for a PRIVATE one. Non-members, guests and anonymous visitors of a PRIVATE group see the template images with the group's own layout. After an admin rejects the image in `/admin/photos`, the rejected image's group or term shows the template background again to everyone, and the organizer sees „Odrzucone” in the editor and in the summary (no notification). Copies that terms received through copy-on-write are separate rows, labelled with their term, and are rejected separately (accepted risk).
18. The organizer uploads their own scene avatar. It shows at once on the term and group tiles (search, organization page) for viewers allowed to see it. „Użyj tła sceny” returns to the background. After a takedown the tile falls back along the chain (own background → template avatar → template background → system avatar → brand colour).
19. A term can have its own layout, background and avatar. Its first change copies the group's scene (template, layout, crop, dim, images as new files). The other terms keep inheriting from the group. „Jak w grupie” on a customized term asks first, then removes the term's own layout and images on „Zapisz”.
20. A participant, a guest, the organizer of another group and an admin who is not the organizer do not see „Dostosuj”, and get 403 from every scene endpoint (404 for a missing or soft-deleted group or term).
21. Choosing another template on a customized scene asks „Zmienić szablon?” and replaces only the seat layout. The own background and avatar stay.
22. Closing the editor (Gotowe, ✕, overlay, or Esc from host chrome) while a save is running or has failed asks „Odrzucić zmiany?” („Wróć do edycji” / „Zamknij mimo to”). Tab never leaves the sheet. After closing, the prefixes `organizer-scene`, `term`, `groupAccess`, `groupTerms`, `organizationGroupTerms`, `group` and `search` are invalidated. The edit form, the term page (`groupAccess`), the group views and the search tiles then show the new scene without a reload. A plain „Zapisz” of the term form afterwards keeps the term's customization. A stale editor gets „Ktoś inny zmienił tę scenę. Odśwież”.
23. Search stays at ≤ 7 statements per mode. The organization page budgets and the batched group/term scene reads keep their statement counts.
24. Without a plugin declaring `scene.editor`, „Dostosuj” is hidden, and every scene, picker and tile still works.

## Visual Design
Mockups in `analysis/design-context/` are binding inputs — implementation-planner will attach `Visual References` to UI task groups. All five are high-fidelity HTML using the app tokens (`globals.css`).

| ID | Mockup | Requirements | Key elements |
|---|---|---|---|
| `screen:group-edit-scene` | `analysis/design-context/mockups/edycja-grupy-sekcja-sceny-z-dostosuj.html` | R11.2, R11.4, R11.5 | State A: tiles + „🎨 Dostosuj scenę”. State B: summary box replacing the selected tile, „Dostosuj scenę”, „↺ Przywróć szablon”, „Zmień szablon”. Confirms for template change and restore |
| `screen:scene-editor-desktop` | `analysis/design-context/mockups/okno-edytora-sceny-komputer-scene-editor.html` | R12.4, R12.5, R13.4–R13.7 | Wide sheet: host header (title, subtitle, save status, Gotowe, ✕); iframe with stage (dim + pads), Układ / Tło / Awatar sceny / Przywróć szablon |
| `screen:scene-editor-mobile` | `analysis/design-context/mockups/okno-edytora-sceny-telefon-i-zamkni-cie-w-trakcie-zapisu.html` | R12.4, R12.5, R13.4, R13.8 | Full-height sheet, tabs Układ/Tło/Awatar, bottom Gotowe; close-while-saving dialog; save error, 409 and upload errors |
| `screen:term-edit-scene` | `analysis/design-context/mockups/edycja-terminu-jak-w-grupie-szablon-dostosowano.html` | R11.3, R11.5, R5.10 | A: „Jak w grupie (…, dostosowano)” + copy-on-write info. B: „Ten termin ✓ Dostosowano” with the „W weryfikacji” tag; „Jak w grupie” reset confirm; no „Dostosuj” on create |
| `screen:term-page-tiles-private` | `analysis/design-context/mockups/strona-terminu-i-kafle-scena-dostosowana-grupa-private.html` | R7, R10.2 | Member: own background with dim and pads. PRIVATE non-member: template images with the own layout. Tiles: own avatar, own background in its crop, phase-1 chain, brand fallback |
| `component:custom-scene-summary` | in `screen:group-edit-scene` | R11.4 | Thumbnail, „✓ Dostosowano”, bullet summary |
| `component:moderation-status-tag` | in `screen:scene-editor-desktop` | R11.4, R13.5, R13.6 | „Odrzucone” (danger tone), „W weryfikacji” (warn tone) |

Deviations, intentional and minimal:
- The background name falls back to „Własne tło”, because file names are not stored.
- The phone title for a term is „Scena terminu”, since the mockups show only the group.
- „Gotowe” is host chrome, as drawn, and no plugin `done` message is used.

## Reusable Components

### Existing Code to Leverage
| What | Where | Use |
|---|---|---|
| Template rule | `app/scenes/queries.py::effective_template_id`, `scene_columns`, `scene_avatar`, `renditions`, `rendition_keys` | unchanged template resolution; avatar chain applied twice (own, then template) |
| Validators | `app/scenes/domain/layout.py::validate_layout`, `validate_fit` | PUT body validation; add `validate_dim` beside them |
| Core-ref ACL pattern | `app/scenes/infrastructure/settings_acl.py` | model for the new `scenes/infrastructure/media_acl.py` |
| Newest-approved subquery | `app/search/infrastructure/media_acl.py::_newest_approved_key` | shape of `newest_approved_scene_key` |
| 409 + lock pattern | `app/scenes/service.py::update_template`, `SceneTemplateChangedException`, `_naive_utc` | token compare and Polish 409 |
| Upload pipeline | `app/media/service.py::upload_media`, `_prepare_slot`, `retire_older_slot_rows`, `_stage_files_delete`, `_lock_owner`, `copy_media`, `owner_media_response` | scene uploads, replace, takedown retire, outbox, copy-on-write files, editor statuses |
| Moderation | `app/moderation/service.py::decide`, `_media_branch`, `delete_upload` | takedown and admin delete without new subjects |
| Conflict mapper | `app/db.py::mapped_transaction_conflicts` | every scene write |
| Organizer gate | `groups/application/circles.py::is_active_group_organizer` / `_require_active_organizer`, `membership.py::holds_active_leadership` | 403 |
| Visibility | `groups/infrastructure/visibility.py::_groups_visible`, `membership.py::group_ids_for` | PRIVATE image gate |
| Batched scene reads | `groups/infrastructure/scenes_acl.py::load_term_scenes`, `load_group_scenes`, `join_scene`, `check_assignable` | extended in place, one statement each |
| Image processing | `app/storage/images.py::process_upload`, `MAX_UPLOAD_BYTES` | 15 MB limit, renditions |
| Matrix test helpers | `tests/test_authorization_matrix.py` | new row 85 cases |
| Migration test helpers | `tests/test_scene_migrations.py` (`_alembic`, `_read_schema`, `_staged_key_sets`) | 0119/0120 round trip and outbox staging |
| Plugin editor | `plugins/scenes/src/components/SceneEditor.tsx`, `Stage.tsx`, `AvatarSection.tsx`, `hooks/useSceneAutosave.ts`, `domain.ts` (`MESSAGES`, `UPLOAD_MAX_BYTES`) | `/customize` page |
| Shared geometry | `src/frontend/src/features/scenes/sceneLayout.ts` (`defaultLayout`, crop formula) | plugin and app |
| Plugin host | `plugins/slots/PluginFrame.tsx`, `plugins/host/PluginMessageHandler.ts`, `usePluginMessageHandler.ts`, `hooks/usePlugins.ts`, `plugins/resolveExtensionPoints.ts` | modal host |
| Dialogs | `components/shared/ModalSheet.tsx`, `ConfirmDeleteDialog`, `features/editor/UnsavedChangesDialog.tsx`, routing `useNavigationGuard` | modal, confirms, close guard |
| Renderers | `features/scenes/SceneView.tsx`, `SceneAvatar.tsx`, `ScenePicker.tsx` | dim/pads, thumbnails, tiles |
| Data refresh | `features/panel/AppDataContext.tsx::load({ silent: true })`, query keys for term, group terms, search | invalidation after close and restore |

### New Components Required
| New | Why it can't reuse existing code |
|---|---|
| Migrations 0119, 0120 | new columns, media target, rebuilt unique keys |
| `groups/router/scene.py`, `groups/application/scene.py` | no organizer scene endpoints exist; PATCH group requires `name` and must not carry autosave traffic |
| `groups/infrastructure/media_acl.py` | `app.groups` does not import `app.media` today; one ACL keeps the boundary |
| `scenes/infrastructure/media_acl.py` | resolution SQL needs media keys without `app.scenes` importing `app.media` |
| `media.SceneTarget`, `delete_scene_media`, `copy_scene_media`, `load_scene_media` | existing helpers are party-slot scoped; scene media are target scoped |
| `SceneEditorModal`, `CustomSceneSummary`, `useOrganizerScene`, `invalidateSceneQueries` | no panel plugin host, summary, organizer scene query or shared scene invalidation exists |
| `PROFILE_MEDIA_KINDS` allowlist | the profile and organization routes would otherwise accept scene kinds (audit H3) |
| `plugins/scenes` `CustomizePage`, `BackgroundSection`, `FitControls` (extracted) | admin page carries template metadata and admin endpoints; Tło section with dim and status does not exist |

## Technical Approach
- **Data flow, editing:** form „Dostosuj” → `SceneEditorModal` → `PluginFrame` (`/customize`, `{target, id}`) → plugin `pluginFetch`/`uploadImage` → the modal-scoped message handler → `/api/{t}/{id}/scene…` → `groups/application/scene.py` → Core updates plus `app/media` through the groups media ACL → response with the new `scene_updated_at` → the autosave queue.
- **Data flow, reading:** every scene read (groups API, public term, organization page, search) selects the `effective_template_id` join plus `owner_scene_columns` in the **same** statement. `scene_response_from_row` or the search avatar builder turns them into `SceneResponse`/`SceneAvatarResponse`. There are no extra statements and no Python-side resolution.
- **Concurrency:**
  - one serialization point per group: its party row, which all media writes already lock;
  - lock order is party → target row → (group row FOR SHARE) → template FOR SHARE (PATCH only);
  - Core updates keep `version_id_col` untouched;
  - status-predicated media deletes stay as they are.
- **Backward compatibility:** all new columns are nullable. Without customization, every read returns the phase-1 result plus `background_dim: 0` and `customized: false`. The admin plugin page and its API are unchanged.
- **Privacy:** images are gated in SQL by the viewer predicate. The custom layout is not gated. Search and the organization page rely on their existing row visibility.

## Implementation Guidance

### Testing Approach
- 2–8 focused tests per implementation step group. Test verification runs only the new tests, not the entire suite. Use the existing fixtures and helpers, and dates from `clock.local_now()`. Known pre-existing failures (memory: 32 vitest, 2 backend, mypy baseline) are not regressions; take a fresh baseline first.
- **Migrations** (`tests/test_custom_scene_migrations.py`):
  - 0119 round trip and dim CHECK;
  - 0120 round trip with scene rows, staging their outbox keys and deleting them on downgrade;
  - `ck_media_scene_target` rejects a scene kind without a target and a profile kind with one;
  - `NULLS NOT DISTINCT` keys still reject a second PENDING profile avatar;
  - `test_cronColumns_matchProductPhotos` stays green.
- **Media** (`tests/test_scene_media.py`):
  - a group and its term each hold their own SCENE_BACKGROUND without colliding;
  - a scene upload is APPROVED and public with moderation on;
  - a replace retires the previous row and stages its files;
  - a takedown retires only the same target's rows;
  - the sweep is partitioned per target;
  - `copy_media` and `load_owner_media` ignore scene kinds;
  - duplicate sha → 409 per target;
  - `upload_media` with a scene kind and no target, or a profile kind with one, → 400 before any put (storage mock sees no call);
  - `POST /api/people/me/media?kind=SCENE_BACKGROUND` and `POST /api/organizations/{id}/media?kind=SCENE_AVATAR` → 400 „Nieobsługiwany rodzaj zdjęcia.” (audit H3);
  - the moderation list labels a group row „Scene: <group>” and a term row „Scene: <group> · term <date>”.
- **Organizer API** (`tests/test_organizer_scene_api.py`):
  - GET/PUT for a group and a term with exact key sets;
  - invalid layout, fit or dim → Polish 400;
  - stale token → 409;
  - non-organizer, other group's organizer, admin → 403; unknown or soft-deleted → 404 before 403;
  - DELETE background/avatar/custom with outbox staging;
  - DELETE avatar on an inheriting term copies the group's scene and removes only the term's avatar copy, while the group keeps its avatar; DELETE custom on an inheriting term is a no-op (audit M3);
  - a duplicate upload on an inheriting term (equal to the group's image) → 409, and no copied object is left in storage (storage mock records put + delete of the copies) (audit M2);
  - an upload whose organizer lost the leadership before the lock → 403 under the lock (audit L9);
  - PUT does not change `updated_at`, so a following PATCH with the old form state succeeds.
- **Copy-on-write and resolution** (`tests/test_scene_resolution.py`):
  - a term's first PUT pins the effective template and copies layout, fit, dim and images (new storage keys);
  - an admin template layout edit leaves a customized owner unchanged;
  - an inheriting term shows the customized group;
  - the term-owner rule for a template-only override;
  - own background APPROVED / REJECTED and own avatar before the background;
  - a template-less custom scene;
  - template change clears only `custom_layout`; „Jak w grupie” full reset;
  - a PATCH with a new template that races with a scene PUT (PUT committed between the PATCH's unlocked read and its lock) still ends with `custom_layout = NULL` (audit M4).
- **Existing tests to update, never loosen (audit M6):**
  - `tests/test_media_migration.py`: the unique-key assertions move to the 5-column key and the target-aware pending key; `test_cronColumns_matchProductPhotos` stays as it is;
  - `tests/test_term_scenes.py` `SCENE_KEYS` and the exact key sets in `tests/test_scene_templates_api.py`, `test_group_scenes.py`, `test_public_term.py`, `test_search_scenes.py` and the organization-page tests gain `background_dim` and `customized`;
  - `tests/test_media_gates.py` gains the `app.groups` case;
  - frontend fixtures `src/test/fixtures/scenes.ts` and every typed `SceneResponse` fixture;
  - `ScenePicker.test.tsx` for the group copy „Scena spotkań”;
  - `PhotoModerationCard` label tests, if present.
- **Privacy** (`tests/test_scene_privacy.py`): for a PRIVATE group, a member gets own images in GET group, the group list, group terms, GET term and the public term view; an anonymous visitor or non-member gets template images and the same layout; a search member sees own avatar keys; the organization page shows PUBLIC only.
- **Budgets:**
  - `test_search_scenes.py` and `test_search_api.py` ≤ 7 per mode with customized rows present;
  - `test_organizer_page_queries.py` `LAYOUT_BUDGETS` unchanged;
  - `test_term_scenes.py` `count_queries` unchanged with customized terms.
- **Matrix and moderation:** row 85 resolution for PUT/DELETE on both targets, GET/POST still on rows 26/27/32/33; the moderation list shows „Scena: <group name>” for a scene row.
- **Frontend (Vitest, `src/test/`):**
  - `SceneView` dim layer and pads only when dim > 0;
  - `CustomSceneSummary` bullets and status tags;
  - group form: summary vs tiles, template-change confirm reverting on cancel, restore calling the API and invalidating;
  - `TermEditForm`:
    - „Dostosuj” only on edit;
    - „Jak w grupie” confirm sends `null`;
    - **C1 regression:** start with an inheriting term (`scene_template_id: null`); open the modal; mock the refreshed term with a pinned id after the copy-on-write; close; change the description; „Zapisz”. Assert that the PATCH body has no `scene_template_id` key. The same after `restore()`;
  - `SceneEditorModal`:
    - context `{target, id}`;
    - guarded close on saving/error with „Zamknij mimo to”;
    - invalidation of exactly the seven prefixes of R11.7;
    - `routeChange` ignored; Gotowe;
    - Tab from the trailing sentinel returns to ✕;
  - `plugin-sdk/context.ts` parser test (R12.2);
  - `ModalSheet size="wide"`;
  - the upload allowlist accepts group/term scene URLs and rejects others;
  - `ssrSafety` unchanged;
  - API mocks per the frontend-testing standard, `createQueryWrapper()`.
- **Plugin (Vitest):**
  - `/customize` loads group and term context;
  - Tło section states (none / APPROVED / REJECTED) and dim/crop shown only with an own background;
  - avatar status;
  - adapter autosave PUT to the organizer endpoints with the returned token;
  - an upload on a null layout flushes a PUT first;
  - with `inherits: true`, „Użyj tła sceny” calls the avatar DELETE and reloads to `inherits: false`, and „Przywróć szablon” is hidden;
  - the restore confirm shows the term body for a term target;
  - restore confirm;
  - existing `SceneEditor`/`useSceneAutosave` admin tests still pass.

### Standards Compliance
- `standards/backend/migrations.md`:
  - separate schema revisions;
  - explicit constraint names;
  - `lock_timeout`;
  - an outbox-staging lossy downgrade with a round-trip pytest;
  - nullable additive columns.
- `standards/backend/models.md`: plain FK-id columns across modules, string-backed enums via `_enum_column`, no `relationship()` in groups, `version_id_col` awareness.
- `standards/backend/security.md`: a matrix row with first-match order and a test, organizer checks in the service, 404 before 403.
- `standards/backend/api.md`: responses with storage-derived URLs built in the service/queries layer, `null` URLs without storage, no `model_validate(orm)` in the router.
- `standards/backend/queries.md`: no N+1, correlated subqueries inside the existing statements, `count_queries` pins.
- `standards/global/error-handling.md`: `mapped_transaction_conflicts`, Polish user messages, typed exceptions.
- `standards/global/minimal-implementation.md`: no plugin `done` payload change, no notification, no AI scan, no extra endpoints.
- `standards/backend/time.md`: audit timestamps (`scene_updated_at`) are naive UTC via `datetime.utcnow()`.
- `standards/frontend/components.md`: feature code in `features/scenes`, router only through the facade, component modules export only components, server-safe rendering.
- `standards/frontend/accessibility.md`: ModalSheet focus trap, Esc and focus return, `ConfirmDeleteDialog` with Polish labels, `useRegisterOpenSheet`, `useNavigationGuard` for unsaved work, the radiogroup picker.
- `standards/frontend/data-fetching.md`: the TanStack hook in `src/hooks/`, prefix keys, mutations awaiting invalidation, the app-shaped return.
- `standards/testing/backend-testing.md` and `standards/testing/frontend-testing.md`: exact key sets, typed fixtures, `leaf_category_ids` where relevant, test naming.
- Secrets: no environment dumps in tasks or reports; presence checks only.

## Out of Scope
- An AI prompt generator for backgrounds; a scene editor for regular users; event scenes.
- A notification (bell or e-mail) to the organizer after a takedown.
- AI or cron scanning of scene media, and any change in `../group-thing-ai`.
- A per-viewer personalisation of search beyond existing row visibility.
- Storing original file names of scene images.
- Changes to the admin scene template editor or its API.
- Editing a term's scene during term creation („Dostosuj” on create forms).

## Success Criteria
- Acceptance criteria 16–24 pass, manually and through the listed tests.
- Statement budgets are unchanged: search ≤ 7 per mode; `LAYOUT_BUDGETS`; one statement per batched group/term scene read.
- No PRIVATE own image appears in any response for a non-member (privacy tests).
- Migrations 0119/0120 round-trip cleanly, and the downgrade stages every scene file for deletion.
- The admin template editor and the profile/organization media flows behave exactly as before (their existing tests are green).
