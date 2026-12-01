# Code Review Report: Re-verification (cycle 2)

**Date**: 2026-12-01
**Path**: `git diff 9ac81b3` + untracked files (`.maister/tasks/*` skipped), with a focus on the cycle-1 fixes
**Scope**: all
**Status**: ⚠️ Issues Found (no critical)

## TL;DR
- W2 and W3 are resolved. W1 is reduced but not removed: storage calls under the locks are now bounded, but the worst case per call (about 95 s) is longer than nginx's default 60 s `proxy_read_timeout`.
- No new deadlock. Every scene writer and `moderation.decide` take the owner-party lock first. The sweep uses `SKIP LOCKED` and waits on nothing a scene writer holds.
- C1 holds for the saved scene: nothing is sent without an explicit pick. New warning: a pick made *before* opening the editor is still sent after the editor customized the scene, so the form can silently discard that work without the confirm the UI promises.
- The nginx location is correct: the regex location wins over the `/api/` prefix, with the same `proxy_pass`, body limit and inherited headers, and it shadows nothing else. The modal's title and focus changes are accessible.

## Key Decisions
- **W2 was already partly closed in cycle 1.** `moderation.decide` calls `lock_parent = media_service.lock_media_parent` (`app/moderation/service.py:332-334`, `app/media/service.py:535-543`), which takes `lock_owner` on the media owner, the group party, before it locks the row. App-side decisions were therefore already serialized against copy-on-write. The new `FOR SHARE` (`app/media/service.py:711-712`) also covers writers that bypass the owner lock, such as the VPS B moderation cron. It relies on PostgreSQL READ COMMITTED re-checking the `status == APPROVED` qual on the locked row version.
- **Lock order, re-traced after the `FOR NO KEY UPDATE` switch.** NO KEY UPDATE still conflicts with itself, so the owner-level serialization is unchanged. The order on each path:
  - scene write (`scene.py:171-200`): owner → target row `FOR NO KEY UPDATE` → group `FOR SHARE` (copy) → source media `FOR SHARE`
  - group PATCH (`circles.py:325-339`): owner → group → template `FOR SHARE`
  - decide: owner → media `FOR UPDATE`
  - admin delete: owner → media

  The only other party lock (`groups/infrastructure/repository.py:811`) is the same NO KEY UPDATE mode. No cycle was found.
- **The sweep** (`media/service.py:245-283`) locks only superseded rows, with `SKIP LOCKED`, then inserts outbox rows and commits. It passes over rows held `FOR SHARE` by a copy. A copy can wait for a sweep's short transaction to finish (and then skips the deleted row), but the sweep never waits on a copy, so they cannot deadlock.
- **C1 holds for the saved scene.**
  - Term: `TermEditDraft.scenePick` sends `scene_template_id` only for `template`/`group` picks (`TermEditForm.tsx:206-208`) and resets to `saved` after saving (`:225-226`).
  - Group: the PATCH always sends the seeded `sceneTemplateId` (`AppDataContext.tsx:682,709`). This is safe because no scene write changes `groups.scene_template_id` (only the PATCH does, `circles.py:298-313`), and the backend acts only on a *different* value.
  - The confirms are kept: a template change on an own layout (group `GroupEditView.tsx:40-44`, term `TermEditForm.tsx:113-115`), and „Jak w grupie” on a customized term (`:99-106`). Restore confirms and saves at once (`SceneCustomizeControls.tsx:153-165`).
- **Modal accessibility.**
  - The dialog name stays the full `aria-label` (`SceneEditorModal.tsx:183`). The phone/desktop title spans are toggled with CSS `display`, so only one is exposed.
  - `focusDone` picks the rendered „Gotowe” via `getClientRects()` and falls back to the header one.
  - The sentinels send Shift+Tab out of the iframe to „Gotowe” and Tab to ✕.
  - The save status is a `role="status"` region.
- **nginx** (`src/frontend/nginx.conf:75-83`): `location ~ ^/api/(groups|terms)/[^/]+/scene/(background|avatar)$` is the only regex that matches these paths. Regex locations take precedence over the non-`^~` `/api/` prefix. It has the same `proxy_pass http://backend:8080`, the same `client_max_body_size 16m`, and the server-level `proxy_set_header` and `token_safe` access log (no location overrides them). `/scene` (GET/PUT) and `/scene/custom` (DELETE) do not match and stay on `/api/`. A 429 returns the backend's JSON envelope, and the plugin treats it as an ordinary error: the request is kept for „Ponów” (`useSceneAutosave.ts:115-118`).
- **Storage retries on normal uploads.** The new config is stricter than botocore's defaults (60 s connect, 60 s read, legacy mode with 5 attempts): 5 s connect, 30 s read, standard mode with 3 attempts. A retried PUT rewrites the same key, so it is idempotent. Item, profile and outbox deletes get fewer transient retries, and the outbox retries on its own. No functional regression.

