# Clarifications (Phase 1)

## TL;DR
User scene images are NOT moderated (same as admin templates: public files, no /admin/photos entry). Deleting an own scene that is in use detaches it (groups/terms fall back) after a confirm with the count. Own-scene images are visible to anyone who can see the group/term (no extra PRIVATE gate). /scenes is a native panel list; the plugin is framed full-page only at /scenes/new and /scenes/<id>.

## Key Decisions
- No moderation for user scene images — user: „Bez moderacji, jak u admina”. Consequence: phase-2 media scene kinds/targets (0120) are removed entirely, not repurposed; images stay as keys on scene_templates like admin templates.
- Delete of an own scene in use = delete and detach — user: „Usuń i odłącz”. Groups/terms using it fall back (term → group scene, group → admin default); confirm shows how many groups/terms are affected. FKs are RESTRICT today → the service detaches (SET NULL) under lock before deleting, or the FK changes; image files go through the outbox.
- No PRIVATE image gate — user: „Każdy, kto widzi grupę lub termin”. Scene is part of the look like an admin template; surfaces already filter PRIVATE groups by visibility.
- /scenes list native in the app (Moje sceny + Systemowe, tiles); plugin framed only for /scenes/new and /scenes/<id> — user (Recommended).

## Open Questions / Risks
- Unmoderated public uploads by any logged-in user (accepted by the owner).
- Detach on delete changes other organizers' groups if a co-organizer's scene is used there (owner deletes their own scene → those groups fall back).

## Owner decisions carried from the request (2026-12-01)
- /scenes: sections „Moje sceny” and „Systemowe”; any logged-in user; own scenes private (others see them only where used).
- /scenes/new creator and /scenes/<id> editing: the scenes plugin editor as a full panel page.
- Group/term picker: Moje sceny + Systemowe; own scene reusable; editing changes every group/term using it.
- Remove all phase-2 per-group/term customization.
