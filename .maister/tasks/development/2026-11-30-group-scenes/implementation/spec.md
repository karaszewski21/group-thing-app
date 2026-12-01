# Specification: Group scenes, phase 1

## TL;DR
- A new leaf context `app/scenes` stores admin scene templates: a 4:5 layout of 160 × 200 points, a background, an avatar and a publish flag. The admin edits them in a new iframe plugin, `plugins/scenes`, which a custom nginx image serves at `/plugins/scenes/` on the same domain.
- Groups and terms get nullable `scene_template_id` columns. The scene shown is the term's template, then the group's, then the admin default (`app_settings.default_scene_template_id`), then none.
- `groups.layout_mode` and its three hard-coded layouts are removed. They are replaced by the data-driven `SceneView` on the term page and by `SceneAvatar` tiles (template avatar → background → system meeting avatar → brand colour).
- Search shows term, event, group and organization results as 4:5 tiles in a 2/3/4-column grid. The extra data comes from LEFT JOINs inside the existing single `UNION ALL` statement.
- Migrations 0115–0118. No seed and no mapping of existing groups, so every group starts without a scene. Revised after the spec audit (see Revision history).

## Key Decisions
- **Scenes and settings without an import cycle.** `app.settings` imports `app.scenes` only through `settings/infrastructure/scenes_acl.py`, to validate the default template. `app.scenes` never imports `app.settings`: it reads `app_settings.default_scene_template_id` through a lightweight Core `table("app_settings", column(...))` reference in `scenes/infrastructure/settings_acl.py`. This is the same exception the points module already uses for its Core references.
- **One rule for "which scene".** `app/scenes/queries.py::effective_template_id(*candidates)` builds `COALESCE(<candidates…>, (SELECT default_scene_template_id FROM app_settings))`. The groups reads (`resolve_scene` in `groups/infrastructure/scenes_acl.py`), the organization page and search all use it. No Python-side re-implementation exists, and a parity test checks search against the term response.
- **Resolution ignores `is_published`.** A template assigned to a group or term keeps rendering on the term page and the tiles after the admin unpublishes it, until the organizer picks another. The pickers show it checked with the badge "niedostępny – wycofany przez admina" (R9.4). User-confirmed at the audit gate.
- **Validation messages are raised as service-level `ValueError`s** (the `app/settings/service.py::_validate` pattern), so `value_error_handler` returns the Polish text as the top-level `message`. Request schemas only check structure; no user-facing message relies on `PydanticCustomError`, whose text would land in `fieldErrors` under "Validation failed".
- **"Viewer first" means the viewer's own sign-up only:** the seated family whose `party_id` equals `viewer_party_id`. There is no family lookup. User-confirmed at the audit gate.
- **The plugin loads the SDK and `plugin-ui.css` from literal same-origin paths** (`/assets/plugin-sdk.js`, `/assets/plugin-ui.css`) in `plugins/scenes/index.html`. In dev, the plugin's Vite server proxies `/assets` to the host on `http://localhost:5173`. No `.env.*` files: git and Docker ignore them.
- **Unpublishing the current default template returns 409** "To domyślna scena. Najpierw wybierz inną w ustawieniach." The plugin also disables the toggle for the default template. Lock order is always the `app_settings` row first, then the template row, so the settings PUT and the template PUT cannot deadlock.
- **All three FKs (groups, terms, app_settings) use RESTRICT.** Templates have no DELETE endpoint in phase 1.
- **The column `key` is dropped from `scene_templates`.** Requirement 1 lists it, but its only stated uses were the seed and the group mapping, and both are cancelled (minimal implementation). See Open Questions.
- **`updated_at` in the body is the optimistic-lock token** for template PUT and settings PUT, as in `app/settings`. It is not called `expected_updated_at`.
- **Shapes of the read API.**
  - Embedded scenes use one `SceneResponse` shape.
  - The public list returns `{templates, default_template_id}`, so the pickers can name the admin default without another read.
  - `GroupResponse` carries its raw `scene_template_id` plus the resolved `scene` (group → default).
  - `TermResponse` and `PublicTermResponse` carry the raw id plus the resolved `scene` (term → group → default).
  - `PublicCircleResponse` gets no `scene`: the term page reads `term.scene`, so it would have no consumer.
  - Every admin write (create, PUT, uploads, avatar DELETE) returns the full `SceneTemplateAdminResponse` with the new `updated_at`, which the plugin's autosave queue uses as its next token.
- **The system meeting avatar comes from its own public read**, `GET /api/public/settings/meeting-avatar`. The `useMeetingAvatar` hook caches it for 5 minutes (a documented `staleTime` exception), so search and page queries stay unchanged.
- **The plugin preview is a lightweight stage written in the plugin** from the shared, dependency-free `features/scenes/sceneLayout.ts`, which the plugin imports by relative path. The app's `SceneView` is not imported into the plugin, so the plugin bundle gets no Tailwind or Chakra dependency.
- **`PluginFrame` resolves the plugin path relative to the manifest URL.** That way a URL with a base path (`https://…/plugins/scenes/`) keeps its base. Plugins registered with an origin-only URL are unaffected.
- **Points where the binding mockups win over the base spec:**
  - The group picker has no live preview.
  - The organization search tile shows only its cover (or gradient), logo or initials, label and name. The mockup's locality and "N grup · M terminów" lines are dropped. **This is a user-approved deviation from the binding mockup** (audit gate, finding M1): search has no such data and adding it would cost statements.
  - The event tile label uses the primary colour, as in the mockup.
- **`CircleVisualMini` is deleted.** `GroupCard` shows a 4:5 `SceneAvatar` thumbnail instead.

## Open Questions / Risks
- **`key` dropped (decision above).** If the orchestrator wants the column kept, add it as `String(40)` unique, server-generated and read-only. Nothing else in this spec depends on it.
- **Visible regression at deploy.** Every existing group loses its visualization until an organizer picks a scene or the admin sets a default. This is recorded in CHANGELOG. There is no notice to organizers.
- **Plugin same-origin sandbox.** `allow-scripts allow-same-origin` on the same origin does not isolate the plugin. This is an accepted risk for a first-party plugin and is written down in `architecture.md`.
- **The plugin is unreachable in production until three runbook steps are done:** the nginx image build, the manifest registration with the absolute URL including the trailing slash, and a fresh `web` image for the SDK `saveState`.
- **`version_id_col` bumps.**
  - A meeting-avatar upload bumps `app_settings.updated_at`. The settings form no longer remounts on a new token, keeps its unsaved draft and submits the latest token (R11.3). The accepted cost: a change by another admin that this tab has already refetched is overwritten by a dirty draft instead of answering 409.
  - Every template upload bumps `scene_templates.updated_at`; the upload responses carry the new token (R1.9).
  - Picking a group scene bumps `groups.updated_at`.
- **Fresh baselines.** The spec's earlier counts (mypy 19) differ from memory (mypy 15 on 2026-11-26), so take a fresh baseline before implementation.
- **Quality of the content is only checked by eye.** The admin builds every scene. There are no starter templates.
- **The search budget** (≤ 7 statements per mode, ≤ 8 in the acceptance test) must hold with the new joins. It is proven by `count_queries`.

## Goal
Replace the hard-coded group layouts with admin-authored, data-driven scenes. Organizers pick them for a group or a single term. The term page renders them, and search and the organization page show their 4:5 avatar.

## User Stories
- As an **admin**, I want to create, edit and publish scene templates in a drag editor with autosave, so that organizers get good-looking meeting places without code changes.
- As an **admin**, I want to pick a default scene and upload a system meeting avatar in Settings, so that groups without a scene still look good.
- As an **organizer**, I want to choose a scene for my group, so that its term page and tiles look like our real meeting place.
- As an **organizer**, I want to override the scene for one term, for example a campfire for the summer meeting, without changing the group.
- As an **organizer** whose term shows no scene, I want a hint that links to the group edit form, so that I can find the scene picker.
- As a **participant**, I want to see my own sign-up seated on the scene first, with the families who bring things next, so that I can see who is coming.
- As **anyone searching**, I want meetings, groups and organizations as image tiles in a grid, so that I can scan the results quickly.

## Core Requirements

### R1. `app/scenes` bounded context (backend, new)
1. **Files:**
   - `app/scenes/__init__.py`
   - `models.py`
   - `schemas.py`
   - `domain/layout.py`: the pure validation functions for the layout, the background fit and the other fields (raising `ValueError` with the Polish messages of R1.6), the category ordinals and the category labels.
   - `queries.py`: `effective_template_id`, `scene_columns`, `scene_response_from_row`, `scene_avatar`.
   - `service.py`
   - `router.py`, with `admin_router` and `public_router`.
   - `infrastructure/settings_acl.py`
2. **Allowed imports.** Outside `infrastructure/`, the module imports only `app.core`, `app.db`, `app.storage`, `app.outbox` and `app.scenes` (`domain/` imports only itself).
3. **Allowed importers.** `app.scenes` is imported only by:
   - `app/main.py`
   - `groups/infrastructure/scenes_acl.py`
   - `search/infrastructure/scenes_acl.py`
   - `pages/infrastructure/scenes_acl.py`
   - `settings/infrastructure/scenes_acl.py`
