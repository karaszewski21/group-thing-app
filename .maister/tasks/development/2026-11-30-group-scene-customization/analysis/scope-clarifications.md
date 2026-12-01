# Scope Clarifications (Phase 2)

## TL;DR
All six gap-analysis decisions taken with the recommended option: term copy-on-write copies the group's custom images; "Jak w grupie" fully resets a term; no AI scan for scene media; scene images in the `media` table with target columns; plugin listener inside the editor modal; separate `/customize` plugin page. Scope not expanded.

## Key Decisions
- Term copy-on-write from a customized group copies the group's fit/dim and its APPROVED scene background/avatar as fresh files onto the term — the term looks exactly like before the first edit, then evolves independently.
- "Jak w grupie" on a customized term = full reset (layout, fit/dim, own media deleted via outbox), with a confirm that names the images; picking another named template still clears only the layout (user decision 3) — keeps phase-1 AC 13.
- Scene media are never AI-scanned (cron claims PENDING only); admins review them in /admin/photos with a "Scena" label and can take them down — accepted risk, no change in ../group-thing-ai.
- Scene images stored in `media`: kinds SCENE_BACKGROUND/SCENE_AVATAR, `kind` widened (String(20)), nullable `scene_group_id`/`scene_term_id` FKs ON DELETE RESTRICT with a CHECK, unique/slot keys including the target, `owner_party_id` = group party.
- Panel plugin message listener lives inside the `scene.editor` modal (usePluginMessageHandler extended with onSaveState/onDone) — one listener per page by construction.
- Plugin organizer mode = separate `/customize` page composed from SceneEditor/Stage/AvatarSection + new "Tło" section; useSceneAutosave gets an injected adapter; admin page unchanged.

## Settled by the gap analysis without asking (firm recommendations)
- Editor token: dedicated `scene_updated_at` column, scene writes via Core update() (no version_id_col bump).
- Template change clears `custom_layout` server-side inside PATCH group/term.
- Matrix: only PUT/DELETE `/api/(groups|terms)/{id}/scene...` need new rows, `("EDIT","mcp:edit")`; row-84 order test untouched.
- Search needs no personalisation: PRIVATE rows reach only members via groups_visible_to/terms_visible_to.
- GET group / group terms / term / public_view gate custom images per viewer for PRIVATE groups.
- Scene kinds kept out of `_SLOT_KINDS`, `load_owner_media`, `copy_media`; own target-partitioned sweep.
- Moderation list: outer join to the group name + frontend labels.
- Migration downgrade unguarded and lossy, staging outbox file deletes.
- ModalSheet gets a `size` variant; close goes through the saveState guard.

## Open Questions / Risks
- Organizer is not notified of an admin takedown (sees "Odrzucone" only in the editor).
- Spec text (§10.2/§10.3 PENDING, AC 17) must be rewritten in the phase-2 spec to match post-moderation.
