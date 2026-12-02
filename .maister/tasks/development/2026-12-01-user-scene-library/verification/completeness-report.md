# Completeness Report: Group scenes phase 3 (user scene library)

Checked: the uncommitted working tree on `feature/group-scenes`, compared with HEAD `14bdc5a`. The full suites were not rerun, as instructed. Suite results come from the work log's "Implementation Complete" entry.

## TL;DR
- **Status: passed_with_issues.** 0 critical, 1 warning, 7 info.
- **Plan:** 144 of 144 checkboxes are ticked (127 steps plus 17 group headers). Every group has code evidence on disk.
- **Standards:** mostly compliant. The one gap: the admin user-scenes page shows its date with `created_at.slice(0, 10)` instead of the shared `dayjs` helper.
- **Documentation:** complete. That covers the work log, the `architecture.md` 0119 runbook (all AC3.3 items), INDEX.md, CHANGELOG, `plugins/CLAUDE.md`, `docs/feature-sceny-grupy.md` §10–12 and the five standards edits.
- **Spec:** the R1–R25 spot checks match, including the Audit resolution items H1, M1–M5 and L9–L11. The AC24.8 grep finds no phase-2 identifiers in `src/` or `plugins/scenes/src`, untracked files included.

## Key Decisions
- Ticked boxes were not taken on trust. Each of the 17 groups was spot-checked against real files: the migration, router, service, ACLs, queries, groups wiring, frontend pages, hooks, picker, plugin, nginx and docs.
- I judged standards compliance by reading the code against INDEX.md. Standards that this change does not touch are marked N/A in the table.
- Process deviations recorded in the work log are listed as info, not as gaps:
  - Groups 7 and 8 did not run their tests red first.
  - In Group 9, the tests were written after the code was restored.

## Open Questions / Risks
- **Local environment.** The dev DB sits at `0118` and is not upgraded to the new 0119. The backend container image still contains the old phase-2 migrations, so it must be rebuilt before `docker compose up` (work-log final entry). Starting the old image would re-apply the old 0119/0120.
- **Spec baseline text.** Success Criteria says "32 pre-existing vitest failures". The recorded baseline is 49 failures in 11 files. The implementation matches the real baseline, so only the spec text is out of date.
- **Deploy.** The runbook requires backend, web and nginx to ship together and the manifest to be re-registered per environment. Until it is re-registered, `/scenes/new` shows „Kreator scen jest chwilowo niedostępny.”

---

## 1. Plan Completion: complete

| Metric | Value |
|---|---|
| Checkboxes `[x]` / `[ ]` | 144 / 0 |
| Steps (excluding the 17 `N.0` headers) | 127 / 127 |
| Completion | 100% |

Spot checks, with evidence:

| Group | Evidence |
|---|---|
| 1 Dev-DB transition | Work log 18:20:53: detection before (0120 + `custom_layout`), `pre-0119-library.dump`, downgrade to 0118, 6 outbox rows PROCESSED, detection after (0118, column gone) |
| 2 Backend removal | `git status`: `groups/application/scene.py`, `groups/router/scene.py`, both `media_acl.py`, old 0119/0120 and the 7 phase-2 test files deleted; matrix row 84 is followed by the new 85–87 |
| 3 Migration and models | `alembic/versions/0119_user_scene_library.py`: `lock_timeout`, owner FK and index, blocked CHECK, FKs recreated `SET NULL`, `max_user_scenes` with CHECK, partial indexes `CONCURRENTLY` in `autocommit_block()`, downgrade guard checked twice (before the index drops and again under `LOCK TABLE … SHARE`) with the named recovery |
| 4 Read side | `scenes/queries.py:57` `effective_template_id` wraps each candidate in `_unblocked`; `scene_columns` adds `scene_is_user_scene` (line 83); `lock_published` is system-only (lines 185–197) |
| 5 User API | `scenes/router.py:145–222` (`user_router`, `ReadPrincipal`/`EditPrincipal`); matrix rows 85–87 (`authorization_matrix.py:300–302`); `text_guard.py:38–39,79–82` |
| 6 Images and delete | `service.py:538–557`: locks groups, then terms, then the template `FOR UPDATE`, then one outbox row, then delete; `scenes/infrastructure/groups_acl.py` uses Core refs with `ORDER BY id FOR NO KEY UPDATE` |
| 7 Assignability | `queries.py:157` `assignable(...)`; `groups/infrastructure/scenes_acl.py:36` message; `mapped_transaction_conflicts` at `circles.py:279`, `terms.py:74`, `terms.py:291` |
| 8 Admin API and limit | `router.py:116–137`; `service.py:604–660` (counts in one statement, idempotent block with `utcnow()`) |
| 9 Frontend removal | Deleted: `SceneEditorModal`, `SceneCustomizeControls`, `CustomSceneSummary`, `customScene.ts`, `sceneCopy.ts`, `useOrganizerScene`, `organizerSceneKey` and their tests |
| 10 Plumbing | `hooks/myScenesKey.ts` (leaf), `useMyScene(s)`, `useAdminUserScenes`, `sceneUsage.ts`, `routing/paths.ts:29,63–67,169`, `reservedSlugs.ts:18`, backend `slugs.py:45`, `AccountView.tsx:51` |
| 11 `/scenes` | `SceneLibraryView.tsx`; `app/(public)/(panel)/scenes/{page,loading,error,not-found}.tsx` |
| 12 Editor host | `SceneEditorPage.tsx`: frame path fixed from `initialId`, `onRouteChange` → `replaceAddress`, guard, delete sequence `removeQueries` → `navigate(replace)` → `invalidateSceneQueries`; `sceneEditorViewState.ts` |
| 13 Picker | `ScenePicker.tsx:317,340`: two `role="radiogroup"` containers with the `SCENE_NEW_PATH` link between them (line 334); blocked and foreign tags |
| 14 Admin UI | `UserScenesPage.tsx` (`aria-pressed`, „Block this scene?”); `Sidebar.tsx:70`, `MobileDrawer.tsx:106`; `settingsForm.ts::parseMaxUserScenes` with an `inputMode="numeric"` field |
| 15 Plugin and nginx | `main.tsx:33–34` `/mine/new` and `/mine/:id`; `manifest.json:17` `/mine`; `CustomizePage` deleted; `nginx.conf:77` `^/api/scenes/[^/]+/(background|avatar)$` (burst 6, no 120 s); `nginx.Dockerfile` copies only `sceneLayout.ts` |
| 16 Docs | See §3 |
| 17 Test review | Gap tests present (`test_blockedTermScene_searchTermTile_showsGroupSceneAvatar`, `test_adminUnblock_restoresRenderingAndOwnerEditing`); AC24.8 grep is clean |

No spot-check issues were found.

## 2. Standards Compliance: mostly compliant

| Standard | Applies? | Reasoning / finding |
|---|---|---|
| global/error-handling.md | Yes | Followed. `mapped_transaction_conflicts` wraps create, update, media swap, delete and block, plus the group/term saves. Uploads write to storage before taking locks. |
| global/validation.md | Yes | Followed. Polish 400s; the limit field uses `type=text inputMode=numeric`, a shared parser and `StrictInt` on the server. |
| global/conventions.md | Yes | Followed. Docs updated in the same change. |
| global/coding-style.md | Yes | Followed (ruff unchanged at 34/64 per the work log). |
| global/commenting.md | Yes | Mostly followed. One stale comment (info I3). |
| global/minimal-implementation.md | Yes | Mostly followed. `useMyScenes().remove` is required by AC20.2 but has no production caller (info I2). No speculative fields were added. |
| backend/api.md | Yes | Followed. Responses are built in the service (`_my_response`, `_admin_user_responses`); the router never calls `model_validate(orm)`. |
| backend/models.md | Yes | Followed. Naive-UTC `blocked_at`, plain FK id for the owner, `updated_at` as the token. |
| backend/queries.md | Yes | Followed. Party lock `FOR NO KEY UPDATE` via `lock_owner`; usage counts and the blocked fall-through are correlated subqueries; `count_queries` tests exist. |
| backend/jooq.md | No | The filter-DSL services are untouched. |
| backend/migrations.md | Yes | Followed. Explicit names, `lock_timeout`, concurrent indexes, guarded downgrade with recovery, downgrade/upgrade and refusal tests. |
| backend/security.md | Yes | Followed. Rows 85–87 sit after 84, every route has `require_any`, the owner comes from the principal, and the mcp 403 test exists (`test_authorization_matrix.py:287`). |
| backend/plugin-auth.md | Yes | Followed. Plugin calls use Bearer through `hostApp`; the SDK context is back to its phase-1 shape. |
| backend/time.md | Yes (low) | Followed. `blocked_at` uses `datetime.utcnow()` as an audit timestamp. |
| frontend/css.md | Yes | Followed. Tailwind tokens throughout. |
| frontend/components.md | Yes | Followed. Thin route files, `resolveSceneEditorView` in a `.ts` file, routing facade only, the new `.tsx` modules export only components. |
| frontend/accessibility.md | Yes | Followed. `ConfirmDeleteDialog`, `aria-disabled` + `aria-describedby` on the limit, `useNavigationGuard`, labelled radiogroups. |
| frontend/responsive.md | Yes | Followed. Full-height editor exception; phone tabs in the plugin. |
| frontend/data-fetching.md | Yes | **Gap W1** (below). Otherwise followed: leaf key module, `removeQueries` before navigating, prefix invalidation. |
| testing/backend-testing.md | Yes | Followed. Flat `test_<feature>.py` files, camelCase names, committed rows cleaned up in `finally`. |
| testing/frontend-testing.md | Yes | Followed. `renderWithRoute`, `createQueryWrapper`, `getMyScenes` mocks, typed fixtures. |

