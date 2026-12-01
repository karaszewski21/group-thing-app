# Implementation Completeness Report: Group scenes phase 2 (cycle 2 re-verification)

## TL;DR
- **Status: passed_with_issues.** Plan is still 103/103 ticked (100 %). All 12 verification fixes are in the code and the new code follows the standards. The docs describe `sceneCopy.ts`, `own_template_id`, the `scene_uploads` rate limit and the autosave 409 rule.
- Previous info items: I4 is resolved, because the `routeChange` CHANGELOG entry is accepted as the phase-1 entry that was missing. I1, I2 and I3 are still open.
- New findings: N1 (info) the work log has no entry for the verification fixes. N2 (info) the docs do not say how long the copy-on-write lock can now be held under the new storage timeouts.
- Issue counts: critical 0, warning 0, info 5 (I1, I2, I3, N1, N2).

## Key Decisions
- Test suites were not run, as the brief asked. A full run is in progress separately. This report checks that code and tests exist and that standards are followed.
- I4 counts as resolved. The entry still describes phase-1 behaviour, but there was no phase-1 CHANGELOG entry for it at 9ac81b3. Keeping it is the "keep" option from the cycle-1 suggestion. This is a judgement call and the owner can still move it.
- Audit IDs (`audit M2/M6`) in `features/panel/AppDataContext.tsx` come from earlier work and are not in this diff, so they are not counted.

## Open Questions / Risks
- Under the new botocore limits (5 s connect, 30 s read, 3 attempts), copy-on-write copies up to 4 objects while holding the party lock. In the worst case one write can hold that lock for minutes. Architecture.md accepted risk (5) mentions the lock but not this bound (N2).
- Still open from cycle 1: the VPS B service name `moderation-cron` in the 0119–0120 runbook was not checked against `../group-thing-ai`.

---

## Previous cycle
Cycle 1 result: passed_with_issues, 0 critical, 0 warning, 4 info.
- I1: audit ID in a code comment
- I2: generic `{target}` route
- I3: candidate standards not yet proposed
- I4: CHANGELOG `routeChange` entry

After that, the orchestrator applied fixes 1–12 (`orchestrator-state.yml` → `verification_context.fixes_applied`).

---

## 1. Plan Completion

| Metric | Value |
|---|---|
| Checkboxes ticked | 103 / 103 (`grep -c "- [x]"`), 0 unchecked |
| Completion | 100 % |
| Status | complete |

The cycle-1 spot checks for groups 1–14 still hold; see the previous report's table. The scope is 91 changed files since 9ac81b3 plus untracked files.

### Code evidence for the verification fixes