4. **Model `SceneTemplate(BaseEntity)`**, table `scene_templates`:

   | Column | Type | Null | Notes |
   |---|---|---|---|
   | `id`, `created_at`, `updated_at` | BaseEntity | no | `updated_at` = the PUT token |
   | `name` | String(80) | no | 1–80 characters after trim |
   | `category` | `SceneCategory` StrEnum via `_enum_column(…, 20)` | no | values: BASIC, SPORT, PARTY, SCHOOL, PUBLIC, HOLIDAYS, TRIP |
   | `organizer_role` | String(40) | yes | blank → NULL |
   | `layout` | JSONB | no | §4.1 format, validated by the `domain/layout.py` functions (R1.6) |
   | `background_media_key` | String(200) | yes | storage prefix, with `/w1600.webp` and `/w400.webp` under it |
   | `background_fit` | JSONB | yes | `{zoom 1–2.5, x −1…1, y −1…1}`; NULL = `{1, 0, 0}` |
   | `avatar_media_key` | String(200) | yes | NULL = the avatar comes from the background |
   | `dark` | Boolean, server default false | no | dark background, so empty seats get a light outline |
   | `is_published` | Boolean, server default false | no | |
   | `sort_order` | SmallInteger, server default 0 | no | 0–999, the order within a category |

5. **Polish UI labels for the categories:** Podstawowe, Sport, Przyjęcia, Szkoła, Miejsca publiczne, Święta, Wyjazdy i plener. Both the plugin and the app show them in this order (the enum declaration order). Because `category` is a VARCHAR, SQL orders by an explicit ordinal, `array_position(ARRAY['BASIC','SPORT','PARTY','SCHOOL','PUBLIC','HOLIDAYS','TRIP'], category)` (or the equivalent `CASE`), built once in `queries.py` from the enum; never `ORDER BY category`.
6. **Validation.** `service.py` calls the `domain/layout.py` validators before any lock, as `app/settings/service.py::_validate` does. Each raises `ValueError` with the Polish message, which `value_error_handler` turns into a 400 whose top-level `message` is that text. The request schemas only describe the structure (numbers, lists, strings, `StrictBool`/`StrictInt`); no range check uses `Field(ge=…)` or `PydanticCustomError`. A structurally malformed body still gets the generic "Validation failed" 400, which the plugin never sends.

   | Rule | Polish message |
   |---|---|
   | `total` is 1–100 | "Liczba osób musi być od 1 do 100." |
   | `rest` is 0…`total − 1` | "Reszta musi być od 0 do liczby osób minus 1." |
   | `len(seats) == total − rest` | "Liczba miejsc musi być równa liczbie osób minus reszta." |
   | `seat_size` is 2.0–8.0 | "Rozmiar awatarów musi być od 2,0 do 8,0." |
   | `organizer`, `rest_point` and every seat have x 4–156, y 4–196 | "Punkty muszą leżeć na scenie (x od 4 do 156, y od 4 do 196)." |

   Valid coordinates are rounded to 0.1, not rejected.

   **`BackgroundFit`:** out-of-range values → "Kadrowanie tła jest poza zakresem (powiększenie 1–2,5, przesunięcie od −1 do 1)."

   **Other fields:**

   | Rule | Polish message |
   |---|---|
   | name | "Nazwa sceny musi mieć od 1 do 80 znaków." |
   | organizer role longer than 40 | "Rola organizatora może mieć najwyżej 40 znaków." |
   | `sort_order` outside 0–999 | "Kolejność musi być liczbą od 0 do 999." |
   | unknown category | "Nieznana kategoria sceny." (`category` is a plain `str` in the requests, checked in the service) |
7. **Schemas:**
   - **`SceneAvatarResponse`** = `{url, thumb_url, fit: BackgroundFit | null}`.
   - **`SceneBackgroundResponse`** = `{url, thumb_url}`.
   - **`SceneResponse`**, the embedded and public shape: `{id, name, category, organizer_role, layout, background: SceneBackgroundResponse | null, background_fit, avatar: SceneAvatarResponse | null, dark, is_published}`.
   - **`SceneTemplateListResponse`** = `{templates: list[SceneResponse], default_template_id: uuid | null}`.
   - **`SceneTemplateAdminResponse`** = `SceneResponse` + `{sort_order, avatar_uploaded: bool, is_default: bool, created_at, updated_at}`.
   - **`CreateSceneTemplateRequest`** = `{name, category, layout}`, `extra="forbid"`.
   - **`UpdateSceneTemplateRequest`** = `{name, category, organizer_role, layout, background_fit, dark, is_published, sort_order, updated_at}`. It is a full replace with `extra="forbid"`, and `StrictBool`/`StrictInt` where relevant.
   - Both requests type `layout` and `background_fit` structurally only (R1.6); the ranges are checked in the service.
8. **Avatar rule (`queries.scene_avatar`).**
   - With an uploaded avatar → its renditions, `fit: null`.
   - Otherwise, with a background → the background renditions with `background_fit`.
   - Otherwise → `null`.
   - With `storage is None` → `null`, and `background: null`.
9. **Admin API.** All routes are ADMIN only (matrix row 84).

   | Method | Path | Behaviour |
   |---|---|---|
   | Method | Path | Status and body | Behaviour |
   |---|---|---|---|
   | GET | `/api/admin/scene-templates` | 200, a bare JSON array of `SceneTemplateAdminResponse` | Every template, ordered by the category ordinal (R1.5), then `sort_order`, then `name`. `is_default` is read through `settings_acl`. |
   | POST | `/api/admin/scene-templates` | 201 `SceneTemplateAdminResponse` | A draft (`is_published=false`, `dark=false`, `sort_order=0`, no media). The plugin sends the starting layout from `sceneLayout.defaultLayout()`. |
   | GET | `/api/admin/scene-templates/{id}` | 200 `SceneTemplateAdminResponse` | 404 "Nie znaleziono szablonu sceny." |
   | PUT | `/api/admin/scene-templates/{id}` | 200 `SceneTemplateAdminResponse` with the new `updated_at` | Full replace. See the steps below this table. |
   | POST | `/api/admin/scene-templates/{id}/background` | 200 `SceneTemplateAdminResponse` with the new `updated_at` and `background_fit: null` | Multipart `file`. Replaces the background and resets `background_fit` to NULL. |
   | POST | `/api/admin/scene-templates/{id}/avatar` | 200 `SceneTemplateAdminResponse` with the new `updated_at` and `avatar_uploaded: true` | Multipart `file`. Replaces the uploaded avatar. |
   | DELETE | `/api/admin/scene-templates/{id}/avatar` | 200 `SceneTemplateAdminResponse` with `avatar_uploaded: false` (and the new `updated_at` when something was cleared) | Idempotent. Clears `avatar_media_key` and stages the old files for deletion. |

   **PUT steps:**
   1. Validate the body in the service (400 with the Polish `ValueError` message, R1.6), before any lock.
   2. Inside `mapped_transaction_conflicts`, lock the `app_settings` row `FOR SHARE` through `settings_acl`.
   3. Lock the template `FOR NO KEY UPDATE` (404 if it is missing). The template row is an FK target of `groups`, `terms` and `app_settings`, so `FOR UPDATE` would conflict with the `FOR KEY SHARE` locks of referencing writes (the featured-items lesson).
   4. Compare `updated_at` (naive UTC). A mismatch is a 409 `SceneTemplateChangedException`: "Ktoś inny zmienił tę scenę. Odśwież stronę."
   5. If the template is the default and `is_published` turns false, return 409 `DefaultSceneUnpublishException` with the message from Key Decisions.
   6. Assign the fields and commit. The response carries the new `updated_at`.

   **Uploads** follow `events.service.set_event_banner`, but do the slow work before taking the lock:
   1. With `storage is None`, answer 409 "Dodawanie zdjęć jest chwilowo niedostępne". This is a local constant, not imported from `users`.
   2. Load the template without a lock (404 if it is missing).
   3. Read at most `MAX_UPLOAD_BYTES + 1`. `images.process_upload` (15 MB) raises its Polish `ValueError` (400).
   4. Put `w1600.webp` and `w400.webp` with `public=True` under a fresh `scenes/{template_id}/{background|avatar}/{uuid4}`. The new prefix collides with nothing, so no lock is needed yet.
   5. Inside `mapped_transaction_conflicts`, lock the template `FOR NO KEY UPDATE`, assign the new key (and reset `background_fit` for a background), and stage the old keys through `outbox_service.append(OBJECTS_DELETE, {"keys": [...]})`.
   6. Commit. On any failure after step 4, roll back and delete the new keys.

   The lock is therefore held only for the row swap, never through image processing or storage PUTs. No moderation.
10. **Public API.** `GET /api/public/scene-templates` is covered by the existing public GET row. It returns `SceneTemplateListResponse` with the published templates only, in the admin order (category ordinal, `sort_order`, `name`). `default_template_id` is always a published template or null.
11. **Helpers** for the ACLs, each a single statement:
    - `published_or_current(db, template_id, current_id)` locks the template `FOR SHARE` and returns whether it may be assigned.
    - `effective_template_id(*cols)` builds the expression.
    - `scene_columns(template_alias)` lists the columns a joining query selects.

### R2. App settings additions (`app/settings`)
1. **Model `AppSettings`:**
   - nullable `default_scene_template_id` (`ForeignKey("scene_templates.id", ondelete="RESTRICT", name="fk_app_settings_default_scene_template_id_scene_templates")`);
   - nullable `meeting_avatar_key` String(200).
2. **`AppSettingsResponse`** adds `default_scene_template_id` and `meeting_avatar: {url, thumb_url} | null`. **`AppSettingsUpdateRequest`** adds a required `default_scene_template_id: uuid | None`: the PUT is a full replace, so the key must be present.
3. **`update_settings`:**
   1. `_validate` as today (service-level `ValueError`, 400).
   2. Lock settings `FOR UPDATE`.
   3. Compare `updated_at`, as today (409 "Ustawienia zostały zmienione w międzyczasie. Odśwież stronę."). The compare comes first, so a stale form whose chosen template was meanwhile unpublished gets "refresh", not a 400.
   4. If the id is non-null, call `settings/infrastructure/scenes_acl.lock_published(db, id)`: it locks the template `FOR SHARE` and checks `is_published`.
   5. If the template is unknown or unpublished, answer 400 "Domyślna scena musi być opublikowanym szablonem." (a service-level `ValueError`, so the message is top-level).
