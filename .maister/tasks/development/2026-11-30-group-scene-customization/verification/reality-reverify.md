# Reality re-check (cycle 2): group scene customization

## TL;DR
- **Status: ⚠️ Issues Found. No critical gaps. Ready once the E2E phase has run it live.** All three parts still fit together after the fixes: backend, host panel and plugin.
- **W1 is resolved.** Only a PUT 409 counts as a conflict now. An upload or DELETE 409 drops that one request, keeps the queued PUT and offers „Ponów”. A 429 from the new nginx limit goes through the retryable error path and shows nginx's Polish message.
- **The `own_template_id` contract is consistent end to end** (backend schema → ACL → `api/scenes.ts` → plugin `domain.ts`). **C1 still holds** after the `SceneCustomizeControls` refactor.
- **W2 is still open.** Nobody has run the feature live. The next E2E phase covers it.
- Test evidence comes from `test-suite-results.md`: backend 2253/2255 (2 baseline failures), vitest 49 baseline failures, plugin 33/33, no new failures.

## Key Decisions
- I did not run the tests (`skip_test_execution: true`). The results come from `verification/test-suite-results.md`. Everything else was checked by reading the code.
- I judged the 429 behaviour by tracing the code through four files: `nginx.conf` → `PluginMessageHandler.ts` (passes `{status, body}` through) → `domain.ts::request` (`ApiError(429, body.message)`) → `useSceneAutosave.ts`. No plugin test covers 429 directly. It takes the same branch as the generic-error test ("keeps the change after an error and sends it again on „Ponów”").

## Open Questions / Risks
- With the 6 r/min, burst 3 limit, an organizer who tries several backgrounds or avatars in a row gets a 429 after about 4 quick uploads or DELETEs. Each next one is then allowed only about every 10 s. Recovery works (wait, then „Ponów”). The question is whether this is too strict for experimenting (I2 below).

---

## 1. Previous gaps: status

| Gap | Status | Evidence |
|---|---|---|
| **W1** every 409 treated as a conflict | **Resolved** | `plugins/scenes/src/hooks/useSceneAutosave.ts:108-122` takes the conflict path (clears the queue, shows „Odśwież”) only for `status === 409 && op.kind === "put"`. A media 409 is dropped (`rejected` → no `unshift`), the rest of the queue is kept, and status becomes `error` with the server message. `retry()` reports "saved" when nothing is left. Covered by the tests in `test/useSceneAutosave.test.ts`: "treats an upload's 409 as an error … keeps the queued PUT for „Ponów”" and "treats a DELETE's 409 as an error …" |
| **W2** never run live (DB at 0118, manifest without `scene.editor`) | **Still open, handed to the E2E phase** | No code change can close this. It still needs `alembic upgrade head`, re-registering the manifest, and running the plugin and host |
| **I1** manual deploy steps (rebuild web and frontend, re-register the manifest) | Still open (deploy checklist) | Unchanged. The nginx image now also carries the rate limit. `nginx.Dockerfile` copies `sceneCopy.ts` as well as `sceneLayout.ts` and `sdk.ts`, so the new shared import builds in Docker |
| **I2** extra organizer GET of `/scene` per edit form | Still open (harmless) | Unchanged |
| **I3** generic `{target}` route | Still open (accepted) | Unchanged |
| **I4** DELETE on an inheriting term makes the term own its scene | Still open (as specified, R5.9) | Unchanged |

## 2. Integration re-check after the fixes

