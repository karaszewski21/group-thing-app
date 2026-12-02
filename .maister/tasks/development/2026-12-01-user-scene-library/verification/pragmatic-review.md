# Pragmatic Review: User Scene Library (group scenes, phase 3)

Scope: the uncommitted working tree against HEAD `14bdc5a` (branch `feature/group-scenes`). Spec: `implementation/spec.md`. Log: `implementation/work-log.md`.
Reviewed: `app/scenes/{service,router,queries,schemas}.py`, `app/scenes/infrastructure/*_acl.py`, `groups/infrastructure/scenes_acl.py`, `0119_user_scene_library.py`, plugin `pages/TemplateEditPage.tsx`, `pages/OwnSceneNewPage.tsx`, `domain.ts`, frontend `features/scenes/{SceneEditorPage,sceneEditorViewState,sceneUsage,invalidateSceneQueries,ScenePicker}`, `hooks/{useMyScene,myScenesKey,useAdminUserScenes}`.

## TL;DR
**Status: ✅ Appropriate. One Medium and a few Low findings, none blocking.**
The change is a net simplification: 156 files, +3,076 / −8,304 lines. It removes the phase-2 per-group customization (`groups/application/scene.py`, `CustomizePage`, `SceneEditorModal`, `owner_scene_columns`, two migrations, media-table scene kinds) and reuses `scene_templates` plus one resolution rule.
Most of the admin/own duplication is handled at the right level:
- the backend shares the load, lock, media and avatar helpers through a `Scope` parameter;
- the plugin shares loading and autosave but keeps two separate editor UIs;
- the frontend editor page is a pure view-state resolver plus one page component.

The remaining issues are small leftovers:
- a strategy object in the plugin that could be a hook;
- two near-identical query builders in `service.py`;
- unused hook fields;
- the Polish limit message duplicated across stacks.

## Key Decisions (assessed)
| Decision | Verdict |
|---|---|
| Own scenes are `scene_templates` rows with `owner_party_id` rather than a new table | ✅ The simplest option. One `scene_columns` select and one `effective_template_id`, so the statement budgets stay unchanged. |
| A blocked scene falls through via a correlated subquery inside `effective_template_id` | ✅ Proportionate. The 13-line `_unblocked` helper avoids touching every reader. |
| Detach on delete is done by the FK's `ON DELETE SET NULL` | ✅ The DB does the work, and no application cascade code is needed. |
| Scope-parameterised service helpers (`SYSTEM` / `USER` / party UUID) | ✅ This is a good fit: one `_load`/`_lock`/`_set_media`/`_clear_avatar` set serves both the admin and own paths. The union-typed sentinel is a little clever, but it is documented in the module docstring. |
| Plugin `TemplateEditPage mode="admin"\|"own"` with an `EditorMode<T>` record | ⚠️ Works, but the `EditorMode<T>` record is a small strategy object for 2 callers (Medium below). |
| Host `SceneEditorPage` plus a pure `resolveSceneEditorView` | ✅ Follows the `components.md` view-state standard. The resolver is 41 lines with 6 view kinds, all of them real screens. |
| Admin user-scene list with paging and `{all, active, blocked}` counts | ✅ Acceptable. Three statements, and it matches the spec. Plain unpaged filtering would also do at the current scale, but the paging pattern already exists in the codebase. |
| Four new one- or two-function ACL modules (`party_acl`, `moderation_acl`, `users_acl`, `groups_acl`) | ✅ Ceremony that the project's boundary standard and guard tests require, so it is not over-engineering in this codebase. |

## Open Questions / Risks
1. **The dev-DB transition is manual** (R3: a detection query, then `downgrade 0118` with the old code). This was accepted on purpose (AC3.4 forbids permanent code for a temporary state). The DX risk is real for anyone else holding a dev DB at the old 0119/0120. Mention it in the PR/commit description, not only in the runbook.
2. **The Polish limit message exists twice.** It is in `service.py::limit_message`/`_scenes_word` and in `sceneUsage.ts::limitMessage`. Nothing pins their parity, so an edit to one can drift silently (Low).
3. **The backend container image still holds the old phase-2 migrations** (work-log, "Local env"). Anyone who runs `docker compose up` before rebuilding will hit the mismatch. This is a DX trap, not a code issue.
4. **Unmoderated public uploads** were accepted by the owner. They are outside the pragmatism scope and are only noted here.

---