| Fix | Evidence |
|---|---|
| 1 Copy sources read `FOR SHARE` | `app/media/service.py::copy_scene_media` (about l.700–712): `.with_for_update(read=True)` plus `populate_existing=True`, with a docstring explaining why. Tests: `tests/test_scene_media.py:393` `test_copySceneMedia_sourceRejectedByAdminBeforeCopy_notCopied` and `:436` `test_copySceneMedia_concurrentRejection_waitsForItAndSkipsTheRejectedSource`. |
| 2 `lock_owner` uses `FOR NO KEY UPDATE` | `app/media/service.py:285–292`: `with_for_update(key_share=True)`, which renders `FOR NO KEY UPDATE`. The docstring matches the `models.md`/featured-items rule. Test: `tests/test_scene_media.py:476` `test_lockOwner_heldLock_partyReferencingInsertDoesNotWait_secondLockDoes`. |
| 3 botocore timeouts | `app/storage/service.py`: `_CONNECT_TIMEOUT_SECONDS=5`, `_READ_TIMEOUT_SECONDS=30`, `retries={"total_max_attempts": 3, "mode": "standard"}`. Test: new `tests/test_storage_client.py::test_spacesStorage_client_hasConnectReadTimeoutsAndBoundedRetries`. |
| 4 Plugin 409 handling | `plugins/scenes/src/hooks/useSceneAutosave.ts:110–122`. Only a PUT 409 is a conflict and clears the queue. A 409 on an upload or DELETE is an ordinary error: that op is dropped and the rest of the queue is kept. |
| 5 Shared `sceneCopy.ts` | `src/frontend/src/features/scenes/sceneCopy.ts` has no imports and contains the new no-template group text „Grupa wróci do sceny bez szablonu.”. Imported by `SceneCustomizeControls.tsx:10` and by `plugins/scenes/src/pages/CustomizePage.tsx:2` (relative path). Copied in `src/frontend/nginx.Dockerfile:19`; comment in `plugins/scenes/vite.config.ts:5`. Test: `src/test/sceneCopy.test.ts`. |
| 6 `ORGANIZER_SCENE_KEY` leaf module | `src/frontend/src/hooks/organizerSceneKey.ts`, used by `useOrganizerScene.ts:12` and `invalidateSceneQueries.ts:5`. Pinned in `useOrganizerScene.test.tsx:52`. |
| 7 Runbook grep | `architecture.md:1137` `grep -E "Could not delete (orphaned\|the copied files of a failed scene write\|the files of a failed scene media copy\|the files of failed media upload)"`. |
| 8 nginx rate limit | `src/frontend/nginx.conf:9` `zone=scene_uploads … rate=6r/m`. Location `^/api/(groups\|terms)/[^/]+/scene/(background\|avatar)$` has `burst=3 nodelay`, 429 via `@too_many_requests`, and `client_max_body_size 16m` (l.75–83). |
| 9 `SceneCustomizeControls` | `features/scenes/SceneCustomizeControls.tsx` is a render-prop component used by `GroupEditView.tsx:27` and `TermEditForm.tsx:85`. The term passes `restoreKeepsTemplate={term.scene_template_id !== null}`. |
| 10 matchMedia removed | No `matchMedia` left in features, components or hooks. `SceneEditorModal.tsx:144–145` switches the title with CSS spans, and the header and bottom „Gotowe” buttons use `min-[520px]` classes. `ModalSheet.tsx:30` takes `title: ReactNode` and falls back to a string `aria-label` (l.76). |
| 11 architecture.md notes | l.612: risk (3) says the URL is the only protection. l.1138: pinned templates survive the downgrade. l.614: the RESTRICT FK applies to hard deletes. |
| 12 `own_template_id` | Defined in `groups/schemas.py:1201–1215`, selected in `groups/infrastructure/scenes_acl.py:204–256` (same select) and set in `groups/application/scene.py:163`. Typed in `api/scenes.ts:58` and `plugins/scenes/src/domain.ts:99`. The plugin's `restoreTemplateName` (`CustomizePage.tsx:81–85`) uses the same rule as the host form. Fixtures in `test/fixtures/scenes.ts`, `plugins/scenes/src/test/ownerScene.ts` and `CustomizePage.test.tsx:113`. |

---

## 2. Standards Compliance (fixed code)

| Standard | Applies? | Reasoning / result |
|---|---|---|
| global/error-handling.md | Yes | Storage calls are now bounded, so a network fault does not hold locks forever. The plugin separates a stale-token conflict from an ordinary rejection. Followed. |
| global/validation.md | Yes | No new inputs. Followed. |
| global/conventions.md | Yes | Docs updated in the same change. The Dockerfile copy matches the plugin's relative import. Followed. |
| global/coding-style.md | Yes | Named constants for the timeouts and descriptive helpers (`restoreTemplateName`). Followed. |
| global/commenting.md | Yes | Comments on the new fixes explain *why*: FOR SHARE, NO KEY UPDATE, timeouts held under locks, which 409 is a conflict. One older comment still has an audit ID (I1). `sceneCopy.ts` cites the spec ID "(R11.5)", which is the same kind of reference. Mostly followed. |
| global/minimal-implementation.md | Yes | The shared copy and key modules remove duplication. Nothing speculative was added. Followed. |
| backend/api.md | Yes | `own_template_id` is part of the response schema and built in the ACL/service layer, not via `model_validate(orm)` in the router. The generic route is unchanged (I2). |
| backend/models.md | Yes | `lock_owner` uses `FOR NO KEY UPDATE` on Party, the documented rule (Party-referencing inserts take `FOR KEY SHARE`). Followed. |
| backend/queries.md | Yes | `own_template_id` is read in the existing statement, so the statement count is unchanged. The source rows are locked in the same select. Followed. |
| backend/migrations.md | Yes (docs) | The runbook grep is widened and the downgrade note now covers pinned templates. Followed. |
| backend/security.md | Yes | nginx `limit_req` on the upload routes follows the `auth_flows` pattern, with the JSON 429 envelope. Followed. |
| backend/plugin-auth.md | Yes | No change to the auth path. Followed. |
| backend/time.md | No | No clock reads changed. |
| backend/jooq.md | No | Untouched. |
| frontend/components.md | Yes | `SceneCustomizeControls.tsx` exports only the component (the interfaces are types). The constants and copy are in `.ts` modules (`sceneCopy.ts`, `organizerSceneKey.ts`), as the `react-refresh/only-export-components` rule requires. Removing matchMedia makes the modal render the same on the server and client (server-safe rendering). Followed. |
| frontend/accessibility.md | Yes | The restore confirm uses `ConfirmDeleteDialog` with Polish labels. „Gotowe” stays visible and focusable at both widths. ModalSheet keeps a string `aria-label` when the title is a node. Followed. |
| frontend/responsive.md | Yes | The 520 px breakpoint is handled in CSS, mobile-first. Followed. |
| frontend/css.md | Yes | Tailwind tokens. Followed. |
| frontend/data-fetching.md | Yes | One key-prefix constant is shared by the hook and the invalidation. Followed. |
| testing/backend-testing.md | Yes | New tests follow the `test_<op>_<scenario>_<expected>` naming and the flat `tests/` placement. Followed. |
| testing/frontend-testing.md | Yes | `sceneCopy.test.ts` imports from `vitest` explicitly. The `own_template_id` fixtures are typed, with no casts. Followed. |

