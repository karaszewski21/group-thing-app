# Code Review Report

**Date**: 2026-12-01
**Path**: `git diff 9ac81b3` + untracked phase-2 files (group scene customization), `.maister/tasks/*` skipped
**Scope**: all (quality, security, performance, best practices)
**Status**: ⚠️ Issues Found (no critical)

## TL;DR
- No critical issues: authorization (404 → 403 → 400 → 409, organizer-only, matrix row 85), the PRIVATE image gate, the upload allowlist and the migrations hold up.
- Main warnings: (1) copy-on-write does object-storage I/O while it holds the group party's `FOR UPDATE` lock and the term row lock; (2) a narrow race lets copy-on-write copy a group image that an admin is rejecting at the same moment; (3) `lock_owner` uses `FOR UPDATE` on `parties`, which the project's own featured-items note warns against.
- Everything else is info-level: wasteful copies, orphaned public files of soft-deleted groups, RESTRICT FKs that a future hard delete must handle.

## Key Decisions (verified as implemented)
- **Check order** `scene.authorize` → `_resolve` (404 for a missing or soft-deleted group, or a term of one) → `is_active_group_organizer` (403, no ADMIN bypass) → validators (400) → locks → token compare (409). The router authorizes before it reads the upload (`file.read(MAX_UPLOAD_BYTES + 1)`), and `images.process_upload` enforces the 15 MB limit and the pixel cap. nginx `client_max_body_size 16m` bounds the multipart spool.
- **Matrix row 85** (`PUT|DELETE ^/api/(groups|terms)/[^/]+/scene(/(background|avatar|custom))?$`, EDIT/mcp:edit). The GET and POST stay on rows 26/27/32/33. `DELETE /custom` is declared before `/{slot}`, and `slot` is a `Literal`.
- **PRIVATE gate.** `own_scene_media_visible_to` is applied in `load_group_scenes`/`load_term_scenes` (by viewer) and in `public_view` (PUBLIC or `include_private_content`). It is ungated only in `list_owner_public_groups` (PUBLIC-only filter confirmed) and in search (rows already member-filtered). The organizer editor GET is organizer-only.
- **Lock order** is the same on every scene path: group party (`lock_owner`) → target row `FOR NO KEY UPDATE` → group `FOR SHARE` (copy) → template `FOR SHARE`. This holds for `scene.py::_lock`, `circles._lock_template_change`, `terms._lock_term_scene`/`_reset_to_group_scene` and `upload_media` + `on_locked`. Because every scene writer takes the party lock first, no lock cycle with the PATCH paths was found.
- **Copied-file cleanup.** `copy_scene_media` deletes its own partial copies on failure. `_copying_write` deletes the returned keys on any later failure. `upload_image.on_locked` deletes them if `_write` fails, and otherwise hands them to `upload_media`'s `keys`, which are deleted on rollback. No double delete and no leak on any path I traced.
- **Core scene writes** never bump the ORM `updated_at`, so the forms get no spurious 409. The editor token `scene_updated_at` is compared under the row lock.
- **Plugin trust.** The SDK context parser drops a `target` that is not `group`/`term` and an `id` that is not a string. The plugin `encodeURIComponent`s the id. `hostApp.fetch` rejects `..` and non-`/api/` paths. The upload rule is a UUID-anchored regex with a MIME allowlist and a 15 MB limit. The server re-checks the organizer on every call, so a forged context id only reaches what the user may already edit.
- **XSS.** Group, term and template names are rendered only as React text (host modal, plugin `restoreBody`, moderation card). No `dangerouslySetInnerHTML`/`innerHTML`/`eval` in the changed code.
- **Migrations.** 0119 adds additive nullable columns + CHECKs with `lock_timeout`, and has a plain lossy downgrade. 0120 widens `kind` (metadata-only for VARCHAR), adds the FKs and partial indexes, and rebuilds the unique and pending-slot indexes `NULLS NOT DISTINCT`. Its downgrade stages outbox deletes for both renditions before deleting the scene rows, and restores the old index shapes. Profile rows cannot violate the restored constraint.

## Open Questions / Risks
- Scene files are stored `public=True`, so the PRIVATE gate hides keys but does not protect the files: anyone holding a URL (an ex-member, a leaked link) can still fetch them. This is accepted in spec M5/AC 17, but worth keeping in `architecture.md`'s accepted-risk list explicitly as "URL-obscurity only".
- Scene media of soft-deleted groups, and of their terms, keep their public files indefinitely. No sweep covers them.

## Summary
- **Critical**: 0
- **Warnings**: 3
- **Info**: 8

## Critical Issues
None.

## Warnings

