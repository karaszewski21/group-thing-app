# Scope clarifications (Phase 2 decision gate)

## TL;DR
No starter templates are seeded, so porting the 17 drawings and 9 layouts from the mockup drops out. The admin builds every scene in the plugin and marks one template as the **default scene**. A group or term without its own scene shows that default. Only when no default is set does the term page show no scene, and the tiles then fall back to the system avatar and then the brand colour. The plugin ships behind a custom nginx image. Search keeps scene-less rows (LEFT JOIN, `scene_avatar: null`). Groups and organizations in search also become 4:5 tiles. Migrations follow the standard and are split.

## Key Decisions
- **C-1 Plugin hosting:** a custom nginx image builds `plugins/scenes` (base `/plugins/scenes/`, deep-link fallback to its `index.html`). The plugin build loads the SDK from the relative `/assets/plugin-sdk.js` on the same domain.
- **C-2 Search without a scene:** LEFT JOIN. The API returns `scene_avatar: null` for a scene-less term or group, and the frontend tile picks the system default avatar or the brand fallback. With the admin default scene (below), the effective template is `COALESCE(term, group, default)`.
- **C-3 System default avatar:** the storage key lives in `app_settings`. Upload and delete go through `/api/admin/settings/meeting-avatar` (POST/DELETE, ADMIN; widen the matrix). Tiles read it once from the cached public `GET /api/public/settings/meeting-avatar` via a hook. Deleting it brings back the brand-colour fallback.
- **I-1 Migrations, split per standard:** 0115 `scene_templates` table, 0116 nullable `groups.scene_template_id` + `terms.scene_template_id` FKs, 0117 drop `groups.layout_mode`, 0118 app-settings columns (meeting avatar key + default scene template id). There is no seed revision.
- **I-2 Clearing a scene:** an organizer can set the group scene back to null. In the picker this option reads as the admin default ("Domyślna scena (…)") when one is set, and "Bez sceny" otherwise. PATCH accepts null.
- **I-3 Organizer hint:** an organizer-only hint on the term page when that term shows no scene, linking to the group edit. The term picker's first option is "Jak w grupie (…)", which names the scene actually inherited (the group's own, the default, or none).
- **I-4 No starter templates (user):** none are seeded, there is no `scene_templates.json` fixture, and no `public/scenes/*.svg` seed art. The admin creates scenes in the plugin editor. `background_static` is no longer needed, unless the analysis keeps it for future use (drop it: minimal implementation).
- **Admin default scene (user):** the admin marks one published template as the default scene for groups and terms without their own. Resolution is term template → group template → admin default → none. With none, the term page has no scene section and tiles use avatar → background → system avatar → brand colour. Storage is `app_settings.default_scene_template_id` (nullable FK, RESTRICT or SET NULL — to settle in the spec). Unpublishing the default template must be blocked or must clear the default — to settle in the spec.
- **I-5 Usage counts:** dropped in phase 1. The admin list shows no "N grup i M terminów", and the editor drops the "Ten szablon ma N grup" notice.
- **I-6 Search grid:** group and organization results also become 4:5 tiles in the same grid. Groups use their scene avatar (group template → default → system → brand). Organizations need their own 4:5 tile design (logo/cover), which needs a design decision in the spec or mockups.
- **I-7 Manifest registration:** a runbook step, `PUT /api/plugins/scenes/manifest` with the environment's absolute URL.
- **I-8 PLUGIN_MANAGEMENT-only users:** they see "Sceny" and get a 403 from the backend. Accepted.
- **I-9 Event search tile:** kept as in the spec (4:3 banner inside a 4:5 tile).
- **I-10 Avatar fallback chain:** template avatar → template background → system default avatar → brand colour.
- **I-11 Unpublished template in the picker:** shown checked and marked unavailable for new picks.
- **I-12 layout_mode downgrade:** reverse mapping. With no seeded keys there is nothing stable to map from, so every group gets `CIRCLE` (the user chose the reverse mapping, which degenerates to all `CIRCLE` because there are no seeded templates).

## Open Questions / Risks
- Organization 4:5 search tile has no design yet (logo, cover or initials). It needs a mockup or a spec decision.
- What happens on unpublishing the default scene: block it with a 409, or clear the default.
- Since the admin default scene covers every scene-less group, the "poorer page" only shows when no default is set. The hint (I-3) shows only in that case.
- Search query budget: the COALESCE with the default scene id adds no statement if the default id is read inline (scalar subquery on `app_settings`) or passed as a bind parameter after one settings read. The ≤7 budget must still hold.

## Q&A (verbatim answers)
- C-1 → "Własny obraz nginx (Rekomendowane)"
- C-2 → "Bez sceny = null, kafel bierze domyślny (Rekomendowane)"
- C-3 → "Osobny publiczny odczyt (Rekomendowane)"
- I-1 → "Rozbij na 0115–0119 (Rekomendowane)", adjusted to 0115–0118 because there is no seed revision
- I-2 → "Tak, opcja „Bez sceny” (Rekomendowane)"
- I-3 → "Tak, tylko organizatorowi (Rekomendowane)"
- I-4 → "nie ma być zadnego startowego szablonu - admin ustawi domyślną scenę -"; follow-up → "Domyślna scena dla grup bez sceny"
- I-5 → "Bez liczników w fazie 1"
- I-6 → "a gdzie jest lista grup/ organizacja?"; after explanation → "Też kafle 4:5"
- I-7 → "Krok w runbooku (Rekomendowane)"
- I-8 → "Akceptuję (Rekomendowane)"
- I-9 → "Tak, jak w specu (Rekomendowane)"
- I-10 → "Awatar → tło → systemowy → kolor marki (Rekomendowane)"
- I-11 → "Zaznaczony, „niedostępny” (Rekomendowane)"
- I-12 → "Mapowanie wstecz (Rekomendowane)"