4. **Meeting avatar routes:**
   - `POST /api/admin/settings/meeting-avatar` (multipart `file`) → 200 `AppSettingsResponse` with the new `updated_at` and `meeting_avatar` set.
   - `DELETE /api/admin/settings/meeting-avatar` (idempotent) → 200 `AppSettingsResponse` with `meeting_avatar: null` (and the new `updated_at` when something was cleared).
   - Same upload pipeline as R1.9 (storage check, `process_upload` and the PUTs before the lock), under `settings/meeting-avatar/{uuid4}`, then the settings row locked `FOR UPDATE` only for the key swap and the outbox deletion of the old keys.
5. **Public read.** `GET /api/public/settings/meeting-avatar` returns 200 `{url, thumb_url}`, or 200 with the JSON body `null` when nothing is uploaded or storage is off. It lives on a `public_router` in `app/settings/router.py`.
6. **Allowed imports.** Settings code outside `infrastructure/` imports only `app.core`, `app.db`, `app.storage`, `app.outbox` and `app.settings`. The importers stay `main.py` and `groups/infrastructure/settings_acl.py`.

### R3. Groups and terms (`app/groups`)
1. **Models:**
   - `Group.layout_mode` and `GroupLayoutMode` are removed.
   - `Group.scene_template_id` and `Term.scene_template_id` are added: nullable UUIDs with `ForeignKey(..., ondelete="RESTRICT")` named `fk_groups_scene_template_id_scene_templates` and `fk_terms_scene_template_id_scene_templates`. Plain FK id columns; no `relationship()`.
2. **New `groups/infrastructure/scenes_acl.py`** provides:
   - `resolve_scene(term_col, group_col)` = `scenes.effective_template_id(term_col, group_col)`;
   - `group_scene(group_col)` = `effective_template_id(group_col)`;
   - `load_term_scenes(db, storage, term_ids)` → `dict[term_id, SceneResponse | None]`, one statement: terms JOIN groups LEFT JOIN scene_templates ON `resolve_scene`;
   - `load_group_scenes(db, storage, group_ids)` → `dict[group_id, SceneResponse | None]`, one statement;
   - `check_assignable(db, template_id, current_id)`;
   - re-exports of `SceneResponse` and `SceneAvatarResponse`.
3. **Requests:**
   - `UpdateGroupRequest`: `layout_mode` is removed, and `scene_template_id: uuid | None` is applied when it is in `model_fields_set` (`null` clears it).
   - `CreateTermRequest` and `UpdateTermRequest` gain `scene_template_id: uuid | None`:
     - omitted → unchanged (NULL on create);
     - `null` → inherit;
     - an id → override.
   - `create_term` never copies the group's scene. The create requests for groups do not change: there is no picker on group create.
4. **Validation**, in `update_group`, `create_term` and `update_term`, before anything is assigned:
   - A non-null id must be a published template, or equal the row's current `scene_template_id` (an assigned template the admin unpublished stays valid and keeps rendering).
   - Otherwise: 400 "Wybierz opublikowaną scenę." (a service-level `ValueError`).
   - The template row is locked `FOR SHARE` after the group or term row.
   - The authorization is the same as today: active organizer, otherwise 403. No new matrix rows.