### W1. Object-storage I/O inside the party lock and the row locks during copy-on-write
- **Location**: `src/backend/app/media/service.py` (`copy_scene_media`, the `storage.get`/`storage.put` loop), called from `src/backend/app/groups/application/scene.py:226-242` (`_copy_on_write`) under `_lock` (scene.py:172-200), and from `upload_image.on_locked` (scene.py:338-346) inside `upload_media` after `_lock_owner`.
- **Description**: A term's first scene write downloads and re-uploads up to 4 renditions (2 kinds × 2 sizes) from object storage while holding:
  - the group party `FOR UPDATE`,
  - the term `FOR NO KEY UPDATE`,
  - the group `FOR SHARE`.
  
  This contradicts `upload_media`'s own contract ("no object-storage I/O under the lock"). A slow or unavailable Spaces endpoint holds these locks for seconds, and with 10 s+ client timeouts possibly much longer. The blocked work:
  - every other scene write of the group and its terms,
  - group PATCHes (`FOR NO KEY UPDATE` on the group conflicts with `FOR SHARE`),
  - any insert whose FK references the group's party (KEY SHARE conflicts with `FOR UPDATE`, see W3).
- **Fixable**: false (design trade-off)
- **Suggestion**: Do the copy in two steps:
  1. Read the newest APPROVED source rows in a short read transaction, and server-side copy the objects with no locks held (S3 `CopyObject` if `ObjectStorage` can gain it, otherwise get/put).
  2. Then take the locks, re-check under them that the source rows are still the newest APPROVED ones (and the term still inherits), and insert the rows. Delete the copied objects if the re-check fails.
  
  At minimum, put a per-call timeout on `storage.get`/`put` used here.

### W2. Copy-on-write can resurrect a just-rejected group image
- **Location**: `src/backend/app/media/service.py` `copy_scene_media` (the `select(Media)… status == APPROVED` read without a row lock); the moderation `decide` path (`app/moderation/service.py`) locks only the media row, not the owner party.
- **Description**: Two transactions overlap:
  - **Copy-on-write**: reads the group's APPROVED background under the party lock but without locking the media row.
  - **Admin**: rejects that background at the same time, under its own row lock, and commits.
  
  The copy then commits a fresh APPROVED copy with public files on the term. The rejected content stays visible on that term until it is found and rejected separately. The window is small, but the outcome is moderation bypass of exactly the content an admin removed.
- **Fixable**: true
- **Suggestion**: Lock the source rows in `copy_scene_media` with `.with_for_update(read=True)` (`FOR SHARE`). A concurrent `decide` then either waits for the copy, or the copy sees `REJECTED` and skips the row. Alternatively, take `lock_owner` in `after_media_decide` for scene kinds.

### W3. `lock_owner` takes `FOR UPDATE` on `parties`; the project's own guidance says `FOR NO KEY UPDATE`
- **Location**: `src/backend/app/media/service.py` `lock_owner` (`select(Party.id)….with_for_update()`), now used for group parties by every scene write (`scene.py:176`, `circles.py::_lock_template_change`, `terms.py::_lock_term_scene`).
- **Description**: The featured-items design (INDEX.md, migrations 0113–0114) documents that `FOR UPDATE` on `Party` conflicts with the `FOR KEY SHARE` taken by every insert referencing that party, and chose `FOR NO KEY UPDATE` for that reason. The media lock predates this change, but it now also covers group parties and the term/group PATCH paths, and is held during storage I/O (W1). Inserts referencing the group's party block for the whole scene write, for example `group_roles`, notifications, outbox/messaging rows keyed by the group party, or a new scene `media` row in another transaction. The lock order stays consistent, so this causes waits rather than deadlocks. But any future path that takes KEY SHARE on the party and then a row lock the scene writer holds would deadlock.
- **Fixable**: true
- **Suggestion**: Switch `lock_owner` to `.with_for_update(key_share=True)` (`FOR NO KEY UPDATE`). It still serializes media writers against each other, because NO KEY UPDATE conflicts with itself, and it stops blocking FK inserts. Run the media/scene concurrency tests afterwards.

## Informational

### I1. Wasted copy when the first write of an inheriting term is an upload of the same slot
- **Location**: `src/backend/app/groups/application/scene.py:338-346` + `media/service.py::upload_media` (`_prepare_slot` / `retire_older_slot_rows`)
- **Description**: Uploading a background to an inheriting term first copies the group's background (2 GET + 2 PUT under locks), then immediately retires that copy and stages its files for deletion through the outbox.
- **Fixable**: true
- **Suggestion**: Pass the slot being uploaded to `_copy_on_write` and skip copying that kind.