Standards checked: 21. Applicable: 20. Fully followed: 19.

**W1 (warning, data-fetching.md, dates via `dayjs`).** `src/frontend/src/features/admin/UserScenesPage.tsx:158` renders `{scene.created_at.slice(0, 10)}`. The standard requires dates through `src/utils/dayjs.ts`, and the sibling admin pages do so (`AdminGroupsPage.tsx:91` uses `dayjs(...).format(...)`). Slicing a naive-UTC timestamp also shows the UTC calendar day, which can differ from the local day near midnight. AC16.1 asks for `YYYY-MM-DD`, so the fix is `dayjs(scene.created_at).format("YYYY-MM-DD")` (whether to parse it as UTC is the team's existing convention).

## 3. Documentation Completeness: complete

| Artifact | Status |
|---|---|
| `implementation-plan.md` | All `[x]`, file intact |
| `work-log.md` | Dated entries for every group and wave, standards per group (Groups 16 and 17 have no standards lines, info I8), file lists, and a final completion entry with a suite comparison table |
| `architecture.md` | "User scene library (phase 3, migration 0119)" at line 599; runbook at lines 1127–1140. AC3.3 checklist: pg_dump (1), slug query (2), no image-only rollback (3), joint backend/web/nginx deploy with the nginx rebuild (4), manifest re-registration (5), guard count (7), refused downgrade with the dump-or-SQL recovery (8), dev-DB detection and transition (10). The only phase-2 identifier left is the required `custom_layout` detection query (exempt). |
| `INDEX.md` | Scenes summary rewritten (0119 library, rows 85–87, `lock_party`, `myScenesKey.ts`, `sceneLayout.ts`-only sharing) |
| `CHANGELOG.md` | Unreleased has the library entries (lines 9, 12); no phase-2 entries remain |
| `plugins/CLAUDE.md` | `scene.editor` documented as the own-scene editor page at `/mine` (lines 210–222) |
| `docs/feature-sceny-grupy.md` | §10 "Faza 3: biblioteka scen użytkownika", §11, §12 |
| Standards (AC25.3) | "Second Editor of a Row" is gone; no "scene routes: 120 s"; the queries, components and data-fetching examples are updated (confirmed in INDEX.md) |

Spec alignment: the AC spot checks match. That covers AC1–AC2, AC4, AC6.2, AC7.3 (blocked before token), AC8.3, AC9.1, AC10, AC11.3, AC12.1/2/5, AC13.1, AC15, AC16, AC17.2, AC18.5, AC19.3a/19.6, AC21.5, AC22.1/22.6 and AC23.1–23.6. I found no deviations beyond the info items below.

## Issues

| # | Source | Severity | Description | Location | Fixable |
|---|---|---|---|---|---|
| W1 | standards | warning | Date shown by string slicing, not via `utils/dayjs` | `src/frontend/src/features/admin/UserScenesPage.tsx:158` | yes |
| I2 | standards | info | `useMyScenes().remove` (required by AC20.2) is used only in `useMyScenes.test.tsx`; the editor deletes through `deleteMyScene` directly | `src/frontend/src/hooks/useMyScenes.ts:29` | yes (keep or drop by spec decision) |
| I3 | documentation | info | Comments still call `plugins/scenes` "the admin plugin", but it now also hosts the user editor | `src/frontend/nginx.Dockerfile:4`, `src/frontend/nginx.conf:107` | yes |
| I4 | documentation | info | Spec Success Criteria baseline text ("32 vitest failures") disagrees with the recorded baseline (49 in 11 files) | `implementation/spec.md` Success Criteria | yes |
| I5 | standards | info | `party_acl` wraps `app.media.lock_owner`, while the Technical Approach names `app.party.models`. It reuses the standard lock, and the boundary tests are green. | `src/backend/app/scenes/infrastructure/party_acl.py` | n/a |
| I6 | plan_completion | info | The TDD red-first step was skipped in Groups 7 and 8, and Group 9 wrote its tests after the restore (recorded in the work log) | `work-log.md` | no |
| I7 | documentation | info | The local dev DB is at 0118 and the backend container image is stale; rebuild it before starting | `work-log.md` final entry | no |
| I8 | documentation | info | The work log has no standards-reading lines for Groups 16 and 17 | `work-log.md` | yes |