5. **Responses:**
   - `GroupResponse`: `layout_mode` is removed; it adds `scene_template_id` and `scene: SceneResponse | None` (group → default).
     - Single responses use `load_group_scenes([id])`.
     - `GET /api/groups` makes one batched call.
     - The routes take a `Storage` dependency.
   - `TermResponse` adds `scene_template_id` and `scene` (term → group → default). This happens in `router/terms.py::_term_response` and in `application/terms.py::_term_responses(…, with_scenes=True)`.
     - `with_scenes=False` serves `MyTermResponse`, which is unchanged.
     - `GET /api/groups/{id}/terms` costs one constant extra statement.
   - `PublicCircleResponse`: `layout_mode` is removed. It gains no `scene` field (no consumer: the term page reads `term.scene`).
   - `PublicTermResponse` adds `scene_template_id` and `scene`. `public_view.py` makes at most 2 constant extra statements.
   - `GroupAccessDetails` adds `viewer_party_id: uuid | None` (the caller's own profile `party_id`, `None` for anonymous). No family members are looked up: "viewer first" seats only the sign-up whose `party_id` equals it.
6. **`repository.list_owner_public_groups`** selects `scene_columns()` through a LEFT JOIN on `group_scene(Group.scene_template_id)`, in the same statement.

### R4. Pages, search and the organization page (backend)
1. **Pages:**
   - `OrganizationGroupResponse.layout_mode` is replaced by `scene_avatar: SceneAvatarResponse | None` (group → default).
   - `pages/application/organization_page.py::_group_tile` builds it from the repository row through a new `pages/infrastructure/scenes_acl.py`, which re-exports `SceneAvatarResponse` and `scene_avatar`.
   - `pages/infrastructure/groups_acl.py` drops the `GroupLayoutMode` re-export.
   - The budgets SCHEDULE 13 and GROUP_TERMS 5 stay the same.
2. **Search schemas:**
   - `TermMeta` adds `scene_avatar: SceneAvatarResponse | None`.
   - `GroupMeta` adds `scene_avatar`.
   - `EventMeta` adds `banner_thumb_url: str | None` (`w400.webp` of an APPROVED `event_banners` row, otherwise null).
   - `OrganizationMeta` adds `logo_thumb_url` and `cover_thumb_url: str | None` (the newest APPROVED LOGO and COVER `media` of the organization's party).
3. **Search union.** `_row` gets the typed columns `scene_avatar_key`, `scene_background_key`, `scene_background_fit` (JSONB), `banner_key`, `logo_key` and `cover_key`, typed NULL in the branches that do not use them.
   - **Terms:** LEFT JOIN `scene_templates` ON `resolve_scene(term.scene_template_id, group.scene_template_id)`, through `search/infrastructure/scenes_acl.py`.
   - **Groups:** LEFT JOIN ON `group_scene`.
   - **Events:** LEFT JOIN `event_banners` with `status = APPROVED`, through `search/infrastructure/events_acl.py`.
   - **Organizations:** two LATERALs for the newest APPROVED media per slot, through a new `search/infrastructure/media_acl.py`.
4. **Storage.** `search()` passes `storage` to `search_meetings` and `_meeting_results`, which build the URLs (null without storage).
5. **Budget.** There are no new statements: ≤ 7 per mode (`test_search_api.py`) and ≤ 8 in acceptance. The cache headers do not change.
6. **No new reserved slug.** The plugin lives under `/plugins/scenes/`, and `plugins` is already reserved (`app/organizations/slugs.py:59`). The static `public/scenes/` art that motivated a `scenes` slug is cancelled.

### R5. Authorization matrix (`app/core/authorization_matrix.py`)
- Row 83 is widened to `(_methods("GET", "PUT", "POST", "DELETE"), r"^/api/admin/settings(/meeting-avatar)?$", ("ADMIN",))`.
- A new row 84, `(None, r"^/api/admin/scene-templates(/.*)?$", ("ADMIN",))`, goes right after row 83, before the catch-all.
- The public reads are covered by the `/api/public/` GET row.
- Update the matrix-length and row tests.

### R6. Migrations (`src/backend/alembic/versions/`)

| Revision | Upgrade | Downgrade |
|---|---|---|
| `0115_scene_templates` (schema) | Creates `scene_templates`: `pk_scene_templates`, `gen_random_uuid()`, the server defaults from R1.4, `SET LOCAL lock_timeout = '5s'`. | Stage `storage.objects_delete` outbox rows for every non-null `background_media_key` and `avatar_media_key` (both renditions, ≤ 1000 keys per row, as 0069 does), then drop the table. |
| `0116_group_term_scene_columns` (schema) | Nullable `groups.scene_template_id` and `terms.scene_template_id` with the named RESTRICT FKs. No backfill and no indexes (nothing filters by template). `lock_timeout`. | Drop the FKs, then the columns (lossy). |
| `0117_drop_group_layout_mode` (schema) | `lock_timeout`; drop `groups.layout_mode`. | Re-add `layout_mode VARCHAR(10) NOT NULL server_default 'CIRCLE'`: every group becomes CIRCLE. |
| `0118_app_settings_scene_columns` (schema) | `app_settings.default_scene_template_id` (nullable, RESTRICT FK `fk_app_settings_default_scene_template_id_scene_templates`) and `meeting_avatar_key` String(200). `lock_timeout`. | Stage an outbox delete for the meeting avatar's renditions, then drop the FK and the columns. |

Each revision has a docstring in the 0114 style.

### R7. Shared geometry: `src/frontend/src/features/scenes/sceneLayout.ts` (new, no imports)
Pure functions and types, shared by the app and the plugin:
- Types `SceneLayout` and `BackgroundFit`.
- Constants: `SCENE_WIDTH` 160, `SCENE_HEIGHT` 200, the ranges, `SEAT_GRID` 8 over 12–148 × 12–188, `OVERLAP_FACTOR` 1.9, `MAX_TOTAL` 100.
- `seatFamilies(families, seatCount)`. Priority:
  1. `isViewer` (only the viewer's own sign-up, R3.5);
  2. `sharesItem || bringsItem`;
  3. sign-up order.

  It returns the seated families, the ghost count and the rest count (`n − S` when `n > S`).
- `imageBox(naturalWidth, naturalHeight, fit)`: cover scaling × zoom and the §5.3 offsets, in scene units. A percentage helper converts the result for any 4:5 frame.
- `addSlot(layout)`: the grid point farthest from every point.
- `setTotal`, `setRest`, `removeSeat(layout, index)`, `moveBy(point, dx, dy)` with clamping and rounding to 0.1.
- `overlaps(layout)` → the pairs closer than `1.9 × seat_size`.
- `defaultLayout()`: 12 seats in a ring, `rest` 0, the organizer at the top and `rest_point` at the bottom right.
- `seatCountLabel(n)`: the full Polish plural rule. `n === 1` → "1 miejsce"; `n % 10` in 2–4 and `n % 100` not in 12–14 → "miejsca" ("2 miejsca", "22 miejsca"); everything else → "miejsc" ("5 miejsc", "12 miejsc", "25 miejsc"). The mockup's "22 miejsc" is a mockup error.

### R8. Renderer and avatar (frontend, `src/frontend/src/features/scenes/`)
1. **`SceneView.tsx`**
   - **Container:** `aspect-ratio: 4/5`.
   - **Layers, in order:**
     1. the background `<img>`, positioned by `imageBox`, or neutral `#EEE8DC`;
     2. `GhostSeat`s (with a light outline when `dark`);
     3. `FamilySlot`s;
     4. the rest point;
     5. `OrganizerAvatar` with `title` = `organizer_role`.
   - **Positions:** in percentages (`x/160`, `y/200`). The diameter is `2·seat_size/160` of the width.
   - **Rest point:** a `<button aria-label="Pokaż N kolejnych osób">+N</button>` that calls `onShowAll`.
   - **Plain `<img>` only.** `SceneView` never uses `SafeImage` or `isValidImageUrl`.
   - **Image positioning before and after load** (same rule in `SceneAvatar`): `imageBox` needs the natural size, so until the image's `onLoad` the `<img>` fills the frame with CSS `object-fit: cover` centred (no layout shift: the 4:5 container fixes the size). In `onLoad`, the component reads `naturalWidth`/`naturalHeight` into state and from then on applies the `imageBox` percentages. The server render and the first client render therefore produce the same centred-cover markup (SSR-safe, no browser globals during render).
   - `FamilySlot`, `GhostSeat` and `OrganizerAvatar` are adapted to fill a positioned wrapper. They keep the markers, the selection and the scroll to the attendee entry.
2. **`SceneAvatar.tsx`.** Props: `avatar: SceneAvatarResponse | null`, `fallbackInitial: string`, and size classes. The chain:
   1. `avatar`, positioned by `imageBox` once loaded (`fit` null = centred cover; before load, centred cover as in R8.1);
   2. otherwise the system avatar from `useMeetingAvatar()`;
   3. otherwise the brand fill (`bg-primary`) with a white initial.

   `alt=""`, plain `<img>`.
3. **`features/terms`:**
   - `GroupVisualization` keeps the "Nikt się jeszcze nie zapisał" pill and `ExchangeLegend`. It renders `SceneView` from `term.scene`, which is resolved.
   - **`termViewState.ts`:** the `content` view of `resolveTermView` gains `viewerPartyId: string | null`, taken from `access.viewer_party_id`. The view state flattens `access` and does not keep it, so nothing reads `access.*` directly. Its `it.each` table tests gain the new field (including an anonymous row with `null`).
   - `TermVisualization`:
     - reads `view.isOrganizer` and `view.viewerPartyId` from the term view (not `access.*`);
     - with a scene, renders a `<section aria-labelledby>` whose visible `<h3>` is "Kto przychodzi" (mockup B), replacing today's `aria-label="Krąg zajęć"`;
     - with no scene, renders nothing for participants;
     - for an organizer (`view.isOrganizer`), renders the hint card instead: "🎭 Dodaj scenę grupy", "Scena pokaże uczestników jak przy ognisku albo na boisku. Widzisz to tylko Ty jako organizator.", and a link "Wybierz scenę" to `/groups/{groupId}/edit`;
     - when `onShowAll` fires, scrolls to the attendee list and focuses it.
   - `termViewModel.buildVisualizationFamilies(group, viewerPartyId)` takes the viewer's party id as a second argument and sets `isViewer` on the family whose `party_id` equals it. `VisualizationFamily` gains `isViewer?: boolean`. `test/termViewModel.test.ts` is updated for the new signature.
4. **Deleted:**
   - `CircleLayout.tsx`, `PitchLayout.tsx`, `TableLayout.tsx`;
   - `utils/layoutPositions.ts` and its test;
   - `getStableSlotOrder`, `GHOST_SEATS`;
   - the `GroupLayoutMode` and `LayoutProps` types;
   - `organization-public/blocks/CircleVisualMini.tsx`;
   - `LAYOUT_LABEL` in `GroupCard.tsx` and the label it renders;
   - `features/groups/GroupDetailsPage.tsx`: its local `LAYOUT_LABEL` and the "Układ" details row;
   - `features/groups/GroupsView.tsx`: its local `LAYOUT_LABEL` and the layout-icon `Link` ("Zmień układ grupy …"), with no replacement (the pencil "Edytuj grupę" link already leads to the same edit page);
   - `LayoutModeIcon` in `components/shared/appIcons.tsx` (its only use is `GroupsView.tsx`);
   - `api/organizations.ts`: `OrganizationGroup.layout_mode` is replaced by `scene_avatar: SceneAvatarResponse | null` (R4.1), and the `GroupLayoutMode` import goes;
   - backend `tests/test_group_layout_mode.py`.
5. **`GroupCard.tsx`** shows a 4:5 `SceneAvatar` (`group.scene_avatar` of `OrganizationGroup`, with the group initial) where `CircleVisualMini` was. `GroupTermsHero` inherits it.

### R9. Scene picker (frontend, `features/scenes/ScenePicker.tsx`)
1. **Data and markup.**
   - The data comes from `useSceneTemplates()` (`GET /api/public/scene-templates`), built on `api/scenes.ts`.
   - The markup is `role="radiogroup"` with `aria-labelledby` on a visible `<h3>`.
   - Options are `role="radio"` with `aria-checked` and a roving tabindex from `components/shared/rovingIndex.ts::nextIndex` (the `LayoutTab.tsx` pattern). Arrows move and select; Space and Enter select.
   - Categories are separated by headings.
   - Each tile shows a 4:5 `SceneAvatar`, the name and `seatCountLabel(layout.seats.length)`.
   - **Loading** shows a skeleton. **On error:** "Nie udało się wczytać scen." with "Spróbuj ponownie".
2. **Group variant** ("Wygląd grupy", intro "Scena pokazuje się na stronie terminu i na kaflach w wyszukiwarce."). It appears in `GroupFormFields` only when editing, replacing the layout select. The first option is `null`:
   - With a default template: "Domyślna scena ({name})", subtitle "Ustawiona przez administratora. Zmieni się, gdy admin wybierze inną.", thumbnail = the default's avatar.
   - Without one: "Bez sceny", subtitle "Na stronie terminu nie będzie sceny; kafle pokażą awatar systemowy.", thumbnail = `SceneAvatar` with `avatar=null`.
3. **Term variant** ("Wygląd spotkania", intro "Domyślnie termin wygląda jak grupa. Możesz wybrać inną scenę tylko dla tego spotkania."). It appears in `TermEditForm`, `AddTermView` (through `AppDataContext` and `termDraft.ts`) and `FirstTermStepperOrganizer`. The first option is `null`, labelled from the group's raw and resolved scene in `myGroups`:

   | Case | Label | Subtitle |
   |---|---|---|
   | The group has its own scene | "Jak w grupie ({name})" | "Zmiana sceny grupy zmieni też ten termin." |
   | The admin default applies | "Jak w grupie (Domyślna scena: {name})" | "Grupa nie ma własnej sceny – działa domyślna admina." |
   | No scene at all | "Jak w grupie (brak sceny)" | "Ani grupa, ani admin nie mają sceny." |

   While the value is not null, an info line reads "Ten termin ma inną scenę niż grupa."
4. **Unpublished current template.**
   - While the saved value points to an unpublished template, that template is not in the public list. Its tile is rendered from the row's resolved `scene`: checked, grayscale, with the badge "niedostępny – wycofany przez admina".
   - After the user selects another option, the tile stays visible with `aria-disabled="true"` and cannot be selected again. Cancelling the form restores it.
5. **Write paths:**
   - `AppDataContext` replaces `layoutMode` with `sceneTemplateId: string | null`, seeded from `group.scene_template_id`. `saveEditGroup` always sends `scene_template_id`.
   - `TermEditForm` adds `scene_template_id` to the PATCH only when it changed.
   - The create paths always send it (`null` = inherit).
   - `api/groups.ts` and `api/terms.ts`: remove `GroupLayoutMode` and `layout_mode`; add the new fields and types.

### R10. Search tiles (frontend, `features/search/`)
1. **Meetings mode** renders one `<ul>` grid: 2 columns, 3 from 720 px, 4 from 1100 px, gap 12 px. Every tile is one `Link` with `aspect-ratio: 4/5`, a `title` attribute and an sr-only line with the full date (and the group or organizer name). The products mode is unchanged.
2. **The four tiles.** New names avoid the existing `TermCard` and `EventCard`.
   - **`TermSearchTile.tsx`.**
     - A full-tile `SceneAvatar` (`meta.scene_avatar`, initial of the title) under a gradient from transparent at 35 % to `rgba(10,20,15,.88)`.
     - A white date chip at the top left ("SOB 30 LIS", from `utils/dayjs.ts`), and the orange "+N pkt" at the top right when `attendance_points > 0`.
     - At the bottom: the label "Spotkanie", the title (2-line clamp), "godzina · miejsce" (1 line), and the pill "W Twoich grupach" when `in_my_groups`.
   - **`EventSearchTile.tsx`.**
     - The top is a 4:3 `banner_thumb_url` (centred cover). Without one, a brand fill with a calendar icon. The date chip sits on top.
     - The bottom is a white strip with the label "Wydarzenie" in the primary colour, the title (2 lines) and "godzina · miejsce".
     - The organizer goes in the sr-only line and the `title`.
   - **`GroupSearchTile.tsx`.**
     - A full-tile `SceneAvatar` (`meta.scene_avatar`) with the gradient.
     - The label "Grupa", the title, the organizer (subtitle), "Najbliżej: {dd} {D MMM}, {HH:mm}" when `next_starts_at` is set, and "W Twoich grupach" when `in_my_groups`.
   - **`OrganizationSearchTile.tsx`.**
     - A white tile. The top 42 % is the cover (`cover_thumb_url`, or a `primary-soft → accent` gradient).
     - A 60 px logo (`logo_thumb_url`, or the initials) overlaps the cover's lower edge.
     - Below: the label "Organizacja" (primary colour) and the name.
     - No locality line and no "N grup · M terminów" line: a user-approved deviation from the binding mockup (Key Decisions).
3. **Gradient fallback.** Under `@media (prefers-reduced-transparency: reduce)` the gradient becomes a solid dark band. This is the only custom CSS, in `globals.css`.
4. **Removed:** `MeetingResultTile.tsx`, and the group and organization `DirectoryRow` branches of `SearchResultCard.tsx` (deleted if nothing else uses them). `api/search.ts` gets the new meta fields.

### R11. Admin settings UI (`features/admin/SettingsPage.tsx`, Chakra)
1. **"Domyślna scena" box.**
   - A labelled select: "Brak" plus the published templates from `useSceneTemplates`.
   - Help: "Pokazuje się w grupach i terminach, które nie mają własnej sceny. Tylko opublikowane szablony."
   - Note: "„Brak” = grupy bez sceny mają stronę terminu bez sceny i awatar systemowy na kaflach."
   - It is saved by the existing "Zapisz" in one full PUT with `max_featured_items`.
2. **"Domyślny awatar spotkania" box.**
   - Help: "Kafel terminu lub grupy bez sceny (i bez domyślnej sceny z obrazem). Format 4:5, JPG/PNG/WebP do 15 MB."
   - A 4:5 preview: the uploaded image, or the brand fill with "A".
   - "Wgraj nowy": a file input. It checks the type and the 15 MB limit on the client first; otherwise the inline error "Plik musi być obrazem JPG, PNG lub WebP do 15 MB."
   - "Usuń (wróć do koloru marki)": deletes at once, without a dialog.
3. **Hooks.**
   - `useAppSettings` gains `uploadMeetingAvatar` and `deleteMeetingAvatar`. They await the invalidation of the settings and meeting-avatar prefixes.
   - **The form survives a new `updated_at`.** `SettingsPage` drops the `key={data.updated_at}` remount of `SettingsEditor`. The editor seeds its draft (`max_featured_items`, `default_scene_template_id`) once, tracks whether it is dirty, and re-seeds from new query data only while it is not dirty (for example after its own successful save). An avatar upload or delete therefore never discards an unsaved draft.
   - At submit time the editor sends the `updated_at` from the latest query data, so an upload does not cause a self-inflicted 409.
   - **Separate request type.** `api/settings.ts` adds `AppSettingsUpdateRequest = {max_featured_items, default_scene_template_id, updated_at}`. `updateAppSettings` and `useAppSettings().update` take it instead of `AppSettingsResponse`, so `meeting_avatar` is never sent (the backend request has `extra="forbid"`).
4. **Hooks and APIs to add.**
   - New hooks: `hooks/useMeetingAvatar.ts` (`staleTime` 5 min) and `hooks/useSceneTemplates.ts`.
   - New `api/scenes.ts`.
   - `api/settings.ts` gets the new fields and the upload and delete calls.

### R12. Plugin host (frontend)
1. **`plugins/host/PluginMessageHandler.ts`:**
   - `MessageHandlerOptions.onSaveState?: (pluginId, state: "idle" | "saving" | "error") => void`.
   - A fire-and-forget branch `saveState` that ignores any other value.
   - Two `UPLOAD_IMAGE_RULES` for `^/api/admin/scene-templates/<uuid>/(background|avatar)$`: 15 MB, JPEG/PNG/WebP, POST.
2. **`plugins/host/PluginHost.tsx`.** The existing single `createMessageHandler(iframeRegistry, { onSaveState })` keeps per-plugin state. The context exposes `saveStateOf(pluginId)` (default `"idle"`) and `resetSaveState(pluginId)`. There is no second listener.
3. **`features/admin/PluginPageRoute.tsx`.**
   - `useNavigationGuard`, imported from the `routing/navigation` facade (as `features/editor/AppearanceEditor.tsx` does), with the predicate `(next) => saveStateOf(id) !== "idle" && (next.pathname === null || !next.pathname.startsWith(basePath))`. `pathname` is `null` when the document itself is left (reload or closed tab), and that case must block too. Plus `UnsavedChangesDialog`.
   - `resetSaveState` runs on unmount.
4. **`plugins/slots/PluginFrame.tsx`** resolves `path` relative to the manifest URL. It joins the path without its leading `/` onto the URL with a trailing `/`.
5. **SDK.** `thisPlugin.saveState(state)` is added to `plugins/sdk.ts` (types) and to `src/frontend/src/plugin-sdk/this-plugin.ts` and `types.ts` (runtime, built by `build:sdk`). The `uploadImage` doc becomes "15 MB for scene uploads; 5 MB for the event banner".
6. **Admin navigation.** Extract `PluginMenuItems` from `Sidebar.tsx` into `components/layout/PluginMenuItems.tsx`. Render it in `MobileDrawer.tsx` in a "Pluginy" section, under the same condition as the Plugins entry (`hasPluginManagement || isAdmin`), closing the drawer on click. No icon-map change: the manifest uses `icon: "drama"`, which `components/shared/Icons.tsx::resolveIcon` already turns into lucide `Drama` through its kebab-to-Pascal lookup.

### R13. Plugin `plugins/scenes` (new Vite app)
1. **Project setup:**
   - **Structure:** the same as `plugins/events`, `"name": "scenes-plugin"`.
   - **Dependencies:** react, react-dom, react-router-dom; the dev dependencies of `plugins/events` plus vitest, jsdom, @testing-library/react and @testing-library/jest-dom, pinned to the versions `src/frontend` already uses (`vitest` ^3.2.4, `@testing-library/react` ^16.3.2, `@testing-library/jest-dom` ^6.9.1, and `src/frontend`'s jsdom). No `@testing-library/user-event`: `src/frontend` does not use it, so the tests use `fireEvent`.
   - **Scripts:** `dev`, `build`, `test`.
2. **`vite.config.ts`:**
   - Port 3005 with `strictPort`.
   - `base` is `"/plugins/scenes/"` in a build and `"/"` in dev.
   - `server.fs.allow` includes the repo root, for the relative `sceneLayout.ts` import.
   - `server.proxy: { "/assets": "http://localhost:5173" }`, so the literal same-origin SDK and CSS paths of `index.html` reach the host's dev server. The plugin's own build assets live under `/plugins/scenes/assets/`, so they never collide.
   - Vitest uses `environment: "jsdom"` and a setup file that stubs `window.PluginSDK` before any module calls `getSDK()`.
3. **`index.html`** references the same-origin paths literally: a classic `<script src="/assets/plugin-sdk.js">` (not `type="module"`, so Vite leaves it unbundled) and `<link rel="stylesheet" href="/assets/plugin-ui.css">`. In production nginx serves both from the `web` service on the same domain; in dev the Vite proxy (R13.2) forwards them. No `%VITE_…%` placeholders and no `.env.*` files: `.gitignore` and `.dockerignore` exclude them, so the nginx image build would not see them.
4. **`manifest.json`:** `name` "Sceny", `url` `http://localhost:3005`, `extensionPoints: [{type: "menu.main", label: "Sceny", icon: "drama", path: "/", priority: 50}]`.
5. **Routing.** `src/main.tsx` uses `BrowserRouter` with `basename` from `import.meta.env.BASE_URL`, and two routes:
   - `/` → `TemplateListPage`;
   - `/templates/:id` → `TemplateEditPage`.

   `src/domain.ts` holds typed wrappers over `sdk.hostApp.fetch`/`uploadImage` with status checks. Errors carry the server's top-level `message`, which is the Polish text for every validation 400 (R1.6).
6. **List page** (per `screen:admin-plugin-scenes-list`):
   - Title "Sceny" and "＋ Nowy szablon". The button POSTs `defaultLayout()` with the name "Nowy szablon" and category BASIC, then navigates to the editor.
   - The hint "Kliknij szablon, żeby go edytować. Domyślną scenę wybiera się w Settings."
   - Category sections with 4:5 thumbnails, the name, `seatCountLabel`, the badge "Opublikowany" or "Szkic", and the marker "Domyślna" when `is_default`.
   - No usage counts.
7. **Edit page:**
   - **Metadata fields:** Nazwa, Kategoria (select), Rola organizatora, Kolejność, the switch "Opublikowany" (disabled when `is_default`, with the hint "To domyślna scena. Najpierw wybierz inną w ustawieniach."), the switch "Ciemne tło", and "Wgraj tło".
   - **`SceneEditor`** (`components/SceneEditor.tsx`, props `value`, `onChange`, `background`, `mode: "admin"`) with:
     - the fields "Liczba osób" (1–100) and "Reszta" (0…liczba osób − 1);
     - the slider "Rozmiar awatarów" (2.0–8.0);
     - the slider "Miejsca ↔ reszta", where each step right adds a seat through `addSlot` and each step left removes the last one, with `total` constant; its lower bound is one seat (`rest = total − 1`), so it can never empty `seats`;
     - the `aria-live` summary "{S} miejsc na scenie + reszta {rest} = {total} osób";
     - the background fit sliders "Powiększenie" / "Poziomo" / "Pionowo", and dragging the background;
     - the overlap warning "Nachodzą na siebie: 3 i 7". Seats are numbered from 1; the organizer is called "organizator" and the rest point "reszta".
   - **Edit / preview toggle.** The preview shows sample families and "+N", with a "Zapisanych w podglądzie" slider (0…total + 10).
   - **Dragging:** pointer events, `setPointerCapture` on the stage, `touch-action: none`, clamped to the ranges.
   - **Keyboard:**
     - every handle (★ organizer, numbered seats, "+" rest) is a focusable button with an `aria-label`, in seat order;
     - Enter or Space selects;
     - the arrows move by 1, or by 5 with Shift;
     - Delete or Backspace removes the selected seat, but never the organizer or the rest point;
     - **the last seat cannot be removed:** with `seats.length === 1`, Delete/Backspace does nothing and any remove control is disabled, because an empty `seats` would make `rest = total`, which R1.6 rejects, and autosave would loop on "Nie udało się zapisać".
   - **"Cofnij" and Ctrl+Z** undo the last 20 changes, and an undo also autosaves.
   - **"Awatar" section** (`components/AvatarSection.tsx`):
     - 4:5 previews at the term-tile size and the group-card size, plus a full term-tile preview;
     - the default comes from the background and its fit;
     - "Wgraj inny awatar" uploads at once;
     - "Użyj tła sceny" (DELETE avatar);
     - with no background and no avatar, the preview shows the brand fallback.
8. **`hooks/useSceneAutosave.ts`.**
   - **Timing:**
     - drag end → save at once;
     - arrows, sliders and number or text fields → 600 ms debounce;
     - adding or removing a seat, undo, uploads and the avatar DELETE → at once.
   - **Queue:** one request at a time; the latest pending PUT wins; uploads and the DELETE are serialized in the same queue. Each response's `updated_at` becomes the next token. The UI updates optimistically.
   - **Status** (`aria-live`), in this order:
     1. "Zapisywanie…";
     2. "Zapisano";
     3. on error, "Nie udało się zapisać" with "Ponów" (the local state is kept);
     4. on 409, the server message with "Odśwież" (reloads the template).
   - **`saveState`.** `sdk.thisPlugin.saveState` is sent on every status change: `saving` while a request or debounce is pending, `error` after a failure or conflict, `idle` otherwise.
9. **Styles.** `plugin-ui.css` is loaded from the literal same-origin `/assets/plugin-ui.css` (R13.3), plus `src/styles.css` that mirrors the host tokens.
10. **Stage component.** `components/Stage.tsx` is a lightweight stage built from `sceneLayout.ts`. The plugin does not import `SceneView`.

### R14. Hosting, documentation and operations
1. **Custom nginx image** (`src/frontend/nginx.Dockerfile`, context = repo root):
   - **Stage 1** is `node:22-alpine`. It runs `npm ci` in `plugins/scenes`, copies the plugin sources and `src/frontend/src/features/scenes/sceneLayout.ts` to the same relative paths, and runs `npm run build`.
   - **Stage 2** is `nginx:1.27-alpine` with `nginx.conf` → `/etc/nginx/conf.d/default.conf` and `dist` → `/usr/share/nginx/plugins/scenes`.
   - In `docker-compose.yml`, the `nginx` service switches from `image:` plus the conf bind-mount to `build:`.
   - `nginx.conf` gets `location /plugins/scenes/ { root /usr/share/nginx; try_files $uri /plugins/scenes/index.html; }` before `location /`.
   - It also gets `location = /plugins/scenes/index.html { root /usr/share/nginx; add_header Cache-Control "no-cache"; }`, so a new build's `index.html` (deep links reach it through `try_files`) is never served stale. The hashed files under `/plugins/scenes/assets/` keep the default caching.
2. **Root `package.json`.** Add `npm --prefix plugins/scenes install` to `install:all`. `dev:all` is unchanged (`npm --prefix plugins/scenes run dev` is documented).
3. **`plugins/CLAUDE.md`:**
   - the `saveState` message;
   - the upload limits;
   - the base path and the literal same-origin SDK/CSS URL pattern (with the dev `/assets` proxy) for nginx-served plugins, and why `.env.*` files cannot carry it;
   - the Vitest setup;
   - fix the stale lines 403 and 421.
4. **`CHANGELOG.md` `## Unreleased`** (Polish bullets):
   - The group layouts (krąg, boisko, stół) are replaced by scenes. Existing groups have no scene until an organizer picks one or the admin sets a default scene.
   - Search shows meetings, groups and organizations as 4:5 tiles.
   - The admin has a "Sceny" plugin, plus the default scene and the meeting avatar in Settings.
5. **`.maister/docs/project/architecture.md`:**
   - **A feature section:** the BC boundaries, the resolution rule, the plugin hosting and the same-origin sandbox risk.
   - **The 0115–0118 runbook:**
     1. `pg_dump` first.
     2. There is no image-only rollback past 0115: an old image fails on the unknown revision, and an old backend needs `layout_mode`.
     3. Deploy backend, web and nginx together, because the old web reads `layout_mode`.
     4. Build the nginx image.
     5. Register the manifest with `PUT /api/plugins/scenes/manifest`, with `url: "https://<host>/plugins/scenes/"` (trailing slash). This is a per-environment step.
     6. Downgrades go from the new image, in the order 0118 → 0115. They are lossy: settings scene and avatar, assignments, templates (with outbox file deletion), and every group's `layout_mode` restored as CIRCLE.
   - **Update `INDEX.md`** to match.
6. **`standards/frontend/data-fetching.md`.** Add the `useMeetingAvatar` `staleTime` exception, so the admin upload and delete await the invalidation of its prefix. Propose this through `/maister:standards-update` during implementation.

## Visual Design
Mockups in `analysis/design-context/` are binding inputs — implementation-planner will attach `Visual References` to UI task groups. Fidelity: hi-fi HTML using the app tokens (`globals.css`). The external canvas is inspiration only.

| ID | Mockup | Requirement | Key elements |
|---|---|---|---|
| `screen:scene-editor` | `mockups/sceny-grupy.html` (Układ miejsc, Obraz, Dopasowanie, Miejsca ręcznie) | R13.7, R13.8 | The editor controls and interactions. Geometry is ported from its `addSlot`, `imageBox` and drag code to 160 × 200. |
| `component:scene-view` | `mockups/sceny-grupy.html` (stage) | R8.1, R13.10 | Background, ghost seats, family slots, rest "+N", organizer |
| `component:scene-gallery` | `mockups/sceny-grupy.html` (cards by category) | R9.1, R13.6 | Category-grouped 4:5 tiles |
| `component:ai-prompt` | `mockups/sceny-grupy.html` | out of scope (phase 2) | — |
| `screen:admin-scenes-canvas` | external canvas | inspiration only | — |
| `screen:search-grid` | `mockups/wyszukiwarka-siatka-spotka-4-5.html` | R10.1 | 2/3/4 columns, gap 12, the three fallback states (scene, system avatar, brand initial) |
| `component:term-tile` | same | R10.2 | Full 4:5 avatar, gradient, date chip, "+N pkt", label, 2-line title, time · place, "W Twoich grupach" |
| `component:event-tile` | same | R10.2 | 4:3 banner + white strip, label in the primary colour |
| `component:group-tile` | same | R10.2 | Scene avatar, "Grupa", organizer, "Najbliżej: …" |
| `component:organization-tile` | same | R10.2 | 42 % cover (or gradient), 60 px logo or initials, "Organizacja", name. The locality and counts lines are dropped: a user-approved deviation (Key Decisions, audit M1). |
| `component:scene-picker-group` | `mockups/picker-sceny-formularz-grupy.html` | R9.2, R9.4 | The first option "Domyślna scena (…)" or "Bez sceny", category headings, 3/5-column tiles, the unpublished current tile in grayscale with its badge |
| `component:scene-picker-term` | `mockups/picker-sceny-formularz-terminu.html` | R9.3 | The three variants of "Jak w grupie (…)", the info "Ten termin ma inną scenę niż grupa." |
| `screen:admin-settings-scenes` | `mockups/admin-ustawienia-domy-lna-scena-i-awatar.html` | R11 | The default-scene select, the 4:5 avatar upload and delete |
| `screen:term-page-no-scene` | `mockups/strona-terminu-bez-sceny-i-ze-scen.html` | R8.3 | Variant A: the organizer-only hint with no stage. Variant B: `SceneView` under "Kto przychodzi" |
| `screen:admin-plugin-scenes-list` | `mockups/admin-plugin-sceny-lista-menu-mobilne.html` | R13.6, R12.6 | The plugin list (categories, thumbnails, Opublikowany/Szkic, Domyślna, ＋ Nowy szablon) and the mobile drawer "Pluginy → 🎭 Sceny" |

## Reusable Components

### Existing Code to Leverage
| What | Where | Used for |
|---|---|---|
| Admin single-row CRUD, `updated_at` compare → 409, Polish `_validate` | `src/backend/app/settings/{service,router,schemas}.py` | R1.9 PUT, R2 |
| Upload → renditions → outbox delete → rollback cleanup | `src/backend/app/events/service.py::set_event_banner` (l.429–490), `app/events/router.py` (l.133–146) | R1.9, R2.4 |
| `images.process_upload`, `MAX_UPLOAD_BYTES` (15 MB), `ObjectStorage.public_url`, `get_storage` | `app/storage/images.py`, `app/storage/service.py` | All uploads and URLs |
| `OBJECTS_DELETE` outbox | `app/storage/outbox_listener.py`, `app/outbox/service.py` | Old files, migration downgrades |
| `mapped_transaction_conflicts`, `BusinessConflictException` | `app/db.py`, `app/core/errors.py` | Locking and 409 |
| `BaseEntity`, `_enum_column` | `app/core/base_model.py`, `app/groups/models.py` | `SceneTemplate` |
| Outbox staging in migrations | `alembic/versions/0069_vinted_categories.py` | 0115 and 0118 downgrades |
| Migration style and round-trip tests | `0114_featured_items.py`, `tests/test_featured_items_migration.py`, `_alembic` in `tests/test_personal_pickup_migration.py` | R6 |
| Boundary allowlists | `tests/test_module_boundaries.py` (`_SETTINGS_IMPORTERS`, `_POINTS_IMPORTERS`) | `_SCENES_IMPORTERS` |
| Search union, LATERAL builders | `app/search/application/search.py` (`_row`, branches, `_meeting_results`), `search/infrastructure/*_acl.py` | R4.3 |
| Radio tiles, roving focus | `features/editor/LayoutTab.tsx`, `components/shared/rovingIndex.ts` | ScenePicker |
| Navigation guard and dialog | `useNavigationGuard` imported from the `routing/navigation` facade (defined in `routing/navigationGuard.ts`; usage as in `features/editor/AppearanceEditor.tsx`), `features/editor/UnsavedChangesDialog.tsx` | PluginPageRoute |
| Kebab-name icon lookup | `components/shared/Icons.tsx::resolveIcon` | The plugin's `icon: "drama"` with no code change |
| Service-level Polish `ValueError` validation | `app/settings/service.py::_validate`, `app/core/errors.py` `value_error_handler` | R1.6, R2.3 |
| Family slot markers | `features/terms/components/visualization/{FamilySlot,GhostSeat,OrganizerAvatar}.tsx`, `ExchangeLegend` | SceneView |
| Plugin structure, `domain.ts` wrappers, `menu.main` manifest | `plugins/events/`, `plugins/warehouse/manifest.json` | `plugins/scenes` |
| Message routing, upload rules | `plugins/host/PluginMessageHandler.ts`, `PluginHost.tsx` | R12 |
| `PluginMenuItems` | `components/layout/Sidebar.tsx` (l.44–64) | MobileDrawer |
| Query hooks pattern | `hooks/useAppSettings.ts`, `api/settings.ts`, `api/queryClient.ts` | `useSceneTemplates`, `useMeetingAvatar` |
| Polish dates | `utils/dayjs.ts` | Tile date chips |
| Exact-key-set and budget tests | `test_search_api.py` (`META_KEYS`, ≤ 7), `test_organizer_page_queries.py`, `test_app_settings_api.py`, `test_event_banners.py` (FakeStorage) | New and updated tests |

### New Components Required
| New | Why existing code can't be reused |
|---|---|
| `app/scenes` BC + `scene_templates` | No entity holds a reusable layout. `plugin_objects` is rejected because its EDIT-only matrix rows would let any logged-in user edit, and JSONB without validation is not enough when the app renders it. |
| `sceneLayout.ts` | No geometry code exists. The hard-coded `layoutPositions.ts` is being deleted. |
| `SceneView`, `SceneAvatar`, `ScenePicker` | They replace three hard-coded layouts and the select. No 4:5 image-with-fallback component exists, and `SafeImage` rejects what the fallback chain needs. |
| Four search tiles | Today's search rows are list rows. The names `TermCard` and `EventCard` are taken. |
| `plugins/scenes` + `useSceneAutosave` + drag | There is no pointer-drag or autosave-queue code anywhere in the repo. |
| `nginx.Dockerfile` | Today nginx is a stock image that serves no static files. |
| Settings upload routes | `app_settings` holds only an integer today. |

## Technical Approach
- **Data flow.**
  - The admin plugin calls `pluginFetch`/`uploadImage` through the host handler (rule-checked) to `/api/admin/scene-templates*`, which writes `scene_templates` and the storage files.
  - The organizer forms read `/api/public/scene-templates` and send `scene_template_id` in the existing PATCH and POST bodies.
  - The reads resolve through `effective_template_id` inside the existing statements or one constant batched lookup, and embed `SceneResponse` or `SceneAvatarResponse`.
  - The frontend renders `SceneView` or `SceneAvatar`. The system avatar comes from `useMeetingAvatar`.
- **Statements.**
  - Group and term responses: +1 constant (single or list).
  - Public view: ≤ +2 constant.
  - Search and the organization page: +0.
  - Every one is proven with `count_queries`.
- **Locking.**
  - Settings PUT: settings `FOR UPDATE` → (after the `updated_at` compare) template `FOR SHARE`.
  - Template PUT: settings `FOR SHARE` → template `FOR NO KEY UPDATE`.
  - Group and term writes: their row → template `FOR SHARE`.
  - Uploads and the avatar DELETE: image processing and storage PUTs first, without a lock; then only the owner row (template `FOR NO KEY UPDATE`, settings `FOR UPDATE`) for the key swap.
  - Every write runs inside `mapped_transaction_conflicts` (40P01/40001 → 409).
- **"Plugin off" is safe.** Display and picking live in the app, so disabling the plugin removes only the editor.
- **Deploy order** is in the R14.5 runbook. The web image and the nginx image ship with the backend.

## Implementation Guidance

### Testing Approach
- 2–8 focused tests per implementation step group. Test verification runs only the new and updated tests, not the entire suite. Take a fresh baseline first (mypy, ruff, eslint, typecheck, Vitest and pytest failures): earlier figures disagree (mypy 19 here vs 15 in memory on 2026-11-26), so neither is authoritative.
- **Backend, new tests** (`test_<op>_<scenario>_<expected>` naming):
  - `tests/test_scene_layout.py`: `total` 0/1/100/101, `rest` bounds, seat-length mismatch, coordinates out of range, `seat_size` range, rounding, fit range (each a `ValueError` with its Polish message).
  - `tests/test_scene_templates_api.py`:
    - create a draft (201, admin shape);
    - list order by the category ordinal (not alphabetical), with `is_default`, as a bare array;
    - an invalid layout answers 400 whose top-level `message` is the Polish text;
    - 404;
    - PUT returns a new `updated_at`;
    - a stale PUT is 409;
    - unpublishing the default is 409;
    - a non-admin gets 403;
    - the public list holds only published templates plus `default_template_id`.
  - `tests/test_scene_template_uploads.py` (FakeStorage):
    - a background upload puts 2 renditions, stages an outbox delete of the old ones, and returns the admin shape with a new `updated_at` and `background_fit: null`;
    - an uploaded avatar wins over the background;
    - DELETE avatar falls back to the background with its fit;
    - storage off → 409;
    - an oversize upload → 400.
  - `tests/test_group_scenes.py`:
    - PATCH with a published template, an unpublished one that is not current (400), and the current unpublished one re-saved;
    - `null` clears;
    - a non-organizer gets 403;
    - the resolved scene falls back to the default;
    - exact `GroupResponse` keys.
  - `tests/test_term_scenes.py`:
    - create without the field → NULL, inheriting the group's scene;
    - an override, and an unpublished override → 400;
    - `null` inherits;
    - a group change reaches inheriting terms only;
    - a non-organizer gets 403;
    - the public term carries `scene` + `scene_template_id`;
    - `viewer_party_id`;
    - the `count_queries` of `/api/groups/{id}/terms` does not depend on N.
  - `tests/test_search_scenes.py`:
    - term avatar for an override, a group scene, the default and none;
    - group avatar;
    - event banner APPROVED only;
    - organization logo and cover;
    - parity with the `TermResponse` scene;
    - ≤ 7 statements.
  - `tests/test_scene_migrations.py`:
    - downgrade to 0114, then upgrade head;
    - `layout_mode` comes back as CIRCLE;
    - the outbox is staged on the 0115 and 0118 downgrades;
    - head is restored in `finally`.
- **Backend, updated tests:**
  - `test_app_settings_api.py`: the default must be published (400 with a top-level Polish `message`), a stale `updated_at` with a since-unpublished template is 409 (compare first), `null` clears, meeting avatar upload and delete return `AppSettingsResponse` with a new `updated_at`, the public read, a non-admin gets 403.
  - `test_authorization_matrix.py`: rows 83 and 84, and the length.
  - `test_module_boundaries.py`: `_SCENES_IMPORTERS`, the scenes allowed packages, the settings allowed packages including `infrastructure/`.
  - No slugs-test change (no new reserved slug; `tests/test_organizations.py:118-131` stays as it is).
  - `tests/test_group_layout_mode.py` is deleted.
  - Every file listed in `codebase-analysis.md` § Test Coverage that uses `layout_mode`, exact key sets, direct `Group(...)` or raw `INSERT INTO groups`.
  - `test_organizer_page_queries.py` budgets stay the same.
- **Frontend (Vitest):**
  - **New:**
    - `sceneLayout.test.ts` (`seatFamilies` priority, n ≤ S and n > S, `setTotal` up and down, `setRest`, `addSlot`, `overlaps`, `imageBox`, `seatCountLabel` for 1, 2, 5, 12, 22 and 25);
    - `SceneView.test.tsx` (ghost seats, "+N" and `onShowAll`, neutral background, organizer role, 4:5, viewer first);
    - `SceneAvatar.test.tsx` (avatar, system avatar, brand initial, centred cover before `onLoad`);
    - `ScenePicker.test.tsx` (group: first option label with and without a default, selecting writes the id, arrows; term: "Jak w grupie" first and checked for null, back to null, the info line, the unpublished current tile);
    - `searchTiles.test.tsx` (the four tiles, fallbacks, one link each, the sr-only line);
    - the organizer hint in `TermVisualization`;
    - `MobileDrawer` plugin items.
  - **Updated:**
    - `test/plugins.test.tsx` (scene upload rules accept and reject, `saveState` toggles the guard in `PluginPageRoute` including a document leave with `pathname: null`, `PluginFrame` base-path URL);
    - `plugin-sdk.test.ts` (`saveState`);
    - `SettingsPage.test.tsx` (an avatar upload keeps the unsaved draft; the PUT body has no `meeting_avatar` and carries the latest `updated_at`);
    - the `termViewState` `it.each` table (`viewerPartyId`, incl. `null`) and `termViewModel.test.ts` (`buildVisualizationFamilies(group, viewerPartyId)` flags only the viewer's own sign-up);
    - `SearchView.test.tsx`;
    - `GroupVisualization.test.tsx`;
    - `themeDefects` and `themeTokenUsage` file lists;
    - `AppPage.test.tsx`, `GroupFormDescription`, the term-form tests;
    - the fixtures in `codebase-analysis.md`.

    Fixtures stay fully typed.
- **Plugin (Vitest, `plugins/scenes`):**
  - `SceneEditor.test.tsx`:
    - the fields and slider 2 stay in sync;
    - Delete removes the selected seat, but not the last one (one seat left: Delete does nothing, the slider stops at one seat);
    - the arrows move;
    - the organizer and the rest point cannot be deleted;
    - undo;
    - the avatar section (default from the background, upload, "Użyj tła sceny").
  - `useSceneAutosave.test.ts` (mocked `hostApp.fetch`):
    - one save per drag;
    - debounce;
    - latest wins;
    - "Ponów";
    - 409 → "Odśwież";
    - `saveState` sent on every status change.

### Standards Compliance
- **`backend/models.md`:**
  - `BaseEntity`, string-backed enums, plain FK id columns, no `relationship()` in groups;
  - cross-context access only through `infrastructure/<other>_acl.py`, and the ACLs never import their own schemas;
  - batched `IN` lookups.
- **`backend/migrations.md`:**
  - schema revisions split, nullable columns separate from the new table;
  - named `pk_`/`fk_` constraints;
  - `lock_timeout`;
  - reverse-order downgrades;
  - outbox staging before deleting storage-backed rows;
  - a round-trip test per revision;
  - the runbook in `architecture.md`.
- **`backend/security.md`:** matrix rows in first-match order, `require_any("ADMIN")`, PUBLIC reads under `/api/public/`.
- **`backend/queries.md`:**
  - no N+1;
  - LEFT JOINs in the existing statements;
  - `count_queries` proofs.
- **`global/error-handling.md`:** typed 409s, Polish 400s as service-level `ValueError`s (top-level `message`), `mapped_transaction_conflicts`.
- **`global/minimal-implementation.md`:**
  - no seed;
  - no `key`;
  - no `scenes` reserved slug, no `PublicCircleResponse.scene`, no `load_scenes_by_ids`, no icon-map entry;
  - no usage counts;
  - no group-picker preview;
  - no Python duplicate of the resolution rule.
- **`frontend/components.md`:**
  - feature code in `features/scenes`, `features/search`;
  - the routing facade only;
  - server-safe rendering (no browser globals during render in `SceneView` or `SceneAvatar`).
- **`frontend/accessibility.md`:**
  - radiogroup with roving focus;
  - focusable, labelled handles;
  - `aria-live` status and summary;
  - one link per tile, with an sr-only date;
  - contrast ≥ 4.5:1 on the gradient;
  - the guard dialog.
- **`frontend/data-fetching.md`:** hooks in `src/hooks/` over `src/api/`, awaited invalidation, the documented `staleTime` exception.
- **`frontend/css.md`, `responsive.md`:** Tailwind tokens, mobile-first grid.
- **`testing/*.md`:** pytest against real PostgreSQL; Vitest with explicit imports, typed fixtures, `renderWithRoute`.

## Out of Scope
- Phase 2:
  - organizer customisation (`scene.editor` extension point, `custom_layout`);
  - own backgrounds with moderation;
  - the AI prompt generator.
- Scenes for events. Their banner, page and form stay as they are; only the search tile changes.
- Per-family seat assignment, manual fill order, animations, a separate mobile layout.
- Starter templates, a seed fixture, static `public/scenes/*.svg`, `background_static`, usage counts, the `key` column.
- A scene picker on group create, an organizer notice about the lost visualization, OG and metadata images.
- Filtering "Sceny" out of the menu for PLUGIN_MANAGEMENT-only users. They see it and get 403 (accepted).
- A DELETE endpoint for templates or for their background.

## Success Criteria
1. **Admin editor.** The admin creates a template in "Sceny" (desktop sidebar and mobile drawer), uploads a background, sets the number of people and the rest, resizes the avatars, drags the organizer, the seats and the rest point, and publishes it. Every change autosaves and survives a reload. Errors show "Ponów"; conflicts show "Odśwież". Leaving during a save or after an error triggers the guard.
2. **Fields and slider.** Slider 2 adds and removes seats without changing `total`. The fields and the slider always agree. The editor works with mouse, touch and keyboard.
3. **Settings.** The admin sets a default scene (published only, 400 otherwise) and uploads or deletes the meeting avatar. Unpublishing the default template returns 409 with the Polish message.
4. **Organizer picks and overrides.** An organizer picks a group scene in the group edit form and overrides it for a single term. "Jak w grupie" goes back to inheriting. A non-organizer gets 403.
5. **Resolution.** The term page, the public view and the search tile all show the same resolved scene (term → group → default). A group change reaches only the inheriting terms.
6. **Seating.** For 0, n ≤ S and n > S families, the seats, ghost seats and "+(n − S)" render correctly. "+N" scrolls to and focuses the attendee list. The viewer's own sign-up (`party_id` = `viewer_party_id`) is always seated, and families with markers come next.
7. **No scene.** With no scene anywhere, the term page has no scene section, and only the organizer sees "Dodaj scenę grupy".
8. **Avatar fallback.** Tiles follow template avatar → background → system avatar → brand initial.
9. **Search grid.** Search shows 4:5 term, event, group and organization tiles in 2 / 3 / 4 columns. The statement budgets hold (≤ 7 per mode, organization page unchanged).
10. **Clean removal.** `layout_mode` is gone from every API and UI. Migrations 0115–0118 round-trip in tests, and the 0117 downgrade restores CIRCLE.
11. **Production.** The custom nginx image serves the plugin at `/plugins/scenes/` with deep links, the SDK is loaded from the same origin, and the runbook covers manifest registration.
12. **Tests and lint.** All new and updated tests pass, and lint and type baselines do not get worse.

## Revision history
**2026-11-30, after the spec audit** (`verification/spec-audit.md`, pass-with-concerns). User decisions from the audit gate are binding.

| Audit ID | Resolution |
|---|---|
| H1 | `plugins/scenes/index.html` references `/assets/plugin-sdk.js` and `/assets/plugin-ui.css` literally; `vite.config.ts` proxies `/assets` to `http://localhost:5173` in dev; no `.env.*` files (R13.2, R13.3, R13.9, R14.3, Key Decisions). |
| M1 | User approved dropping the locality and "N grup · M terminów" lines; recorded as a user-approved deviation (Key Decisions, R10.2, Visual Design). |
| M2 | Validation moved to service-level `ValueError`s (the `app/settings` pattern) so the Polish text is the top-level `message`; schemas check structure only; `category` checked in the service (R1.1, R1.6, R1.7, R2.3, R3.4, R13.5). |
| M3 | `SettingsPage` drops the `key={data.updated_at}` remount; the draft is seeded once and re-seeded only when not dirty; submit uses the latest `updated_at`; new `AppSettingsUpdateRequest` TS type (R11.3, Risks). |
| M4 | Guard predicate handles `next.pathname === null`; `useNavigationGuard` imported from the `routing/navigation` facade (R12.3, Reuse table). |
| M5 + L10 | Status and body stated for every admin route (bare array list, 201 create, 200 `SceneTemplateAdminResponse` with the new `updated_at` from PUT, both upload POSTs and the avatar DELETE) and for the meeting-avatar routes (R1.9, R2.4, R2.5). |
| M6 | `viewerPartyId` added to the term `content` view and its table tests; `buildVisualizationFamilies(group, viewerPartyId)`; `TermVisualization` reads `view.isOrganizer` (R8.3, tests). |
| L1 | `scenes` reserved slug and its collision query dropped (R4.6, runbook, tests). |
| L2 | Deletion list corrected: `GroupDetailsPage` `LAYOUT_LABEL` + "Układ" row, `GroupsView` `LAYOUT_LABEL` + layout-icon link, `LayoutModeIcon`, `api/organizations.ts` → `scene_avatar`, `tests/test_group_layout_mode.py` (R8.4). |
| L3 | `@testing-library/user-event` dropped; `fireEvent`; versions pinned to `src/frontend`'s (R13.1). |
| L4 | Manifest uses `icon: "drama"`; no `resolveIcon` map entry (R12.6, R13.4). |
| L5 | Facade import named in the Reuse table. |
| L6 | Explicit category ordinal (`array_position`/`CASE`) in SQL (R1.5, R1.9, R1.10). |
| L7 | Template PUT and uploads lock `FOR NO KEY UPDATE` (R1.9, Technical Approach). |
| L8 | Settings PUT compares `updated_at` before the published check (R2.3). |
| L9 | `process_upload` and the storage PUTs run before the lock; the lock covers only the key swap (R1.9, R2.4). |
| L11 | `PublicCircleResponse.scene` and `load_scenes_by_ids` dropped (Key Decisions, R1.11, R3.5). |
| L12 | The editor cannot remove the last seat (Delete/Backspace and the slider's lower bound) (R13.7, plugin tests). |
| L13 | Pre-load centred `object-fit: cover`, `imageBox` applied after `onLoad` (R8.1, R8.2). |
| L14 | Full Polish plural rule for `seatCountLabel`, tests for 12, 22 and 25 (R7). |
| L15 | Slugs test named and left unchanged; fresh-baseline note; nginx `Cache-Control: no-cache` for `index.html` (R14.1); "Kto przychodzi" heading with `aria-labelledby` (R8.3). |
| Open question 2 | Confirmed: assigned unpublished templates keep rendering (Key Decisions, R3.4). |
| Open question 3 | Confirmed: viewer first = the viewer's own sign-up only, no family lookup (Key Decisions, R3.5, R7). |
