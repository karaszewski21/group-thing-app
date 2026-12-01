# Completeness Report: Group scenes, phase 1

## TL;DR
- **Status: passed_with_issues.** Every plan step is checked: 110 of 110 checkboxes, which is 96 steps plus 14 group headers. Code spot checks found evidence for all 14 task groups.
- The code follows the applicable standards. One gap: the `useMeetingAvatar` 5-minute `staleTime` exception (spec R14.6) is not yet in `standards/frontend/data-fetching.md`, but the hook's comment calls it "Documented".
- The documentation is complete: CHANGELOG, the `architecture.md` feature section and the 0115–0118 runbook, `plugins/CLAUDE.md`, INDEX.md and a work log with dated per-group entries and a completion entry.
- 0 critical, 1 warning, 6 info. Nothing blocks.

## Key Decisions
- The test suites were not re-run here (`skip_test_suite`). The work log's final entry is taken as the test evidence: backend failures are only the 2 pre-existing ones, frontend 49 failed = the baseline set, mypy 15, ruff 34, tsc 0, eslint 39.
- Deviations that the work log records and that have a stated reason are rated info, not warnings. These are the missing SceneEditor `mode` prop, `plugins/sdk.ts` copied into the nginx image, and the edits outside the declared file lists.
- The work log says 96 steps and the plan has 110 `[x]` boxes. The difference is the 14 group-level `N.0` boxes, so the two counts agree.

## Open Questions / Risks
- **Proposal waiting for the user.** The `useMeetingAvatar` `staleTime` exception needs `/maister:standards-update`, and CLAUDE.md requires the user's approval for that. The work log lists 3 more pending proposals: build storage-dependent responses in the service, export only components, and query-backed picker mocks.
- **Not checked by eye.** No one has looked at `/admin/plugins/scenes`: touch drag, pan feel and handle size. The same goes for the home "Spotkania" section, which now uses the 4:5 grid. That change was not in the spec and CHANGELOG does not mention it.

---

## 1. Plan Completion

| Metric | Value |
|---|---|
| Checkboxes `[x]` / total | 110 / 110 (96 steps + 14 group headers) |
| Unchecked | 0 |
| Completion | 100 % |
| Status | ✅ Complete |

### Code spot checks (each group)
| Group | Evidence |
|---|---|
| 1 Database | `alembic/versions/0115_scene_templates.py` … `0118_app_settings_scene_columns.py` (new). Each has `SET LOCAL lock_timeout = '5s'`. The 0115 and 0118 downgrades stage `storage.objects_delete`. The 0117 downgrade re-adds `layout_mode VARCHAR(10) … DEFAULT 'CIRCLE'`. `tests/test_group_layout_mode.py` is deleted. No `layout_mode`/`GroupLayoutMode` is left in `src/backend/app`, `src/frontend/src` or `plugins/sdk.ts` (grep is empty). |
| 2 Scenes API | `app/scenes/{models,schemas,queries,service,router,domain/layout.py,infrastructure/settings_acl.py}`. `service.py:101` takes `with_for_update(key_share=True)` (= FOR NO KEY UPDATE). The upload paths check `storage is None` and stage `OBJECTS_DELETE` inside `mapped_transaction_conflicts`. The order uses `queries.category_ordinal()`. Matrix row 84 is `(None, r"^/api/admin/scene-templates(/.*)?$", ("ADMIN",))`. |
| 3 Settings | `settings/router.py:42,51` has the meeting-avatar POST and DELETE, and `:59` the public `GET /api/public/settings/meeting-avatar`. Matrix row 83 is widened to GET/PUT/POST/DELETE. `settings/service.py:33` holds "Domyślna scena musi być opublikowanym szablonem.". |
| 4 Groups/terms | `groups/infrastructure/scenes_acl.py:36` holds "Wybierz opublikowaną scenę.". `GroupAccessDetails.viewer_party_id` is at `groups/schemas.py:555` and is filled in `public_view.py:383`. |
| 5 Pages/search | `search/schemas.py` holds `scene_avatar` (TermMeta, GroupMeta), `banner_thumb_url`, `logo_thumb_url`, `cover_thumb_url`. New `search/infrastructure/{scenes_acl,media_acl}.py` and `pages/infrastructure/scenes_acl.py`. |
| 6 Foundations | `features/scenes/{sceneLayout.ts (no imports),SceneView.tsx,SceneAvatar.tsx}`, `hooks/useMeetingAvatar.ts`, `hooks/useSceneTemplates.ts`, `api/scenes.ts`. `seatCountLabel` applies the full Polish plural rule. |
| 7 Term page | `CircleLayout`/`PitchLayout`/`TableLayout`/`layoutPositions`/`CircleVisualMini` are deleted (git status `D`). |
| 8 Picker | `ScenePicker.tsx` has `role="radiogroup"` + `aria-labelledby`, `aria-checked`, roving `nextIndex`, the "niedostępny – wycofany przez admina" badge and `aria-disabled`. |
| 9 Search tiles | `features/search/{Term,Event,Group,Organization}SearchTile.tsx` are new. `MeetingResultTile.tsx` and `ResultKindLabel.tsx` are deleted. `globals.css:74` has `prefers-reduced-transparency`. |
| 10 Admin settings | `api/settings.ts:16` has `AppSettingsUpdateRequest`. `SettingsPage.tsx` no longer has the `key={data.updated_at}` remount. |
| 11 Plugin host | `PluginPageRoute.tsx:16-20` has `useNavigationGuard` from the facade, the `next.pathname === null` predicate and `resetSaveState` on unmount. `PluginFrame.tsx:40` resolves the path relative to the manifest URL. `MobileDrawer.tsx:106` renders `PluginMenuItems heading="Pluginy"`. |
| 12 Plugin app | `plugins/scenes/**`: manifest (`icon: "drama"`, `path: "/"`), `useSceneAutosave.ts` (`DEBOUNCE_MS = 600`, `thisPlugin.saveState`), `SceneEditor.tsx` (`UNDO_STEPS = 20`, Ctrl/Cmd+Z, "Cofnij"), tests (setup plus 2 test files). The dependency versions match spec R13.1. `node_modules`/`dist` are ignored by git and Docker. |
| 13 Hosting/docs | `src/frontend/nginx.Dockerfile` has 2 stages. Compose `frontend` now uses `build:` (context `.`). `nginx.conf` has `location /plugins/scenes/` and the `= …/index.html` `no-cache` block. Root `install:all` installs `plugins/scenes`. |
| 14 Test review | `test_search_scenes.py` has the admin default across surfaces (`:313`) and the unpublished-after-assignment tiles (`:352`). The search tile skeletons were updated. |

