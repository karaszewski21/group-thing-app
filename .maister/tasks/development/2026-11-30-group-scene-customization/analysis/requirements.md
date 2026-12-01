# Requirements: group scenes phase 2 (organizer scene customization)

## TL;DR
Active group organizers customize the scene of a group or of a single term (seat layout, own background with crop and dim, own scene avatar) in a `scene.editor` modal hosting the scenes plugin's `/customize` page. Edits autosave. Scene images are post-moderated (APPROVED at upload, admin takedown in /admin/photos). Own images of PRIVATE groups are member-only everywhere. The phase-4 mockups are the binding visual source.

## Key Decisions
- Access: only the active group organizer sees „Dostosuj”, only in group edit and term edit (never in term create); everyone else gets 403 from the scene endpoints — user confirmed.
- Editor changes and „Przywróć szablon” save immediately, independent of the form's „Zapisz” — user confirmed.
- Build from existing parts: plugin `/customize` from SceneEditor/Stage/AvatarSection + new „Tło” section; SceneView gains dim + seat pads; shared ModalSheet with a size variant; images through `app/media` — user confirmed.
- Admin takedown of a scene image: no bell notification; the organizer sees „Odrzucone” in the editor and the scene falls back to the template image — user chose the smaller scope.
- Phase-4 mockups (`analysis/design-context/`) are the only binding visual source; `docs/mockups/sceny-grupy.html` is background only — user confirmed.

## Initial description
docs/feature-sceny-grupy.md section 10 (phase 2): organizer customizes group/term scene layout, own background (crop, dim) and own scene avatar via the scenes plugin in a scene.editor modal; moderated media; organizer scene API; resolution rules incl. PRIVATE visibility and search. Acceptance criteria 16–20 in section 11, rewritten for post-moderation (see below).

## Decisions carried from phases 1–2 (binding)
- Scene media post-moderated: inserted APPROVED with public files regardless of `moderation_image_enabled`; admin may reject later in /admin/photos (takedown hides the image; the template image shows again). Overrides doc §10.2/§10.3 PENDING behaviour and AC 17. Status wording „W weryfikacji” (PENDING, practically unused) / „Odrzucone”.
- No AI scan of scene media (VPS B cron claims PENDING only); no change in ../group-thing-ai.
- Template change on a customized owner clears only `custom_layout` (server-side inside PATCH group/term, confirm in UI); own background/avatar and fit/dim stay. Only „Przywróć szablon” removes them (files via outbox).
- Term copy-on-write from a customized group copies the effective template id, the resolved layout, the group's fit/dim and its APPROVED scene background/avatar as fresh files.
- „Jak w grupie” on a customized term = full reset (layout, fit/dim, own media via outbox) behind a confirm naming the images; choosing another named template clears only the layout.
- PRIVATE groups: own images visible only to members and organizers in every response (GET group, group terms, term, public views); search needs no personalisation (PRIVATE rows reach members only); organization page lists PUBLIC groups only.
- Data: `custom_layout` JSONB, `custom_background_fit` JSONB, `custom_background_dim` SmallInteger 0–60 (default 30) on groups and terms; dedicated `scene_updated_at` editor token written via Core update() (no version_id_col bump); media kinds SCENE_BACKGROUND/SCENE_AVATAR, `kind` String(20), nullable `scene_group_id`/`scene_term_id` FKs ON DELETE RESTRICT with a CHECK, unique/slot keys including the target, `owner_party_id` = group party; scene kinds kept out of `_SLOT_KINDS`, `load_owner_media`, `copy_media`.
- Migrations start at 0119 (columns) and 0120 (media target), downgrade unguarded and lossy, staging outbox file deletes.
- Plugin message listener for the panel lives inside the scene.editor modal (one listener per page); `/customize` is a separate plugin page with an injected autosave adapter; admin plugin page unchanged.
- Matrix: new rows only for PUT/DELETE `/api/(groups|terms)/{id}/scene...` with ("EDIT","mcp:edit"); GET/POST fall under existing rows.
- Moderation list labels scene media („Scena: <group name>”), frontend MEDIA_KIND_LABELS extended.
- Plugin route sync: `thisPlugin.routeChange` exists now (M1 fix); `/customize` runs in a modal, so the host ignores route changes there.

## Q&A (phase 5)
1. Access and save model → confirmed (organizer only, edit screens only, autosave, restore immediate).
2. Reuse → confirmed (SceneEditor/Stage/AvatarSection + „Tło”; SceneView dim/pads; ModalSheet size; app/media).
3. Takedown notification → none; status in the editor only.
4. Visual assets → phase-4 mockups only.

## Visual assets
`analysis/design-context/INDEX.md` — screens `screen:group-edit-scene`, `screen:scene-editor-desktop`, `screen:scene-editor-mobile`, `screen:term-edit-scene`, `screen:term-page-tiles-private`; components `component:custom-scene-summary`, `component:moderation-status-tag`. Layout, copy, field order and states in them are binding.

## Functional requirements summary
- Organizer scene API for groups and terms: GET/PUT scene state (layout, fit, dim, media statuses, `scene_updated_at`), POST/DELETE background and avatar (≤15 MB JPEG/PNG/WebP, renditions), DELETE custom (restore); 404 before 403; 409 on stale token; Polish 400s.
- Resolution: scene owner (term if it has anything own, else group); layout, background, fit/dim, avatar chain (own avatar → own background → phase-1 chain); scene without template allowed with a custom layout; PRIVATE gating per viewer.
- Rendering: SceneView dim overlay `rgba(10,20,15,dim/100)` and seat pads (`seat_size × 1.32`, white 32%) in app and plugin Stage; search/org page/tiles use the owner's images with ≤7 statements per search mode and unchanged layout budgets.
- UI: „Dostosuj scenę” + customized summary + „Przywróć szablon” in group edit; term edit equivalents with copy-on-write note and full-reset confirm; confirm on template change of a customized owner; scene.editor modal (wide/full-height), close guarded by saveState, „Gotowe” = done → close + invalidate group/term queries.

## Scope boundaries
- Out: AI prompt generator, editor for regular users, event scenes, takedown notifications, AI scanning of scene media.

## Technical considerations
- Statement budgets (search ≤7, LAYOUT_BUDGETS, term count_queries) — custom keys as correlated scalar subqueries in existing SELECTs.
- Lock order: `_lock_owner` (Party FOR NO KEY UPDATE / existing) serializes a group and its terms.
- External repo checks (`test_cronColumns_matchProductPhotos`, `REQUIRED_PRIVILEGES`) after widening `kind`.