## 1. Complexity Assessment
- **Project scale:** early production. The platform runs real features with deploy runbooks, a ledger and an outbox. Moderate rigor (locks, optimistic tokens, guarded downgrades) is the norm here, not over-engineering.
- **Feature complexity:** Medium. The backend `service.py` is 668 lines covering two editors (admin and own), the admin block, the cap and delete-with-detach. The frontend adds about 1,100 lines across the page, library, admin page and hooks. The plugin adds `OwnSceneNewPage` (62 lines) and grows `TemplateEditPage` to 442 lines.
- **Appropriateness:** the locking (party `FOR NO KEY UPDATE` cap mutex; delete locking the referencing groups → terms → template) answers concrete races that two-session tests pin. Each lock is justified by a test, not added speculatively.

## 2. Key Issues

### Medium
**M1. The plugin `EditorMode<T>` strategy record is more abstraction than two callers need.**
`plugins/scenes/src/pages/TemplateEditPage.tsx:46-66`, `:417-433`.
`EditorMode<T>` has 6 members (`load`, `loadFailed`, `adapter`, `locked`, `backLink`, `Editor` component), and a generic `EditPage<T>` dispatches through `ADMIN_MODE` / `OWN_MODE`. The only thing actually shared is about 40 lines: the load effect, reload, the error and locked banners. The two `Editor` components share almost no UI: one is a single-column form, the other a tabbed panel.
- Impact: a reader has to jump between the mode tables at the bottom, the generic page and the editor components to follow one route. The `backLink` and `locked` flags exist only to bridge the two modes.
- Simpler shape: a `useLoadedScene(load, id)` hook returning `{state, reload}`, and two thin pages (`TemplateEditPage`, `OwnSceneEditPage`), each rendering its own banner and editor. `main.tsx` would route `/mine/:id` to `OwnSceneEditPage` directly instead of passing a `mode` prop.
  ```tsx
  // after
  function OwnSceneEditPage() {
    const { id = "" } = useParams();
    const { state, reload, loads } = useLoadedScene(getOwnScene, id, MESSAGES.ownLoadFailed);
    if (state.kind === "ready" && state.scene.blocked) return <Blocked />;
    ...
  }
  ```
- Effort: about 30 min. Roughly neutral on lines of code, but no generic indirection is left. **Optional.** The current code is correct and tested (`TemplateEditPageOwnMode.test.tsx`).

### Low
**L1. `_mine` and `_with_usage` are the same query builder twice.** `app/scenes/service.py:168-173` and `:560-567`.
Both are `select(SceneTemplate, *groups_acl.usage_columns(SceneTemplate.id)).where(_in_scope(scope), …)`.
- Fix: one `_with_usage(scope: Scope, *filters)` helper. This removes about 8 lines, and the `Scope` parameter already exists for exactly this. Effort: 5 min.

**L2. `useMyScene` returns `loading` and `fetching`, but no consumer reads them.** `src/frontend/src/hooks/useMyScene.ts:9-14, 37-38`. Its only consumer, `SceneEditorPage`, reads `data`, `notFound`, `error` and `refetch`.
- `fetching` has no reader at all.
- `loading` is part of the standard app-shaped hook return (`data-fetching.md`), so keep it.
- Fix: drop `fetching`. Effort: 2 min.