## 2. Standards Compliance

| Standard | Applies? | Reasoning | Result |
|---|---|---|---|
| global/error-handling.md | ✅ | New 409s, uploads, writes in transactions | ✅ `mapped_transaction_conflicts` wraps the template PUT and the upload swaps. Typed `SceneTemplateChangedException`/`DefaultSceneUnpublishException`. |
| global/validation.md | ✅ | Layout ranges, settings select, file checks | ✅ Service-level `ValueError` with Polish text (spec M2). The admin avatar is checked on the client for type and 15 MB. No numeric inputs use `type=number`; the plugin uses its own fields. |
| global/conventions.md | ✅ | Docs, env, deps | ✅ Docs updated. No `.env.*`. Plugin deps pinned to the frontend's versions. |
| global/coding-style.md | ✅ | All code | ✅ ruff 34 / eslint 39 = baseline. |
| global/commenting.md | ✅ | All code | ⚠️ Comments are sparse and explain the why, except the `useMeetingAvatar.ts:9` comment, which claims a "Documented staleTime exception" that is not documented yet (see gap 1). |
| global/minimal-implementation.md | ✅ | New BC + plugin | ✅ `key` column dropped, no DELETE endpoint, no SceneEditor `mode` prop, dead `ResultKindLabel` deleted. |
| backend/api.md | ✅ | New routes | ✅ Plural `/scene-templates`, admin and public split, 201 on create. |
| backend/models.md | ✅ | `SceneTemplate`, FK id columns | ✅ BaseEntity, string enum via `_enum_column`, plain FK ids with no `relationship()`, scenes ACLs per consumer. |
| backend/queries.md | ✅ | Joins in search/pages/groups | ✅ Statement budgets hold (search ≤ 7, org page unchanged per work log Group 5). `join_from` was applied (Group 4). Batched `load_*_scenes`. |
| backend/jooq.md | ❌ | The filter-DSL query services are not touched | — |
| backend/migrations.md | ✅ | 0115–0118 | ✅ Schema only, `lock_timeout`, named FKs, outbox staging for storage-backed rows on downgrade, a downgrade-then-upgrade pytest (`test_scene_migrations.py`), runbook in `architecture.md`. |
| backend/security.md | ✅ | Matrix rows 83/84, PUBLIC reads | ✅ Matrix widened and the new row comes before the catch-all. The public reads are under `/api/public/`. The same-origin sandbox risk is documented. |
| backend/plugin-auth.md | ✅ | New plugin | ✅ The SDK comes from the literal same-origin `/assets/plugin-sdk.js`. The new `saveState` message is in `plugins/sdk.ts` and the runtime SDK. |
| backend/time.md | ✅ (minor) | `updated_at` compare | ✅ Naive UTC compare as in settings. No new clock reads in guarded modules were reported. |
| frontend/css.md | ✅ | Tiles, scene | ✅ Tailwind. The only custom CSS is the reduced-transparency rule. Theme-token guard tests were updated. |
| frontend/components.md | ✅ | New views | ✅ Feature code in `features/scenes` and `features/search`. Router access goes through the facade (no `next/navigation`/`next/link` in new files). SSR-safe image positioning after `onLoad`. |
| frontend/accessibility.md | ✅ | Picker, rest button, tiles, guard dialog | ✅ radiogroup with roving tabindex, `aria-disabled`, `aria-labelledby` section "Kto przychodzi", `useNavigationGuard` + `UnsavedChangesDialog`, sr-only tile lines, contrast scrim. |
| frontend/responsive.md | ✅ | 2/3/4-column grid | ✅ Mobile-first grid. The mobile drawer gets the plugin menu. |
| frontend/data-fetching.md | ✅ | New hooks | ⚠️ The hooks wrap `api/scenes.ts` and use prefix-constant keys. **The `useMeetingAvatar` 5-min `staleTime` is not recorded as a documented exception** (gap 1). |
| testing/backend-testing.md | ✅ | 7 new test files | ✅ Real Postgres, `count_queries`, exact key sets updated, migration round-trips. ℹ️ `test_search_scenes.py` has 9 tests, 1 above the 2–8 guideline, because Groups 5 and 14 both added tests there. |
| testing/frontend-testing.md | ✅ | New tests | ✅ Typed fixtures in `test/fixtures/scenes.ts`, ssrSafety cases, tests in `src/test/`. The plugin uses Vitest with jsdom and an SDK stub. |

