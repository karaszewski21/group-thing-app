# Pragmatic Re-verification (cycle 1): Group scenes, phase 1

## TL;DR
- **Status: ✅ Appropriate.** None of the cycle-1 fixes adds complexity beyond what its bug needs. All of them are small and local, and each has a stated reason.
- No new critical or warning findings. There is one new info note (I8) about the root cause behind the SettingsPage token logic. It is informational only, and no action is needed.
- Still open, deferred by the user: W1 (duplicated upload pipeline), W2 (`settings → scenes` dependency for rendition keys), and I1, I3–I7. I2 is partly done: the scenes `CATEGORY_LABELS` is gone, but the other dead items remain.

## Key Decisions
- **SettingsPage token tracking (`ownAvatarAt` + `seededAt` + `appliedOwnAvatarAt`) was judged proportionate.**
  - Where: `src/frontend/src/features/admin/SettingsPage.tsx:52-63, 123-140`.
  - The problem: an avatar write moves `app_settings.updated_at`, because it is the optimistic-lock version column. The form has to tell its own avatar write apart from a foreign change while a draft is unsaved. It can do that only by remembering the token its own write returned.
  - The cost is two extra `useState`s and two render-time adjustment blocks, about 15 lines. This is React's documented "adjust state on prop change" pattern, not an effect chain, and `SettingsPage.test.tsx` covers it with three dedicated cases.
- **Plugin `saveState("idle")` on mount was judged minimal.** It is a 3-line `useEffect` (`plugins/scenes/src/hooks/useSceneAutosave.ts:56-59`) that clears a host-held "error" after the editor remounts. There is no simpler correct fix.
- **The four nginx locations were judged necessary, each for a distinct reason.** Each one stops a real failure mode, and none is speculative (`src/frontend/nginx.conf:94-120`):
  - a relative 301 for the bare path, because the container port is not the public one;
  - hashed assets served with a 404 instead of the SPA fallback, plus immutable caching;
  - the SPA fallback for deep links;
  - `no-cache` on `index.html`.
- **The compose `image: aj-frontend:latest` tag was judged a one-line enabler.** It exists only so the runbook can tag and roll back the built nginx image. It costs nothing.
- **The runbook additions were judged consistent with the project's established runbook culture.** They cover the verified dump gate, image tagging, the build/deploy order, manifest registration, deploy-day default scene and a lossy downgrade (`.maister/docs/project/architecture.md`, "Deploy / rollback for group scenes"). The optional `layout_mode` CSV export is clearly marked optional and is cheap.

## Open Questions / Risks
- **I8 (new, info only).** The SettingsPage token logic exists because the meeting avatar lives on the `app_settings` row, so every avatar write bumps the form's lock token. Moving the avatar key off the versioned row, or keeping it out of the version bump, would remove the two extra states. That would be a backend redesign that touches 0118, though, and the current frontend fix is correct and tested. Leave it.
- **I4 still applies and is now documented.** A `nginx.conf` change needs an image rebuild, which runs `npm ci` and the plugin build. The compose comment and `architecture.md` both say so. Decide whether the dev compose should also mount the conf.
- **I7 still applies.** The plugin tests are in no root script, and the repo has no CI.

---

## Fixes reviewed

| Fix | Location | Added complexity | Verdict |
|---|---|---|---|
| Seeded token + own avatar token | `SettingsPage.tsx:52-63,123-140` | +2 states, +2 render-time blocks (~15 LOC) | Proportionate (see I8) |
| `saveState("idle")` on mount | `useSceneAutosave.ts:56-59` | +4 LOC | Minimal |
| `saveState` in the SDK type contract | `plugins/sdk.ts` | +1 type, +1 method doc | Minimal |
| nginx plugin locations | `nginx.conf:94-120` | 4 locations, each with a stated reason | Necessary |
| Compose image name | `docker-compose.yml` frontend | +1 line | Minimal |
| Runbook | `architecture.md` group scenes section | ~28 lines | Matches the house runbook standard |

## Status of earlier items

| Item | Status |
|---|---|
| W1 Duplicated upload pipeline (`scenes/service.py` vs `settings/service.py`; `UPLOAD_DISABLED_MESSAGE` still at `scenes/service.py:38` and `settings/service.py:34`) | Open, deferred by user |
| W2 `app.settings` uses `app.scenes` for rendition keys | Open, deferred by user |
| I1 `queries.lock_published` pass-through (`scenes/queries.py:141`) | Open, deferred |
| I2 Dead or speculative code | Partly done: scenes `CATEGORY_LABELS` removed. Still there: the unused `category` parameter (`queries.py:48`) and the `sceneLayout.ts` internal exports (`POINT_X_RANGE`, `SEAT_GRID`, `OVERLAP_FACTOR`, …) |
| I3 Category list in two backend places + drift test | Open, deferred |
| I4 Compose DX for nginx edits | Open, now documented |
| I5 Shared tile parts in a sibling component | Open, deferred |
| I6 `THUMB_RENDITION` copied into search (`search/application/search.py:106`) | Open, deferred |
| I7 Plugin tests outside any runner | Open, deferred |

## Conclusion
The cycle-1 fixes pass the pragmatic re-check, and nothing new blocks the change. The remaining items are all deferred by the user. If they are picked up later, the best value is still W1+W2+I6 together, about 2 h: one rendition/upload helper in `app.storage`.
