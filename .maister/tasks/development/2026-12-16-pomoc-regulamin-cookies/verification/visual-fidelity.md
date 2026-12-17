# Visual Fidelity Report

**Mode**: Report-only (does NOT gate completion)
**Comparison**: LLM-judged structural match (not pixel-perfect)
**Source**: analysis/design-context/INDEX.md
**Captured**: verification/screenshots/

## TL;DR
The implementation matches the mockups closely. Of 9 screens/components, 8 match and 1 has a minor deviation. None has substantive drift.
Every difference listed in the spec as deliberate is present as described: the third "Funkcjonalne" row, the amended box text, the 9-section `/cookies` with two status lines, the consent-summary meta and the real `/login?mode=register` link.
The one deviation: the guest Konto `h1` uses the app's smaller page-title style, not the mockup's large serif title.

## Open Questions / Risks
_None._ No substantive drift needs a decision.

## Summary
- Total screens compared: 9
- Match (✓): 8
- Minor deviation (⚠): 1
- Substantive drift (✗): 0

## Per-Screen Comparison

### screen:consent-box (✓ Match)
- Mockup: analysis/design-context/mockups/okno-zgody-na-cookies-pierwsza-wizyta.html (render: verification/screenshots/mockup-okno-zgody-na-cookies-pierwsza-wizyta.png)
- Screenshot: verification/screenshots/01-consent-box-first-visit.png, verification/screenshots/03-consent-box-desktop.png
- Layout: rounded card with a border and shadow, floating above BottomNav; h2 with 🍪; text; Akceptuję (primary) and Odrzuć (outline) side by side, the same size; full-width soft Ustawienia below. Matches.
- Copy: the amended text naming "mapy Google" and "ostatnio oglądane rzeczy" (deliberate deviation, R9); link "Polityce cookies".
- Note: on a phone the box sits about 25px above the bar (mockup about 10px), likely to clear the raised "+". On the desktop it is exactly 10px. Treated as within structural match (see e2e report 5.4).

### screen:consent-settings (✓ Match)
- Mockup: analysis/design-context/mockups/ustawienia-plik-w-cookie-modalsheet.html (render: verification/screenshots/mockup-ustawienia-plik-w-cookie-modalsheet.png)
- Screenshot: verification/screenshots/02-settings-sheet-from-box.png, verification/screenshots/07-settings-sheet-from-konto.png
- Layout: bottom ModalSheet, title + ✕, wrapped intro sentence, category rows (name, description, switch) with dividers, Zapisz wybór (outline) + Akceptuj wszystkie (primary), "Polityka cookies" link at the bottom. Matches.
- Locked Niezbędne switch shown on, at reduced opacity. Matches.
- Deliberate deviation: the third "Funkcjonalne" row (spec H1), and the intro as the first body paragraph, not the subtitle (audit M1). Both present.

### component:map-placeholder (✓ Match)
- Mockup: analysis/design-context/mockups/zast-pcze-pole-mapy-brak-zgody.html (render: verification/screenshots/mockup-zast-pcze-pole-mapy-brak-zgody.png)
- Screenshot: verification/screenshots/04-map-placeholder-term.png
- Layout: dashed, striped box in the iframe slot under "Otwórz w Mapach"; 🗺️, "Mapa Google jest ukryta", explanation, primary "Pokaż mapę", link-styled "Zawsze pokazuj mapy". Matches.
- The captured term page uses its Organization's theme palette (blue primary), so the colours differ from the mockup's default green. This is the theming, not drift.

### screen:account-guest (⚠ Minor Deviation)
- Mockup: analysis/design-context/mockups/konto-go-niezalogowany.html (render: verification/screenshots/mockup-konto-go-niezalogowany.png)
- Screenshot: verification/screenshots/06-account-guest.png
- Layout: h1 "Konto"; mint welcome card with "Witaj w gooo!", text and two equal buttons (Zaloguj się primary, Załóż konto white); INFORMACJE label; ListCard with five rows. Matches.
- Deviation: the `h1` "Konto" renders in the app's smaller page-title size (about 22px), not the mockup's large serif heading (about 28px).
- Impact: visual weight only; the hierarchy is preserved.
- Recommendation: optional. Align with the mockup only if design wants the larger title on Konto.

### screen:account-logged-in (✓ Match)
- Mockup: analysis/design-context/mockups/konto-zalogowany.html (render: verification/screenshots/mockup-konto-zalogowany.png)
- Screenshot: verification/screenshots/14-account-logged-in.png
- Layout: the existing menu unchanged; INFORMACJE with the five rows at the very bottom, under "Wyloguj się". Matches.

### component:info-section (✓ Match)
- Mockup: analysis/design-context/mockups/konto-go-niezalogowany.html
- Screenshot: verification/screenshots/06-account-guest.png, verification/screenshots/14-account-logged-in.png
- Uppercase section label; rows ❓ Pomoc, 📄 Regulamin, 🔒 Polityka prywatności, 🍪 Polityka cookies, ⚙️ Ustawienia plików cookie with chevrons. Matches.
- Deliberate deviation: the last row's meta is the consent summary ("Wszystkie włączone", "Tylko ostatnio oglądane", …), not "Mapy: wyłączone", and it keeps ListCard's chevron (spec deviation list).

### screen:help (✓ Match)
- Mockup: analysis/design-context/mockups/pomoc-pomoc.html (render: verification/screenshots/mockup-pomoc-pomoc.png)
- Screenshot: verification/screenshots/08-pomoc.png
- Layout: h1 "Pomoc", lead with [E-MAIL], chip TOC with the 9 topics in the same order, one card per topic with `<details>` questions (▴/▾ marker, first open). Matches.
- Copy follows content-pomoc.md (e.g. "Zamienię"), as the spec intends.

### screen:terms (✓ Match)
- Mockup: analysis/design-context/mockups/regulamin-regulamin.html (render: verification/screenshots/mockup-regulamin-regulamin.png)
- Screenshot: verification/screenshots/09-regulamin.png, verification/screenshots/12-regulamin-anchor-jump.png
- Layout: h1 "Regulamin", lead with [DATA WEJŚCIA W ŻYCIE], "Spis treści" card with the 14 numbered links (same titles and order), numbered section cards. Matches.

### screen:cookie-policy (✓ Match)
- Mockup: analysis/design-context/mockups/polityka-cookies-cookies.html (render: verification/screenshots/mockup-polityka-cookies-cookies.png)
- Screenshot: verification/screenshots/10-cookies.png, verification/screenshots/11-cookies-settings-card.png
- Layout: h1 "Polityka cookies", lead, "1. Twoje ustawienia" card with status and the primary "Ustawienia plików cookie" button, then numbered cards with `<code>` names in tables. Matches.
- Deliberate deviation: 9 sections (the mockup shows an excerpt of 4) and two status lines (maps and recently viewed), as the spec lists.