Checked: 21 · Applicable: 20 · Fully followed: 18 · With gaps: 2 (one root cause).

### Gaps
1. **data-fetching.md: undocumented `staleTime` exception (warning).**
   - What is wrong: `hooks/useMeetingAvatar.ts:9-11` sets `staleTime: 5 * 60_000`. The standard names `useCategories` as "the one documented exception" (`data-fetching.md:71-72`), and the standards folder has no diff.
   - Required by: spec R14.6, which asks for the exception through `/maister:standards-update`.
   - Status: the work log lists it as a pending proposal.

## 3. Documentation Completeness

| Artifact | Status | Notes |
|---|---|---|
| implementation-plan.md | ✅ | All `[x]`, file intact. |
| work-log.md | ✅ | Dated start, baseline, 14 group entries with standards, tests, files and notes, and a completion entry. The deviations and the edits outside the declared files are recorded. ℹ️ The "Standards Reading Log → Loaded Per Group" heading still holds the placeholder "(Entries added as groups execute)". The per-group entries hold that data instead. |
| Spec alignment (R1–R14) | ✅ | All requirements have code evidence (section 1). The deviations are recorded: no SceneEditor `mode` prop (R13.7), the nginx image also copies `plugins/sdk.ts` (R14.1), the GroupCard avatar is centred at ≤ 220 px, and the settings page has a single Zapisz button. |
| CHANGELOG.md | ✅ | 3 Polish bullets matching R14.4. |
| architecture.md | ✅ | Feature section (BC boundaries, resolution, plugin hosting, same-origin sandbox risk) and the 0115–0118 runbook (pg_dump, no image-only rollback, deploy together, nginx build, manifest registration with a trailing slash, lossy downgrade order with CIRCLE restore). |
| plugins/CLAUDE.md | ✅ | `saveState`, per-URL upload limits, base path, literal same-origin SDK/CSS with the dev proxy, why not `.env.*`, Vitest setup, port 3005, updated install shortcut. |
| INDEX.md | ✅ | The architecture summary gains the Group scenes text and the nginx `/plugins/scenes/` topology. |
| visual-coverage.md | ✅ | 13 of 13 in-scope IDs covered. 2 IDs are out of scope by design. |
| User docs | n/a | The spec requires none. |

## Issues

| # | Source | Severity | Location | Fixable | Suggestion |
|---|---|---|---|---|---|
| 1 | standards | warning | `.maister/docs/standards/frontend/data-fetching.md`; `src/frontend/src/hooks/useMeetingAvatar.ts:9` | true | Ask the user, then run `/maister:standards-update` to add a "Documented staleTime exception: meeting avatar" section. It should cover the 5 min `staleTime` and say that the admin upload and delete await the invalidation of the `meeting-avatar` prefix (spec R14.6). |
| 2 | plan_completion | info | `plugins/scenes/src/components/SceneEditor.tsx` | false | Spec R13.7 lists a `mode: "admin"` prop. It was omitted on purpose because the editor has a single mode (minimal implementation, recorded in the work log). Note it in the spec revision history, or accept it as is. |
| 3 | documentation | info | `src/features/home/HomeFeed.tsx` | true | The home "Spotkania" section now uses the 4:5 grid, which was not in the spec. Check it by eye, and add it to the CHANGELOG search-tile bullet if it stays. |
| 4 | documentation | info | `.dockerignore:1-2` | true | The header comment only names `src/frontend/Dockerfile`. Add `nginx.Dockerfile`, which now also uses the repo-root context. |
| 5 | documentation | info | `implementation/work-log.md` (Standards Reading Log) | true | Fill in or remove the "(Entries added as groups execute)" placeholder. |
| 6 | standards | info | `src/backend/tests/test_search_scenes.py` | false | It has 9 tests against the 2–8 guideline. Acceptable: two groups contributed and each test covers a separate surface. |
| 7 | plan_completion | info | `/admin/plugins/scenes` | false | Leave the visual and touch check of the plugin editor to reality or e2e verification. |

Issue counts: critical 0 · warning 1 · info 6.
