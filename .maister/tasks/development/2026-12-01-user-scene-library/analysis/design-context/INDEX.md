# Design context index

## TL;DR
Five phase-3 screens: the /scenes library (Moje sceny + Systemowe, empty/limit/blocked states), the plugin editor page at /scenes/new and /scenes/<id> (desktop + phone, delete-with-detach confirm), the group/term picker with Moje + Systemowe and „Utwórz własną scenę”, the admin user-scenes list with blocking, and the admin settings limit field.

| ID | Type | Source | Description |
|----|------|--------|-------------|
| screen:scenes-library | screen | analysis/design-context/mockups/moje-sceny-lista-scenes.html | /scenes: Moje sceny tiles (usage tag, blocked state, „＋ Nowa scena”, counter „3 z 20”, empty and limit-reached states) and Systemowe by category |
| screen:scene-editor-page | screen | analysis/design-context/mockups/kreator-sceny-scenes-new-i-scenes-id.html | Full panel page hosting the plugin editor: top bar (back, name, save status, „Usuń scenę”), Dane sceny/Układ/Tło/Awatar sceny, delete confirm with usage counts, phone tabs |
| screen:scene-picker-sections | screen | analysis/design-context/mockups/wyb-r-sceny-w-grupie-i-terminie-moje-systemowe.html | Group and term picker with Moje sceny + Systemowe, „＋ Utwórz własną scenę”, co-organizer's foreign scene badge, unsaved-changes dialog |
| screen:admin-user-scenes | screen | analysis/design-context/mockups/admin-sceny-u-ytkownik-w-z-blokowaniem.html | Admin list of user scenes (thumbnail, owner, usage, date, status, Block/Unblock, filters) and block confirm |
| screen:admin-settings-scene-limit | screen | analysis/design-context/mockups/admin-ustawienie-limitu-scen.html | /admin/settings with the new „Limit scen na użytkownika” field |
| component:scene-usage-tag | component | analysis/design-context/mockups/moje-sceny-lista-scenes.html | „Używana: N grup, M termin” / „Nieużywana” tag |
| component:scene-blocked-tag | component | analysis/design-context/mockups/moje-sceny-lista-scenes.html | „Zablokowana przez administratora” tag + greyed tile |
