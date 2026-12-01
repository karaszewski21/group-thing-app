# Clarifications (Phase 1)

## TL;DR
The scene editor plugin ships to production behind nginx on the same domain. Groups no longer need a scene: `groups.scene_template_id` stays nullable, there is no "ring" default, and existing groups are NOT mapped to scenes, so they all start without one. A group or term without a scene shows a system avatar on tiles, which the admin uploads in /admin/settings, and the term page shows no scene. The coordinate space is 160 × 200. The plugin menu is added to the mobile admin drawer.

## Key Decisions
- Plugin hosting: build `plugins/scenes` and serve it through nginx under `/plugins/scenes/` on the same domain, with the SDK loaded from the same origin. The weaker sandbox isolation (`allow-same-origin` on the same origin) is an accepted risk for a first-party plugin — user choice.
- Group create: the organizer does not have to pick a scene, and there is no picker in group creation. A group without a scene shows the system default avatar on tiles and no scene on the term page ("the poorer version of the page") — user answer.
- `groups.scene_template_id` stays NULLABLE permanently. There is no code default `ring` and no NOT NULL step. This replaces spec §7.1 0117 "NOT NULL + default ring".
- Existing groups: all start WITHOUT a scene. Migration 0116 does NOT map CIRCLE/PITCH/TABLE to templates, so today's visualizations disappear until organizers pick a scene. This replaces spec §7.1 0116 mapping and acceptance criterion 8 — user choice.
- Scene resolution for a term: term template → group template → none. With none, the term page has no scene section, and tiles (search term tile, group card) use the system default avatar.
- System default avatar: the admin uploads it in /admin/settings as one field, "Domyślny awatar spotkania" (4:5 upload). Until one is uploaded, tiles show the brand-colour fallback — user choice.
- viewBox / coordinate space 160 × 200 everywhere. The spec §6.3 "160 176" was a typo.
- Plugin `menu.main` items are added to `MobileDrawer.tsx` as well as `Sidebar.tsx`.

## Open Questions / Risks
- Removing `layout_mode` without mapping is a visible regression for existing groups until organizers choose a scene. It belongs in CHANGELOG.md, and possibly needs an organizer notice (not requested).
- The 0117 downgrade has to recreate `layout_mode`. It can map templates back (football → PITCH, round_table → TABLE, others/none → CIRCLE).
- The default-avatar setting adds an upload to `app/settings`, which today has only `max_featured_items`. It needs storage, renditions and outbox delete, and a matrix and route change under `/api/admin/settings`.

## Q&A
1. Where does the scene editor plugin run after deployment? → nginx, same domain (recommended).
2. Must the organizer pick a scene when creating a group? → "nie musi - ale wtedy dostanie domyślny avatar na kaflach (jakiś systemowy wgramy), a na stronie terminu nie sceny - taka biedna wersja strony".
3. viewBox 160 × 200 instead of 176? → Yes, 160 × 200.
4. Add plugin menu to the mobile admin drawer? → Yes.
5. Existing groups (CIRCLE/PITCH/TABLE)? → All without a scene.
6. Source of the system default avatar? → Admin uploads it in settings (recommended).