## Open Questions / Risks
- When nginx answers 504 after 60 s but the backend later commits, the plugin sees an error. „Ponów” then resends the operation:
  - A PUT carries the stale token and gets a 409 „conflict”, which falsely tells the organizer that someone else changed the scene.
  - An upload gets a 409 duplicate and is dropped. The image is in fact saved.

  This was possible before as well, but the bounded worst case (about 95 s per storage call) still exceeds 60 s. See W1.
- The `scene_uploads` limit is per client IP: 6/min with a burst of 3, shared by POST and DELETE on both slots. Organizers behind a carrier-grade NAT (shared mobile IPs) or one office IP share that budget.

## Status of Previous Findings

| ID | Status | Evidence |
|----|--------|----------|
| W1 storage I/O under locks | **Residual (reduced)** | Bounded by `connect_timeout=5`, `read_timeout=30`, `total_max_attempts=3` in standard mode (`app/storage/service.py:23-25,68-72`; test `tests/test_storage_client.py`). The copy still runs under the owner, term and group locks (`scene.py:215-243`, `media/service.py:735-740`). Worst case: about 3 × 30 s plus backoff per hanging call before the first error aborts the copy, which is more than nginx's 60 s default. |
| W2 copy vs concurrent rejection | **Resolved** | `media/service.py:701-715`: `.with_for_update(read=True)` with `populate_existing`. App-side decisions were also already serialized by `lock_media_parent` → `lock_owner` (`moderation/service.py:332-334`). |
| W3 `lock_owner` FOR UPDATE | **Resolved** | `media/service.py:285-292`: `.with_for_update(key_share=True)`, with a docstring explaining why. |
| I1 wasted copy on first upload | Residual | `scene.py:341` still copies every kind before `upload_media` retires the copy of the slot being uploaded. |
| I2 misleading duplicate 409 | Residual (the UX is softened) | Same cause as I1. The plugin now drops a 409 upload and keeps queued PUTs (`useSceneAutosave.ts:108-122`). |
| I3 repeated correlated subqueries | Residual | `scenes/queries.py` has not changed in this respect. |
| I4 RESTRICT FKs | Residual (documentation only) | `0120_scene_media.py`. |
| I5 orphaned files after soft delete | Residual (accepted risk) | No sweep was added. |
| I6 body 400 before 404/403 | Residual (no action) | Standard FastAPI behaviour. |
| I7 restore `rollback` asymmetry | Residual | `scene.py:393`. |
| I8 always-enabled organizer read | Residual | `SceneCustomizeControls.tsx:80` passes `true` for both group and term. It is harmless because both edit views render only for led groups. |

## Summary
- **Critical**: 0
- **Warnings**: 2 (1 new, 1 residual)
- **Info**: 4 new (+ 7 residual)

## Critical Issues
None.

## Warnings

### W4 (new). A pick made before opening the editor is sent after the editor customized the scene, discarding that work with no confirm
- **Location**:
  - `src/frontend/src/features/terms/TermEditForm.tsx:93-116` (`change`), together with `:206-208` (submit)
  - `src/frontend/src/features/groups/GroupEditView.tsx:38-45`, together with `features/panel/AppDataContext.tsx:709`
  - `src/frontend/src/features/scenes/SceneCustomizeControls.tsx:88-96` (opens the editor without touching the pick)
- **Description**: The confirms run only at pick time, against the scene as it was then.
  - **Term**: on a term with its own template that is not customized, the organizer picks „Jak w grupie” (no confirm, `pick = group`) or a different template (no confirm, `replacesOwnLayout` is false). They then click „Dostosuj” and set seats or upload a background. The editor saves this to the server, and closing refreshes the term and the organizer scene. „Zapisz” then sends `scene_template_id: null` (or the other id).
    - With `null`, the term resets to the group scene and its images are deleted.
    - With another id, the custom layout is cleared (`circles.py:332`-style logic in terms).

    Neither confirm („Wrócić do sceny grupy?” / „Zmienić szablon?”) was shown for the work just done.
  - **Group**: picking template B, then customizing in the editor (which works on the saved template A), then „Zapisz” silently replaces the new layout.

  The picker does show the stale pick as checked, but the editor's own UI implied the changes were saved. This loses data without the confirm the spec requires (R6.1/R6.2 and the „Jak w grupie” confirm).
- **Fixable**: true
- **Suggestion**: Pick the simplest option:
  - Reset the pick when the editor closes (term: `onPick(SAVED_SCENE_PICK)`; group: reset `sceneTemplateId` to the refreshed `group.scene_template_id`), so the editor's result becomes the form's value.
  - Or disable „Dostosuj” while an unsaved scene pick differs from the saved one, with a hint such as „Zapisz najpierw wybór sceny”.
  - Or re-run the confirm in submit when the refreshed organizer scene `isCustomScene`/`replacesOwnLayout` and the pick would discard it.

  Add a test to `TermEditFormScene.test.tsx` / `GroupFormScene.test.tsx` covering: pick, then editor customization (mock the organizer scene to become customized), then save, expecting a confirm or no `scene_template_id`.