**Totals:** 21 checked, 19 applicable, 19 followed. The commenting standard carries info note I1.

---

## 3. Documentation Completeness

| Artifact | Result |
|---|---|
| implementation-plan.md | Intact, 103/103. |
| work-log.md | Complete through "Implementation Complete" (2026-12-01T11:00:28Z). There is no entry for verification fixes 1–12 (N1). They are recorded only in `orchestrator-state.yml`. |
| architecture.md | Covers `sceneCopy.ts` and the nginx copy (l.595), `own_template_id` (l.608), the upload rate limit (l.613), the RESTRICT hard-delete note (l.614), the URL-only protection (l.612 risk 3), the widened runbook grep (l.1137) and pinned templates on rollback (l.1138). Missing: the storage timeout bound on the lock hold (N2). |
| INDEX.md | Mentions the `scene_uploads` limit (6 r/min, burst 3) and the RESTRICT scene FKs. |
| plugins/CLAUDE.md | l.461: shared `sceneLayout.ts` + `sceneCopy.ts` must stay import-free. l.462: the autosave 409 rule (only a PUT 409 is a conflict). |
| docs/feature-sceny-grupy.md | l.640 documents `own_template_id`. |
| CHANGELOG.md | 5 phase-2 entries plus the `routeChange` entry (I4 accepted). |

---

## 4. Issues

| # | Severity | Source | Description | Location | Fixable | Suggestion |
|---|---|---|---|---|---|---|
| I1 | info | standards (commenting) | Still open. A production comment cites the task-local "(audit C1)". The new `sceneCopy.ts` doc comment cites "(R11.5)" the same way. | `src/frontend/src/features/terms/termDraft.ts:23`, `src/frontend/src/features/scenes/sceneCopy.ts:7` | true | Drop the parenthesised IDs; the comments already explain the rule. |
| I2 | info | standards (api) | Still open (owner-review item). The generic `/api/{target}/{target_id}/scene` route answers 400 for an unknown prefix and shows `{target}` in OpenAPI. | `src/backend/app/groups/router/scene.py:30–33` | true | Only if the owner wants it: register literal `/api/groups/…` and `/api/terms/…` paths through a handler factory. |
| I3 | info | documentation (standards evolution) | Still open. Three candidate standards in the work log have not been proposed. The fixes add two more candidates: Party locks use `FOR NO KEY UPDATE` (the featured-items rule now also covers media), and storage calls made under DB locks need bounded timeouts. | `implementation/work-log.md` "Candidate standards" | true | Suggest them to the user and, if approved, run `/maister:standards-update`. |
| N1 | info | documentation | The work log has no dated entry for verification fixes 1–12 (files touched, tests added). | `implementation/work-log.md` (ends at "Implementation Complete") | true | Add a "Verification fixes (cycle 1)" entry listing the 12 fixes, the new tests (`test_storage_client.py`, `sceneCopy.test.ts`, the three `test_scene_media.py` cases) and the files touched. |
| N2 | info | documentation | Accepted risk (5) says copy-on-write runs under the group party lock. It does not say that each storage call can now take up to about 3 × (5 s + 30 s) before it fails, so one write can hold the lock for minutes in the worst case. | `.maister/docs/project/architecture.md:612` | true | Add one sentence naming the botocore bounds (`app/storage/service.py`) as the cap on lock hold time. |

**Resolved since cycle 1:** I4. All 12 fixes are verified in the code.

```yaml
status: passed_with_issues
plan_completion: {status: complete, total_steps: 103, completed_steps: 103, completion_percentage: 100}
standards_compliance: {status: mostly_compliant, standards_checked: 21, standards_applicable: 19, standards_followed: 19}
documentation: {status: adequate}
issue_counts: {critical: 0, warning: 0, info: 5}
previous_items: {I1: open, I2: open, I3: open, I4: resolved}
```
