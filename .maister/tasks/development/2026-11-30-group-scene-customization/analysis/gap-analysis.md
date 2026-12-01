# Gap Analysis: Group scenes phase 2 (organizer scene customization)

## TL;DR
Phase 1 provides the template, resolution, editor and upload building blocks. Phase 2 needs:
- new scene columns on `groups`/`terms` (0119);
- target-scoped scene media in `app/media` (0120);
- organizer `/scene` endpoints, an owner-aware SQL resolution rule and viewer-aware PRIVATE gating in GET group/term and the public term;
- a panel-side plugin host, a `scene.editor` modal, and a `/customize` plugin page.

User decision 1 (no pre-moderation) makes extending `app/media` cheaper still. `upload_media` already writes APPROVED + public when moderation is off, and the admin `decide()` already supports takedown of APPROVED rows. Two real behaviour gaps remain open: what a term inherits at copy-on-write, and what "Jak w grupie" does on a customized term.

## Key Decisions
- **Scene media stay in `app/media`.** New kinds `SCENE_BACKGROUND`/`SCENE_AVATAR`, with the insert forced APPROVED and files public whatever `moderation_image_enabled` says. Takedown in `/admin/photos` already works: `moderation/service.py::decide` handles APPROVED→REJECTED, `set_public(False)`, and `after_media_decide` retires older slot rows, so the template image shows again.
- **Media target = two nullable FKs, `scene_group_id` / `scene_term_id`, ON DELETE RESTRICT.** A CHECK allows at most one, and requires exactly one for the scene kinds and none for the others. Unique and slot keys are extended with the target (`NULLS NOT DISTINCT`, PG18). `kind` is widened to `String(20)`. Terms are never hard-deleted (no `delete(Term)` anywhere) and groups are soft-deleted with an admin `/restore`, so RESTRICT is safe and keeps the media for a restore.
- **`owner_party_id` = the group's `party_id` for group and term scene media.** The existing `_lock_owner` (Party FOR UPDATE) serializes a group and its terms.
- **Dedicated `scene_updated_at`** on groups/terms is the editor's 409 token. Scene writes use a Core `update()`, so they don't bump the ORM `version_id_col` (`updated_at`) and cause spurious 409s on the group/term edit forms.
- **Template change clears `custom_layout` on the server** inside PATCH group/term (not only in the UI), and bumps `scene_updated_at`. Decision 3 applies: media and fit/dim stay.
- **Matrix:** GET `/scene` already falls under rows 26/32 (READ) and POST uploads under 27/33 (EDIT + `mcp:edit`). Only PUT/DELETE need new rows, placed next to the PATCH/DELETE group and term rows, with `("EDIT", "mcp:edit")` like those PATCH rows. The row-84 order test is unaffected.
- **Search needs no personalisation work.** `groups_visible_to`/`terms_visible_to` return a PRIVATE row only to its members and organizers (`group_ids_for`), so every PRIVATE row a viewer sees in search may show the custom images. The organization page lists PUBLIC groups only. The gating gap is in GET `/api/groups/{id}`, `/terms`, `/api/terms/{id}` and the public term view.
- **Exclude scene kinds** from `load_owner_media` (profile editor) and `copy_media`. Both already iterate `_SLOT_KINDS`/GALLERY only, so this means keeping scene kinds out of `_SLOT_KINDS`. Scene kinds get a target-partitioned slot path and their own sweep.
- **Moderation list owner name:** add an outer join to `groups` (through `scene_group_id`, or a term's group) in `_media_branch`, labelled e.g. "Scena: <group name>". Also add frontend `MEDIA_KIND_LABELS` entries; TypeScript forces them.
- **Migration downgrade is unguarded and lossy:** it stages `storage.objects_delete` outbox rows for scene media, deletes them, then narrows `kind`. This matches the 0115 precedent. The runbook covers `pg_dump` first.
- **`ModalSheet` gets a `size` variant** (wide on desktop, full-height on mobile). Close (✕/Esc/overlay) goes through the `saveState` guard. No separate sheet component.

## Open Questions / Risks
- **Copy-on-write for a term inheriting a customized group:** the term would lose the group's own background and avatar (critical decision 1).
- **"Jak w grupie" on a customized term:** with decision 3 taken literally, the term keeps its own images and stays the scene owner (critical decision 2).
- **No AI scan of scene media:** rows inserted APPROVED are never claimed by the VPS B cron, which claims PENDING only. Takedown relies on an admin browsing `/admin/photos` (important decision 1).
- **Statement budgets** (search ≤7, `LAYOUT_BUDGETS`, `count_queries` for terms): custom keys must be correlated scalar subqueries in the existing SELECTs. The budget tests pin this.
- **External repo `../group-thing-ai`:** verify `test_cronColumns_matchProductPhotos` and `REQUIRED_PRIVILEGES` after widening `kind` and adding the target columns. The cron does not filter by kind, but it never sees scene rows anyway.
- **Acceptance criterion 17** must be rewritten for decision 1. Proposed wording: "after upload, viewers allowed to see it see the own background at once; after an admin rejection, the template background shows again and the organizer sees «Odrzucone»".

## Summary
- **Risk Level**: Medium-High
- **Estimated Effort**: High (~40 files, 2 migrations, 3 code areas: backend, panel app, plugin)
- **Detected Characteristics**: modifies_existing_code, creates_new_entities, involves_data_operations, ui_heavy

## Task Characteristics
- Has reproducible defect: no
- Modifies existing code: yes
- Creates new entities: yes (new media kinds and targets, new endpoints, extension point, plugin page)
- Involves data operations: yes
- UI heavy: yes

## Gaps Identified

### Missing Features
- **Scene columns** on groups/terms: `custom_layout`, `custom_background_fit`, `custom_background_dim` (CHECK 0..60) and `scene_updated_at`. None exist (`groups/models.py` ~172, ~316).
- **Organizer API:** `GET`/`PUT /api/{groups|terms}/{id}/scene`, `POST`/`DELETE .../scene/background|avatar`, `DELETE .../scene/custom`. None exist.
- **`validate_dim`** in `scenes/domain/layout.py`. Absent.
- **Scene media kinds and target columns** in `media`. `MediaKind` has LOGO/AVATAR/COVER/GALLERY only, and `kind` is `String(10)`.
- **`scene.editor` extension point:** `extensionPoints.ts`, `CONTEXT_TYPE_PREFIX`, PluginFrame context `{target, id}`, the manifest entry and the `/customize` route. Absent.
- **Panel plugin message listener.** `PluginProvider` exists only in `admin/(shell)/layout.tsx`, and `usePluginMessageHandler` is test-only with no `onSaveState`/`onDone`.
- **"Dostosuj" button, "Dostosowano" badge, template-change `ConfirmDeleteDialog`.** Absent.
- **`SceneView` dim layer and seat pads; `Stage` dim.** Absent.
- **Plugin organizer page:** "Tło" section with upload/crop/dim/status, avatar status, and an autosave adapter. `useSceneAutosave` is hard-wired to the admin endpoints.
- **`UPLOAD_IMAGE_RULES` entry** `^/api/(groups|terms)/<uuid>/scene/(background|avatar)$` at 15 MB.

### Incomplete Features
- **`effective_template_id` / `scene_columns` / `scene_avatar`:** template-only today. They need:
  - the scene-owner rule (term has its own template, custom_* or own media → term; otherwise the group);
  - custom layout over the template layout;
  - custom APPROVED background with fit/dim;
  - the avatar chain custom avatar → custom background (its fit) → template avatar → template background;
  - a template-less scene when `custom_layout` is set (`scene_response_from_row` returns None without a template today).
- **`media` service helpers:** `_slot_filter`, `_prepare_slot`, `_reject_duplicate`, `retire_older_slot_rows`, `after_media_decide`, `_DUPLICATE_MESSAGES` (KeyError on a new kind) and `_KIND_ORDER` are keyed by `(owner_party_id, kind)`, so a group and its terms would collide.
- **GET group/terms/term and `public_view`:** READ-only routes. Custom media of PRIVATE groups must be gated per viewer (decision 4).
- **Moderation list:** blank owner name for a group party (`_media_branch` joins Organization/UserProfile only).
- **`ScenePicker` / PATCH group/term:** template change must clear `custom_layout` and warn first.
- **Plugin SDK:** `done(payload)` must carry `{saved: true}`, and `PluginContext` needs `target`/`id`.

### Behavioral Changes Needed
- **Template change on a customized owner:** from "only the template id changes" to "custom layout cleared after confirmation, media kept".
- **Admin template layout edits:** from "affect all users of the template" to "skip owners with `custom_layout`" (copy-on-write).
- **Scene media:** from "media is party-slot-scoped" to "scene media is target-scoped and always APPROVED at insert".

## User Journey Impact Assessment

| Persona | Journey | Current | After | Assessment |
|---|---|---|---|---|
| Organizer (group) | Panel → group edit → picker → "Dostosuj" → modal editor → autosave → ✕/done | Picker only | +1 click from the edit form | ✅ reachability, discoverability 7/10 (button beside the picker) |
| Organizer (term) | Term edit → "Dostosuj" (not on create) | Picker only | Same, edit only | ⚠️ not discoverable while creating a term. Accepted by the spec, since the term doesn't exist yet |
| Organizer | Change template on a customized scene | Silent | Confirm dialog, layout reset | ✅ |
| Organizer | Sees an "Odrzucone" status | n/a | In the editor's Tło/Awatar sections only | ⚠️ the organizer learns of a takedown only when reopening the editor (no notification). Acceptable, noted |
| Member (PRIVATE) | Group/term views, search | Template | Own images | ✅ needs gating in GET group/term |
| Non-member / anonymous | Public term, GET by id | Template | Template for PRIVATE, own images for PUBLIC | ✅ only once gating is added (today it would leak) |
| Participant / other organizer | Edit forms | No picker | No "Dostosuj", 403 on API | ✅ |
| Admin | `/admin/photos` → filter → reject | Profile/org media | + scene media, labelled with the group name | ⚠️ never in the PENDING queue: the admin must browse "all" |

Discoverability 6/10 before (picker only) → 7/10 after. Flow integration is positive: the editor opens in place in a modal, with no navigation away from the form.

## Data Lifecycle Analysis

### Entity: Scene customization (columns on group/term)

| Operation | Backend | UI | Access | Status |
|---|---|---|---|---|
| CREATE (first edit, copy-on-write) | missing: PUT `/scene` | missing: plugin `/customize` | missing: "Dostosuj" | ❌ planned |
| READ | partial: `load_*_scenes` template-only | `SceneView` without dim/pads | All render sites exist (TermVisualization, GroupVisualization, search tiles, GroupCard) | ⚠️ |
| UPDATE | missing | missing | missing | ❌ planned |
| DELETE ("Przywróć szablon") | missing: DELETE `/scene/custom` | missing | missing | ❌ planned |

### Entity: Scene media (background / avatar)

| Operation | Backend | UI | Access | Status |
|---|---|---|---|---|
| CREATE (upload) | `upload_media` exists but is not target-aware | missing plugin Tło section; AvatarSection exists (admin) | Plugin through the host `uploadImage` allowlist (missing entry) | ❌ planned |
| READ | missing in the resolution SQL | Rendered through `SceneView`/`SceneAvatar` | All render sites | ❌ planned |
| UPDATE (replace) | slot replace via `_prepare_slot` + `retire_older_slot_rows` (needs target) | Re-upload | Plugin | ❌ planned |
| DELETE (owner: "Użyj tła sceny" / restore) | missing endpoints | missing | Plugin | ❌ planned |
| DELETE / REJECT (admin) | `decide()` and `delete_media_as_admin` work generically | `/admin/photos` | Exists; needs label and owner name | ⚠️ |

**Completeness:** about 25% today (only the generic media and moderation plumbing exists). All four operations are in the task scope, so nothing is orphaned once the scope is delivered. The risk is **partial delivery** (e.g. backend without the panel listener), which would leave CREATE without user access.

**Lifecycle edge cases:**
- **Replace:** APPROVED at insert → `retire_older_slot_rows` deletes the previous row and stages its files. At most one APPROVED per target slot. Duplicate sha → 409, per target.
- **Reject (takedown):** the row becomes REJECTED with private files. `after_media_decide` retires older rows, the template image returns, and the organizer sees "Odrzucone". A new upload deletes the REJECTED row (`_prepare_slot`).
- **Restore template:** clears the columns, deletes all scene media rows of the target, and stages outbox deletes in one transaction under the group party lock.
- **Template change:** clears `custom_layout` only (decision 3).
- **Group soft delete:** rows and files stay (RESTRICT FK). The group 404s, so nothing renders. Admin `/restore` brings the scene back. Public URLs of the files stay reachable but unlinked, which is accepted (same for profile media of deleted entities).
- **Term:** never hard-deleted, so no handling is needed.
- **Sweep:** `sweep_superseded_media` filters `_SLOT_KINDS`. It needs a target-partitioned branch for scene kinds, or the scene kinds must be added with the target in the partition.
- **Downgrade:** stage outbox deletes, delete scene rows, drop targets, narrow `kind`, drop columns. The `test_scene_migrations.py` helpers (`_staged_key_sets`) cover this.

**Missing touchpoints:**
- none for data;
- the takedown notification to the organizer is not in scope (see the user-journey table).

## Issues Requiring Decisions

### Critical
1. **Copy-on-write of a term under a customized group.** The resolved group scene a term inherits can include the group's own background and avatar. Once the term becomes the owner (its first edit), the owner rule takes the term's own media only, so the term would suddenly show the template background.
   - Options:
     - **(A, recommended)** copy the group's fit/dim and its APPROVED scene media (fresh files, via the `copy_media` storage get/put pattern) onto the term at copy-on-write, so the term starts identical;
     - (B) element-wise fallback for images: term media → group media → template (simpler, but a term that picked another template would show the group's background on it);
     - (C) accept the jump to template images.
   - Recommendation: A. It is what "kopia rozstrzygniętego układu" implies for the whole scene, and AC 19 ("pozostałe terminy dalej dziedziczą") is unaffected.
2. **"Jak w grupie" on a customized term.** With decision 3 (a template change clears only the layout), choosing "Jak w grupie" keeps the term's own images, so the term stays the scene owner and does not return to the group scene (phase 1 AC 13).
   - Options:
     - **(A, recommended)** "Jak w grupie" on a customized term = full reset of the term (layout, fit/dim, media via outbox), with a confirm text that names the images;
     - (B) apply decision 3 literally (only the layout cleared; the term keeps its images over the group's template).
   - Recommendation: A. It keeps AC 13's meaning, and decision 3 stays valid for switching to another named template.

### Important
1. **No automated scan of scene media.** The cron claims PENDING only, so APPROVED-at-insert rows are never AI-checked, and admins see them only by browsing `/admin/photos` (not in the review queue).
   - Options:
     - **(A, recommended)** accept: admin browsing with a "Sceny" kind label, documented as an accepted risk;
     - (B) add a post-hoc scan flag and a cron change in `../group-thing-ai` (scope expansion into the external repo).
   - Default: A.
2. **Media model.** The §12 question, re-evaluated under decision 1.
   - Options:
     - **(A, recommended)** extend `app/media` with target columns. Takedown, list, audit, `set_public` and the outbox come for free, and the APPROVED-at-insert path already exists;
     - (B) template-style key columns on groups/terms plus a new moderation subject (new takedown, list branch and audit plumbing, more code).
   - Default: A. Cost: making the media slot helpers target-aware and migration 0120.
3. **Where the panel plugin listener lives.**
   - Options:
     - **(A, recommended)** inside the `scene.editor` modal through an extended `usePluginMessageHandler` (`onSaveState`, `onDone`). It is mounted only while the modal is open, so there is one per page by construction;
     - (B) a `PluginProvider` in the panel layout, which is always on and needs `saveState`/`done` routing to the modal.
   - Default: A. No other panel extension point is active yet.
4. **Organizer mode in the plugin.**
   - Options:
     - **(A, recommended)** a separate `/customize` page composed from `SceneEditor`/`Stage`/`AvatarSection` plus a new Tło section, and `useSceneAutosave` with an injected adapter;
     - (B) a `mode` prop in `SceneEditor` that branches the metadata and the sections.
   - Default: A. The admin page stays untouched, and the plugin route matches the manifest path.

## Recommendations
- Split the migrations:
  - 0119: group/term columns plus `ck_*_custom_background_dim_range`;
  - 0120: media `kind` widening, target FKs, CHECK, rebuilt unique indexes.
  - Both use `SET LOCAL lock_timeout`, a round-trip test and outbox staging on downgrade.
- Resolve the owner, layout, background, dim and avatar in one SQL helper next to `effective_template_id`, with correlated `_newest_approved_key`-style subqueries per target. Feed groups, the organization page and search from it, with the budget tests unchanged.
- Gate custom images in `_group_response`, `_term_responses` and `public_view` with `group_ids_for(viewer)` membership. Search needs no change.
- Organizer service:
  - validate → `mapped_transaction_conflicts` → 404 → `is_active_group_organizer` 403;
  - lock order: group party → term/group row → compare `scene_updated_at` → Core update;
  - copy-on-write pins the effective template on a term.
- Frontend:
  - `SCENE_EDITOR` point, `ModalSheet size`, modal-scoped handler;
  - `done` → `load({silent:true})` plus invalidation of `TERM_KEY`/`GROUP_TERMS_KEY`/`SEARCH_KEY`;
  - `SceneView` dim/pads, badge, confirm.
- Docs: rewrite AC 17 and §10.2/§10.3 PENDING text per decision 1; add a 0119–0120 runbook (pg_dump, backend+web+nginx together, manifest re-registration with `scene.editor`); update CHANGELOG and INDEX.

## Risk Assessment
- **Complexity Risk:** High. Shared `media` helpers, owner resolution in hot read SQL, and three code areas.
- **Integration Risk:** Medium. External cron schema check; the plugin host in a new layout; manifest re-registration.
- **Regression Risk:** Medium-High:
  - profile/organization media slots (the key change);
  - search/organization-page statement budgets;
  - PATCH group/term (template change side effect);
  - `version_id_col` interplay.

  Mitigation: the existing tests (`test_media_*`, `test_search_scenes.py`, `test_organizer_page_queries.py`, `test_term_scenes.py`).
