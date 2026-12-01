# Technical clarifications (Phase 5)

## TL;DR
Unpublishing the default scene is blocked with 409. `app/scenes` is a leaf context reached through the `scenes_acl.py` files. `saveState` is handled by the existing global `PluginProvider` listener. Search keeps one UNION ALL statement and adds a LEFT JOIN on the resolved template id.

## Key Decisions
- **Unpublishing the current default scene template:** blocked with 409 and a Polish message pointing to Settings. Picked by the user.
- **Architecture:** a new leaf bounded context `app/scenes` that imports only `core`/`db`/`storage`/`outbox`. Groups, search and settings reach it only through `infrastructure/scenes_acl.py`, which gets a boundary-test allowlist. Settings stores `default_scene_template_id`. The check that the default scene is published goes through `settings/infrastructure/scenes_acl.py`. The unpublish guard reads settings through `scenes/infrastructure/settings_acl.py`. The spec writer must resolve how the cycle between scenes and settings is avoided, for example by reading the default through a lightweight Core table reference.
- **Plugin `saveState`:** the existing global listener gets an `onSaveState` option on `PluginProvider`, exposed to `PluginPageRoute` through context. Adding a second `usePluginMessageHandler` is forbidden.
- **Search:** keep one UNION ALL statement and add a LEFT JOIN on `COALESCE(term, group, default)`. The default id is a scalar subquery on `app_settings` or a bind parameter after one settings read. The budget stays at ≤ 7 statements.