### W1 (residual). Storage I/O under locks: bounded, but beyond the proxy timeout
- **Location**: `src/backend/app/storage/service.py:23-25,68-72`; `src/backend/app/media/service.py:735-740`; `src/backend/app/groups/application/scene.py:215-243,341`
- **Description**: The new limits stop unbounded hangs. A copy still runs up to 4 GETs and 4 PUTs in sequence under the locks. A single hanging call can hold them for about 3 × 30 s plus standard-mode backoff (about 95 s) before the first failure aborts the copy. That exceeds nginx's default `proxy_read_timeout` of 60 s (not overridden in `nginx.conf:75-95`), which leads to the misleading 504 → retry → 409 sequence described under Open Questions. Normal uploads, where `upload_media` stores outside the lock, are unaffected.
- **Fixable**: true for the bound; false for the structural move
- **Suggestion**: Do one of the following:
  - Bound the copy path more tightly, for example a per-call `asyncio.wait_for` around `storage.get`/`put` in `copy_scene_media`, or `read_timeout` of 10 s with 2 attempts, so the worst case stays under 60 s.
  - Or set `proxy_read_timeout 120s` on the scene locations.

  The structural fix from cycle 1 still stands: copy outside the locks, then re-check under them and insert.

## Informational

### I9 (new). The `FOR SHARE` source select has no `ORDER BY`
- **Location**: `src/backend/app/media/service.py:701-715`
- **Description**: The app-side lockers (decide, admin delete) take the owner lock first and the sweep skips locked rows, so neither can deadlock with this select. An external writer that does not take the owner lock and updates several media rows in one statement (the VPS B moderation cron) could lock them in the opposite order. That deadlock would surface as 40P01, which becomes a 409 through `mapped_transaction_conflicts`, so it is rare and recoverable. The select also locks superseded APPROVED rows it does not copy.
- **Fixable**: true
- **Suggestion**: Add `.order_by(Media.id)`, matching the sweep's `id` order. Optionally restrict the select to the newest row per kind (`DISTINCT ON (kind)`) before locking.

### I10 (new). `ModalSheet` dialog is unnamed when `title` is a node and `ariaLabel` is omitted
- **Location**: `src/frontend/src/components/shared/ModalSheet.tsx:76`
- **Description**: `aria-label` falls back to `undefined` for a non-string title. The only caller that passes a node (`SceneEditorModal.tsx:183`) also passes `ariaLabel`, so nothing is broken today. A future caller would only get the doc-comment warning.
- **Fixable**: true
- **Suggestion**: Give the `<h3>` an id (`useId`) and use `aria-labelledby` when `ariaLabel` is absent. That makes it correct by construction.

### I11 (new). The scene upload rate limit may hit an active editor session
- **Location**: `src/frontend/nginx.conf:9,77-80`
- **Description**: The budget is 6/min with a burst of 3, per IP, shared by POST and DELETE on both slots and by every organizer behind that IP. An organizer who tries a few backgrounds, removes one and sets an avatar within a minute gets a 429. The plugin keeps the operation for „Ponów” and shows „Za dużo zapytań…”, so nothing is lost.
- **Fixable**: true
- **Suggestion**: Consider `burst=6`, or keying by `$http_authorization` hash plus IP. Otherwise, document the limit in the 0115–0118/0119–0120 runbook.

### I12 (new). The host restore copy derives „keeps template” from `term.scene_template_id`, the plugin from `own_template_id`
- **Location**: `src/frontend/src/features/terms/TermEditForm.tsx:92`; `plugins/scenes/src/pages/CustomizePage.tsx:83`
- **Description**: The two sources agree once the term query is refreshed (`TERM_KEY` is invalidated on editor close, `invalidateSceneQueries.ts:11-19`). The host still reads one field earlier, so there is a short window right after a copy-on-write where the host body can say „wraca do sceny grupy” for a term that now has a pinned template.
- **Fixable**: true
- **Suggestion**: Use `scene.own_template_id !== null` inside `SceneCustomizeControls` for the term, so host and plugin share one source.

## Metrics
- Max function length (changed code): unchanged, about 70 lines (`terms.py::update_term`). `SceneEditorModal` is 240 lines in total, and its longest function is the component body.
- Max nesting depth: 3
- Potential vulnerabilities: 0. The moderation-bypass race (W2) is closed.
- N+1 query risks: 0
- Deadlock cycles found: 0, after tracing scene write, group PATCH, term PATCH, decide, admin delete, sweep and `lock_owner` callers.

## Prioritized Recommendations
1. W4: reset or re-confirm a pending scene pick after the editor closes (term and group forms), and add a regression test.
2. W1: bring the worst-case copy time under nginx's 60 s, either with tighter per-call bounds on the copy path or a longer `proxy_read_timeout` on the scene routes.
3. I9: add `ORDER BY Media.id` to the `FOR SHARE` select.
4. I10–I12: small hardening. Then the cycle-1 info items I1/I2 (skip copying the slot being uploaded) and I4/I5 (runbook notes).