**L3. The duplicated cap message** (see Risks #2). `app/scenes/service.py:100-116` and `src/frontend/src/features/scenes/sceneUsage.ts:22-27`.
The frontend copy exists so the library page can show the limit before the user clicks. This is a reasonable trade-off. Either:
- add a comment on each copy pointing at the other; or
- have the frontend show a shorter, client-only text and rely on the server's 409 for the exact wording.

Effort: 5 min.

**L4. `SceneTemplateNotFound` overwrites `self.args` after `super().__init__`.** `app/scenes/service.py:75-80`.
This works, but it bypasses the base class's message formatting. Passing the message through a base-class parameter, if `EntityNotFoundException` has one, would be cleaner. This is cosmetic.

**L5. The blocked check in `_clear_avatar` is written two ways.** `app/scenes/service.py:369-376`.
Before the lock it calls `_ensure_not_blocked(template)`, while inside the lock it uses a hand-written `if blocked_at … rollback; raise`. `_set_media` uses `_ensure_not_blocked` in both places and relies on the outer `except` for the rollback. Either style is fine, but the module should use one.

## 3. Duplication Between the Admin and Own-Scene Paths (the focus requested)
| Layer | Shared | Still duplicated | Verdict |
|---|---|---|---|
| Backend service | `_load`, `_lock`, `_set_media`, `_clear_avatar`, `_in_scope`, `queries.scene_response` | The field-assignment block in `update_template` and `update_my_scene` (about 8 lines); validation preambles | ✅ Fine. The differences (sort/publish/default guard vs blocked/text check) are real. |
| Backend router | `DbSession`/`Storage`/principal aliases | 8 own-scene routes mirror the admin ones, each resolving `get_caller_profile` | ✅ Fine. Explicit FastAPI routes are the project convention. |
| Plugin `domain.ts` | `request`, `editableFields`, `jsonRequest` | `templateRequest`/`ownSceneRequest` and `templateAutosave`/`ownSceneAutosave` mirror each other (about 20 lines) | ✅ Fine. A further generic would hide the URL and type differences. |
| Plugin page | `useSceneDraft`, `TextField`, `CategoryField`, `Switch`, `SceneEditor`, `AvatarSection` | Mode dispatch (M1) | ⚠️ See M1. |
| Frontend host | — | — | There is no admin counterpart on the host (the admin editor stays inside the plugin's own page), so there is nothing to deduplicate. |

## 4. Developer Experience
- ✅ The module docstring in `service.py` states the lock order in one place, which is useful for the next change that touches locks.
- ✅ `sceneEditorViewState.ts` is pure and table-tested, and the page `switch`es over `view.kind`, so the page states are easy to follow.
- ⚠️ The `SceneEditorPage` state is dense. It keeps `initialId`, `adoptedId`, `deleted` + `deletedRef`, `saveState` + `saveStateRef`, `hasSaved`, `opening` and `confirmOpen`, plus a `latest` ref for the unmount invalidation. Each piece is commented and has a reason: the frame must never remount, the delete must not race the save, and the plugin's route is mirrored. Do not simplify it without the tests (`SceneEditorPage.test.tsx`). A short header comment listing the three invariants would help the next reader.
- ⚠️ The dev-DB switch and the stale backend image (Risks #1 and #3) are the main friction for other developers.
- ✅ Tests are proportionate: 40 backend tests in 7 files, plus frontend and plugin suites. This is more than "2–8 per feature", but the feature spans about 5 sub-features (API, blocking, delete, assignability, rendering, uploads, migration).

## 5. Requirements Alignment
- Spec key decisions are implemented as written: the table reuse, `blocked_at` + CHECK, FK `SET NULL`, matrix rows 85–87, the single assignability predicate, the plugin creating the draft once, delete in the host top bar, and `is_user_scene` on `SceneResponse`.
- No speculative features were found: no versioning, sharing, moderation queue or startup check for the old DB (AC3.4 respected).
- `lock_published` stays as its own function, a narrow system-only variant for the settings default. It is correct and should not be folded into `assignable`.

## 6. Context Consistency
- No leftover phase-2 identifiers in `src/` or `plugins/scenes/src` (work-log Group 17 grep; spot checks confirmed that `owner_scene_columns`, `CustomizePage` and `useOrganizerScene` are gone).
- The `SceneEditor` variant was renamed from `"owner"` to `"own"` everywhere. The props of the removed fallback/dim feature (`fallbackBackground`, `dim`) were deleted, not left dangling.
- Unused code: `useMyScene().fetching` (L2). No unused private Python helpers found. `limit_message` is used by the service and the tests.
- Two styles for the same check: L5.

## 7. Recommended Simplifications (Top 3)
1. **M1:** replace `EditorMode<T>` with a `useLoadedScene` hook and two thin pages. About 30 min. Removes the generic dispatch and the `backLink`/`locked` flags.
2. **L1:** merge `_mine`/`_with_usage` into `_with_usage(scope, *filters)`. 5 min, about −8 lines.
3. **L2 + L3:** drop `useMyScene().fetching`, and cross-reference or trim the duplicated limit message. 10 min.

## 8. Summary Statistics
| Metric | Current | After the top 3 |
|---|---|---|
| Net diff vs HEAD | +3,076 / −8,304 lines | about −15 more lines |
| Plugin edit-page indirection | generic `EditPage<T>` + 2 mode records | 2 pages + 1 hook |
| Query builders with usage counts in `service.py` | 2 | 1 |
| Unused hook fields | 1 | 0 |
| New dependencies or infrastructure | 0 | 0 |

## 9. Conclusion
The implementation fits the project's scale and mostly reduces complexity, because the phase-2 customization it replaces was considerably heavier. No Critical or High findings. The suggested changes are optional polish, about 45 minutes in total. The more valuable follow-up is DX: say plainly in the PR description that dev DBs must run the R3 downgrade and that the backend image must be rebuilt before `docker compose up`.

**Candidate standard (agrees with the work-log):** "Admin and user variants of the same resource share service helpers parameterised by a scope (`SYSTEM`/`USER`/owner id) whose row filter turns out-of-scope ids into a 404" (`app/scenes/service.py::_in_scope`).
