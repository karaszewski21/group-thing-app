# Visual Fidelity Report

## TL;DR
- I compared all 12 mockups with the screens built for them: **9 match (✓), 3 have minor deviations (⚠), 0 have substantive drift (✗)**.
- On every user-facing chat surface the structure, field order, primary actions and Polish copy follow the mockups: thread menu, the five read-only banners, the report sheet, the block confirm, the inbox with the archive, the term page and the attendee list.
- The deviations are cosmetic:
  - the admin queue renders unstyled Chakra tabs and buttons (an older admin-shell styling issue)
  - the /account „Moje …” card has no heading below the new „Wiadomości” section
  - the item owner view keeps its existing labels („Przyjmij”, „Anuluj rezerwację”) instead of the mockup's „Akceptuj” / „Odebrał(a)”

## Open Questions / Risks
- Should the admin pages get proper Chakra button and tab styling? This affects every admin page, including the existing `/admin/user-scenes`.
- Should the /account „Moje …” card get a „MOJE” heading, as in the mockup?

**Mode**: Report-only (does NOT gate completion)
**Comparison**: LLM-judged structural match (not pixel-perfect)
**Source**: analysis/design-context/INDEX.md
**Captured**: verification/screenshots/ (rendered mockups saved as `screenshots/mockup-*.png`)

## Summary
- Total screens compared: 12
- Match (✓): 9
- Minor deviation (⚠): 3
- Substantive drift (✗): 0

## Per-Screen Comparison

### screen:item-owner-chat (⚠ Minor Deviation)
- Mockup: analysis/design-context/mockups/strona-rzeczy-widok-w-a-ciciela-rezerwacja-i-propozycje.html (`screenshots/mockup-strona-rzeczy-widok-w-a-ciciela-rezerwacja-i-propozycje.png`)
- Screenshots: `screenshots/01-owner-item-reserved.png`, `screenshots/05-owner-swap-proposals.png`
- Layout: the reservation card with a primary-looking „💬 Napisz do odbiorcy” above the existing actions ✓. The proposals list „Propozycje zamiany (N)” with one row per proposal ✓.
- Primary actions: „💬 Napisz do odbiorcy” and a per-proposal secondary „💬 Napisz” (after „Przyjmij” / „Odrzuć”) ✓
- Deviation: existing labels differ from the mockup. „Przyjmij” instead of „Akceptuj”; „Anuluj rezerwację” and no „Odebrał(a)” (the receiver confirms the handover in this app). The proposal row shows the offered item's link and the proposer's name, not „{name} proponuje: „…””.
- Impact: none. Only the new buttons are part of this feature.
- Recommendation: align the mockup with the existing labels.

### screen:term-ask-organizer (✓ Match)
- Mockup: analysis/design-context/mockups/strona-terminu-pytanie-do-organizatora-przed-zapisem.html
- Screenshots: `screenshots/09-term-ask-organizer-pre-rsvp.png` (not signed up), `screenshots/35-term-signed-up-ask-organizer.png` (signed up)
- Layout: „Organizator: {name}” card under the signup action, with the hint „Masz pytanie przed zapisem? Napisz prywatnie do organizatora.” and a secondary „❓ Zapytaj organizatora” ✓
- Signed-up state: „✓ Jesteś zapisany(-a)”, „💬 Czat terminu”, then „❓ Zapytaj organizatora” ✓
- Copy: verbatim ✓

### screen:term-attendees-chat (✓ Match)
- Mockup: analysis/design-context/mockups/lista-zapisanych-organizator-pisze-prywatnie.html
- Screenshot: `screenshots/12-attendees-napisz.png`
- Layout: attendee rows with a small secondary „Napisz” at the end of the row; „💬 Napisz do uczestników” at the top ✓
- States covered: active attendee with an account; inline error on refusal (`screenshots/13-attendees-napisz-blocked-error.png`)

### screen:thread-menu (✓ Match)
- Mockup: analysis/design-context/mockups/rozmowa-1-1-nag-wek-i-menu.html
- Screenshots: `screenshots/02-thread-menu.png`, `screenshots/10-term-org-thread-asker.png`
- Layout: header with avatar, title, „Rozmowa z: {name} · zobacz rzecz”, and „⋯” at the right ✓
- Menu: „🚫 Zablokuj {name}” then „⚑ Zgłoś do administratora” ✓
- TERM_ORG header: „{group} · pytanie o termin” / „Rozmowa z: {name} (organizator)” ✓