| Point | Result | Evidence |
|---|---|---|
| `own_template_id` in the backend | OK | `groups/schemas.py:1215` `own_template_id: uuid.UUID \| None`. It is filled from `Term.scene_template_id` or `Group.scene_template_id` in `infrastructure/scenes_acl.py:225/242/256` and passed on in `application/scene.py:163` |
| `own_template_id` in the host | OK | `src/frontend/src/api/scenes.ts:58`. Fixtures are typed with the field (`test/fixtures/scenes.ts:64`) |
| `own_template_id` in the plugin | OK | `plugins/scenes/src/domain.ts:99`. `CustomizePage.tsx::restoreTemplateName` drops the template name for a term with `own_template_id === null`, so the confirm says „Termin wróci do sceny grupy.” |
| Same restore text on host and plugin | OK | Both build it with `restoreBody()` from `features/scenes/sceneCopy.ts`, which has no imports: the host in `SceneCustomizeControls.tsx:152`, the plugin in `CustomizePage.tsx:2`. The plugin reads the flag from `scene.own_template_id`; the host reads it from `term.scene_template_id` (`TermEditForm.tsx:93`). Both come from the same column, so the text matches unless the form's term data is stale (I5) |
| C1: a plain „Zapisz” never resets the scene | **Holds** | `TermEditForm.tsx:207-208` sets `patch.scene_template_id` only for `scenePick.kind === "template"` or `"group"`. The default pick (`SAVED_SCENE_PICK`) sends nothing. The `TermEditFormScene` C1 test passes |
| nginx `scene_uploads` limit | OK | `nginx.conf:9` sets `rate=6r/m`. The location at `:77` (`^/api/(groups\|terms)/[^/]+/scene/(background\|avatar)$`) has `burst=3 nodelay`, `limit_req_status 429` and `client_max_body_size 16m`. It inherits the server-level `proxy_set_header` lines. `@too_many_requests` returns the JSON envelope `{"status":429,…,"message":"Za dużo zapytań naraz. …"}`. GET/PUT on `/scene` and `DELETE …/scene/custom` are left unlimited, as intended |
| Plugin behaviour on a 429 during an upload | OK | The host returns `{status: 429, body}` (`PluginMessageHandler.ts:110-112`). `domain.ts:155-157` throws `ApiError(429, "Za dużo zapytań naraz. …")`. In `useSceneAutosave` this is not a 409, so the op (including the `File`) goes back to the head of the queue and the queue halts. The status reads „Nie zapisano: Za dużo zapytań naraz. Odczekaj chwilę i spróbuj ponownie.” „Ponów” (`CustomizePage.tsx:199`) sends it again. Nothing is lost. The host's `saveState("error")` keeps the close guard active |

## 3. Gaps

### Critical
None.

### Warning
- **W2 (carried over):** the feature has never run live. This is the next workflow phase (E2E). It should cover:
  - group „Dostosuj scenę”, then dragging a seat, uploading a background and the dim slider;
  - a term's copy-on-write;
  - „Przywróć szablon”, checking the text for a term with and without its own template;
  - a plain „Zapisz” afterwards (C1);
  - a 409 from a second tab.

### Info
- **I5 (new, minor):** the host builds the term restore text from the form's `term.scene_template_id`, and the plugin builds it from the freshly fetched `own_template_id`. They can differ only while the form holds stale term data. The host could read `scene.own_template_id` from `useOrganizerScene` and use one source for both. Cosmetic only; the restore itself is unaffected.
- **I6 (new):** the rate limit also counts `DELETE …/scene/background|avatar`, and all groups and terms share one zone per IP. After about 4 quick image operations, the next one waits about 10 s. Users behind one NAT share the budget. Recovery works through „Ponów”, and nothing is lost.
- **I7 (new):** no plugin test asserts a 429 specifically. It uses the generic-error branch, which is tested. A one-case test would pin the "retry keeps the File" behaviour.

## 4. Functional completeness
About 97 %. Every path in AC 16–24 exists in code with passing tests. The W1 robustness gap is fixed. What remains is seeing it work live (W2).

## 5. Action plan

| # | Task | Done when | Priority | Effort |
|---|---|---|---|---|
| 1 | E2E phase: live run (upgrade the DB to head, `PUT /api/plugins/scenes/manifest` with `scene.editor`, plugin and host dev servers) following the W2 scenario | The term page and search tile show the custom scene, the term is copied once, Zapisz keeps it, and a second tab gets the conflict banner | High | 1–2 h |
| 2 | Release checklist: rebuild `web` and `frontend` (nginx with `sceneCopy.ts` and the rate limit), re-register the manifest in each environment | The checklist names these steps | Medium | 10 min |
| 3 | Optional: a 429 upload test in `useSceneAutosave.test.ts` | A test shows that after a 429, „Ponów” re-sends the same file | Low | 15 min |
| 4 | Optional: one source for the term restore flag on the host (I5) | The host text comes from `own_template_id` | Low | 15 min |
| 5 | Optional: watch for 429s in nginx logs after release and raise the burst if organizers hit it | A decision is recorded | Low | — |

## 6. Verdict
**⚠️ Gaps, but no blocker in code.** The W1 fix is correct and covered by tests. The new contract field and the shared copy are consistent across backend, host and plugin. The nginx limit fails gracefully into a retryable error. C1 still holds. W2 remains, and the E2E phase closes it.