### I2. Uploading the group's own image to an inheriting term returns 409 „To zdjęcie jest już dodane jako tło sceny.”
- **Location**: `media/service.py::_reject_duplicate` via `_prepare_slot` after the copy-on-write.
- **Description**: The copy carries the group image's `content_sha256`, so dedup rejects re-uploading the same file to the term. Rollback cleans up correctly. The message is misleading because the organizer never added it to the term.
- **Fixable**: true
- **Suggestion**: Same fix as I1, or treat an identical-hash upload as an idempotent success.

### I3. Correlated subqueries repeated per row in the owner rule
- **Location**: `src/backend/app/scenes/queries.py:69-122` (`owner_scene_columns`, `_owner`, `term_owns_scene`)
- **Description**: For term reads, `term_owns_scene` (which includes an `EXISTS` on `media`) is re-emitted inside each `CASE`: about 6 times per row, plus 4 `newest_approved_scene_key` scalar subqueries. The partial indexes `ix_media_scene_term_id`/`ix_media_scene_group_id` keep each lookup cheap and the statement count stays at 1. Search term pages (≤ page size) multiply this.
- **Fixable**: true
- **Suggestion**: Optional. Compute `owns` once in a LATERAL/CTE, or select it as a column and branch in Python. Measure search p95 before and after if search pages grow.

### I4. RESTRICT FKs on `media.scene_group_id` / `scene_term_id`
- **Location**: `alembic/versions/0120_scene_media.py:130-133`, `app/media/models.py`
- **Description**: No code hard-deletes groups or terms today (grep confirms), so this is safe. A future purge, account deletion or test cleanup will fail with an IntegrityError unless it deletes the scene media first, with the outbox file-delete staging.
- **Fixable**: false
- **Suggestion**: Note this in the 0120 runbook next to the `seeker_party_id` account-deletion note.

### I5. Orphaned public files after a group soft delete
- **Location**: `app/groups/application/circles.py` (group soft delete); no counterpart in the media sweep
- **Description**: Scene media of a soft-deleted group and of its terms stay in `media` with public files forever.
- **Fixable**: false
- **Suggestion**: Decide on retention. Either a sweep that stages file deletes N days after `deleted_at`, or accept it as a documented risk.

### I6. Request-body validation answers 400 before the 404/403 checks
- **Location**: `src/backend/app/groups/router/scene.py:60-70` (`UpdateOwnerSceneRequest` parsed by FastAPI before `_authorize`)
- **Description**: A malformed PUT body from a non-organizer, or for a missing target, gets 400 instead of 404/403. This is the standard FastAPI order and is consistent with other routes. It deviates only slightly from the "404 → 403 → 400" wording in the module docstring.
- **Fixable**: false
- **Suggestion**: None needed. Optionally clarify the docstring ("service-level 400s").

### I7. `restore_template` no-op branch issues an explicit `rollback` inside `mapped_transaction_conflicts`
- **Location**: `src/backend/app/groups/application/scene.py:389-392`
- **Description**: This is correct: it releases the locks with no write. The asymmetry with `_copying_write`, which catches and rolls back itself, makes the cleanup paths harder to follow.
- **Fixable**: true
- **Suggestion**: Optional. Route `restore_template` through `_copying_write`, with an `apply` that is a no-op for an inheriting term.

### I8. `useOrganizerScene("group", group.id, true)` is always enabled on the group edit screen
- **Location**: `src/frontend/src/features/groups/GroupEditView.tsx:48`
- **Description**: The term form gates its read, while this one always fires. A non-organizer reaching the edit view (for example an ADMIN via a URL) triggers a 403 read, which is handled as `error` and hidden. Harmless, but an extra request.
- **Fixable**: true
- **Suggestion**: Pass the organizer flag the view already knows, as the term form does.

## Metrics
- Max function length (changed code): ~70 lines (`terms.py::update_term`, lines 288–355); `scene.py` functions ≤ 45 lines
- Max nesting depth: 3
- Potential vulnerabilities: 1 moderation-bypass race (W2); 0 injection/XSS/authz gaps found
- N+1 query risks: 0. Scene loaders are one batched statement. Editor writes run ≈ 8–12 statements (authorize 3, lock 4, copy 2+, write 1, response 2).
- Statement budget of list/search reads: unchanged count (own-image columns are subqueries in the same statement)

## Prioritized Recommendations
1. W2: lock the source media rows `FOR SHARE` in `copy_scene_media` (one-line change, closes the moderation-bypass race).
2. W3: change `lock_owner` to `FOR NO KEY UPDATE` and re-run the media/scene concurrency tests.
3. W1: move object copying out of the lock (copy first, then re-check and insert under the locks), or at least bound storage calls with timeouts.
4. I1/I2: skip copying the slot being uploaded on an inheriting term's first upload.
5. I4/I5: document the RESTRICT FKs and the soft-delete retention of scene files in the 0120 runbook.
