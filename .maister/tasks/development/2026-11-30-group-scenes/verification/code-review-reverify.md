# Code Review Report: Re-verification (cycle 1)

**Date**: 2026-11-30
**Path**: `src/frontend/src/features/admin/SettingsPage.tsx`, `plugins/scenes/src/hooks/useSceneAutosave.ts`, `src/frontend/nginx.conf`, `docker-compose.yml` (plus a regression check of the earlier findings)
**Scope**: all (fix re-verification)
**Status**: ⚠️ Issues Found (no warnings left; 1 new info finding)

## TL;DR
- W1 (lost update in the admin Settings form) is **resolved**. The save now sends `seededAt`, the token the draft was seeded from. A foreign change seen while the form is dirty no longer moves that token, so the server answers 409. The admin's own avatar upload or delete moves the token to the write's response `updated_at` and leaves the draft alone, so there is no false 409. Both paths have tests, and all 11 `SettingsPage` tests pass.
- The `useSceneAutosave` mount effect posts `saveState("idle")`. The editor remounts on „Odśwież” (`key={loads}`), so the host's held "error" is cleared. All 6 autosave tests pass.
- nginx: `= /plugins/scenes` answers 301 with a relative `Location`. `/plugins/scenes/assets/` answers 404 for a missing hashed file and sets an immutable cache. Earlier I4 is resolved. Compose now builds `aj-frontend:latest` from `src/frontend/nginx.Dockerfile`, and `docker compose config --quiet` passes.
- One narrow lost-update window is new (info, N1): an own avatar write moves the token forward without checking for a change the admin has not seen yet. No previous finding has regressed. W2 (long editor components) stays open as accepted.

## Key Decisions
- I rated N1 as info, not warning. It needs two admins, a dirty draft, a foreign save, and then this admin's avatar write, all in that order. Closing it fully needs a version check on the avatar endpoints, and those are deliberately not version-checked.
- The 409 leaves the form dirty with the old token, so every later save also answers 409 until the page is reloaded. This is intended: the server message says „Odśwież stronę.” I did not count it as a finding.
- I checked the nginx location order. The only regex locations are `/oauth2/...` and `/api/auth/...`, so no regex location takes over `/plugins/scenes/assets/*.js`. The new `add_header` in the assets location replaces no server-level `add_header`, because none exists.

## Open Questions / Risks
- N1 (below): should an avatar write that happens while a draft is dirty be allowed to absorb a foreign settings change?
- After „Odśwież”, if the template reload fails, the editor stays unmounted and the host keeps the last "error" state. Leaving the page then asks for confirmation. This is harmless and was not part of the fix.

## Summary
- **Critical**: 0 issues
- **Warnings**: 1 issue (W2, carried over, accepted, not fixable)
- **Info**: 10 issues (N1 new; I1–I3 and I5–I10 carried over; I4 resolved)

## Resolution of previous findings

| ID | Status | Evidence |
|----|--------|----------|
| W1 lost update | Resolved | `SettingsPage.tsx:123` `seededAt`, `:131-134` re-seed only while not dirty, `:137-140` own-avatar advance, `:158` submit with `seededAt`; tests `SettingsPage.test.tsx:190` (no false 409 after own upload) and `:227` (foreign change → seeded token → 409 shown) |
| W2 long editor components | Open (accepted) | Not changed |
| I4 SPA fallback for missing assets | Resolved | `nginx.conf` `location /plugins/scenes/assets/ { try_files $uri =404; }` |
| I1–I3, I5–I10 | Unchanged | Not in the scope of this cycle; nothing regressed |

### Trace of the SettingsPage token paths
- Foreign change, form dirty: the refetch brings `V2`. The form is dirty, so it is not re-seeded and `seededAt` stays `V1`. The save is a 409. Correct.
- Own avatar write, form dirty: `writeAvatar` waits for the invalidation, so the `V2` data is already there when `setOwnAvatarAt(V2)` runs. `seededAt` becomes `V2` and the draft is kept, so the save succeeds. Correct.
- Own avatar write, form clean: the form re-seeds from `V2` and `seededAt` is `V2`. Correct.
- Own save: `update` waits for the invalidation, then `setDirty(false)`, then the form re-seeds from the saved row. Correct.
- Both render-phase blocks firing in the same render ends with `seededAt` set to the own token, which is the latest. Fine.

## Critical Issues
None.

## Warnings

### W2. Long editor components in the plugin (carried over)
- **Location**: `plugins/scenes/src/components/SceneEditor.tsx:149`, `plugins/scenes/src/components/Stage.tsx:121`, `plugins/scenes/src/pages/TemplateEditPage.tsx:101`
- **Fixable**: false

## Informational

### N1. An own avatar write can absorb an unseen foreign settings change
- **Location**: `src/frontend/src/features/admin/SettingsPage.tsx:59-63`, `:137-140`
- **Description**: Avatar upload and delete carry no `updated_at`. If admin B saves settings while admin A's draft is dirty, and A uploads or deletes the avatar before saving, A's token jumps to the post-upload version. That version already contains B's change, so A's next save replaces B's `max_featured_items` or `default_scene_template_id` without a 409. This happens even when A's tab had already seen B's change (`settings.updated_at !== seededAt`).
- **Suggestion**: Advance `seededAt` only when the latest known `settings.updated_at` at the moment of the write still equals `seededAt`. Otherwise keep the old token, so the save gets a 409. A fully safe fix needs an optional version check on the avatar endpoints.
- **Fixable**: true

### I1–I3, I5–I10
These are unchanged from `verification/code-review-report.md`.

## Metrics
- Files re-reviewed: 6 (`SettingsPage.tsx`, `SettingsPage.test.tsx`, `useAppSettings.ts`, `useSceneAutosave.ts`, `TemplateEditPage.tsx`, `nginx.conf`, plus the compose diff and `nginx.Dockerfile`)
- Tests run: frontend `SettingsPage.test.tsx` 11/11 passed; plugin `useSceneAutosave.test.ts` 6/6 passed
- `docker compose config --quiet`: OK
- Potential vulnerabilities: 0 new

## Prioritized Recommendations
1. (Optional) N1: guard the own-avatar token advance with a check that the latest known `settings.updated_at` still equals `seededAt`.
2. W2 stays a later refactor.