### screen:thread-read-only (✓ Match)
- Mockup: analysis/design-context/mockups/rozmowa-stany-tylko-do-odczytu.html
- Screenshots:
  - blocker: `screenshots/04-after-report-blocked-by-me.png`
  - blocked: `screenshots/08-reserver-blocked-banner.png`
  - archived: `screenshots/31-archived-thread.png`
  - organizer changed: `screenshots/33-organizer-changed.png`
  - ban: `screenshots/25-banned-user-thread.png`
- All five banners match: text and action buttons („Odblokuj”, „Wznów rozmowę”, „Zapytaj nowego organizatora”), no „⋯” for the blocked person and for the ban, danger tone for the ban ✓

### screen:report-sheet (✓ Match)
- Mockup: analysis/design-context/mockups/zg-o-do-administratora-arkusz.html
- Screenshot: `screenshots/03-report-sheet.png`
- Field order: the title „Zgłoś {name}” → the explanation → 3 radio cards → the textarea (placeholder „Opisz krótko, co się dzieje (opcjonalnie)”) → the checkbox „Zablokuj też tę osobę” (checked) → „Wyślij zgłoszenie” / „Anuluj” ✓

### component:block-confirm (✓ Match)
- Mockup: analysis/design-context/mockups/zablokuj-potwierdzenie.html
- Screenshot: `screenshots/19-block-confirm.png`
- Title „Zablokować {name}?”, the verbatim body, „Anuluj” / „Zablokuj” (danger) ✓

### screen:inbox-archive (✓ Match)
- Mockup: analysis/design-context/mockups/wiadomo-ci-lista-ze-stronicowaniem-i-archiwum.html
- Screenshots: `screenshots/29-inbox-active-page1.png`, `screenshots/30-inbox-archive.png`, `screenshots/18-inbox-organizer.png`
- Pill tabs „Aktywne” / „Archiwum”, the „PYTANIE” chip, „Pokaż więcej” at the end, the archive intro line ✓

### screen:account-messages (⚠ Minor Deviation)
- Mockup: analysis/design-context/mockups/konto-nowa-sekcja-wiadomo-ci-i-zablokowane-osoby.html
- Screenshots: `screenshots/14-account-messages-section.png`, `screenshots/15-blocked-people.png`
- „WIADOMOŚCI” card with three rows and a block count ✓. The blocked list (initials avatar, name, „od {d MMMM}”, „Odblokuj”) ✓.
- Deviation: the mockup has a „MOJE” section heading after „Wiadomości”. In the implementation the next card („Mój plan … Moje sceny”) has no heading, so it reads as part of „WIADOMOŚCI”.
- Impact: slightly confusing grouping.
- Recommendation: add a „MOJE” title to that card.

### screen:admin-reports (⚠ Minor Deviation)
- Mockup: analysis/design-context/mockups/admin-kolejka-zg-osze.html
- Screenshots: `screenshots/21-admin-chat-reports.png`, `screenshots/23-admin-reports-resolved.png`
- Layout: columns Zgłoszony / Powód / Zgłaszający / komentarz / Ostatnie wiadomości (kopia) / actions, with a snapshot box ✓. Nav „Zgłoszenia” with a red counter, then „Zablokowane konta” ✓.
- Deviation: the tabs „Nowe (N)” / „Rozpatrzone” and the „Zablokuj na czacie” / „Odrzuć” actions render as unstyled text, not as pills and a red button. The ban confirm has „Cancel” in English.
- Impact: lower visual affordance. The existing `/admin/user-scenes` has the same unstyled buttons, so this is older admin-shell styling.
- Recommendation: fix Chakra button and tab styling across the admin shell.

### screen:admin-banned (✓ Match)
- Mockup: analysis/design-context/mockups/admin-zablokowane-konta.html
- Screenshot: `screenshots/24-admin-chat-bans.png`
- Title „Zablokowane konta (czat)”, columns Konto / Od / Powód / zgłoszenie, „Odblokuj”, the footer note ✓. The same unstyled-button note as admin-reports applies, but the structure matches.

### screen:admin-settings-archive (✓ Match)
- Mockup: analysis/design-context/mockups/admin-ustawienia-archiwizacja-rozm-w.html
- Screenshots: `screenshots/27-admin-settings-archive-invalid.png`, `screenshots/28-admin-settings-archive-saved.png`
- „Wiadomości” fieldset, the label, the hint, the inline error „Podaj liczbę od 7 do 365.” and the existing „Zapisz” ✓
