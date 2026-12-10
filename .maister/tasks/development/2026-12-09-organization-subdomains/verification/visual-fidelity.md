# Visual Fidelity Report

**Mode**: Report-only (does NOT gate completion)
**Comparison**: LLM-judged structural match (not pixel-perfect)
**Source**: analysis/design-context/INDEX.md
**Captured**: verification/screenshots/

## TL;DR
The implementation follows all three mockups structurally: no substantive drift.
4 surfaces compared: 1 match (founding hint), 3 minor deviations (welcome banner and owner card placement, a known and accepted deviation; the AuthSheet keeps the page's own title and message instead of the mockup's generic „Potrzebne konto”, which the spec asks for).
The owner-card variant (a slug without a subdomain) could not be rendered: the dev database has no such Organization.

## Key Decisions
- Mockups were rendered in the browser (they are product-design gallery pages) and screenshotted as `screenshots/mockup-*.png`, so mockup and implementation are compared as images.
- The dev environment's `lvh.me:5173` replaces `gooo.pl`. Host-name and port differences caused by that are not counted as deviations.
- The accepted deviations named by the orchestrator (banner/card above the whole layout instead of under the header) are recorded as ⚠, not ✗.

## Open Questions / Risks
- **Owner-card variant not verified visually** (apex path address + „Ta nazwa jest za długa…” / „Ten adres nie może być…” footnote). Design owners may want a seeded fixture or a Storybook-style check.

## Summary
- Total screens compared: 4 (3 mockup IDs; `screen:org-founded` split into its two panels)
- Match (✓): 1
- Minor deviation (⚠): 3
- Substantive drift (✗): 0

## Per-Screen Comparison

### screen:org-founded — panel 1, `/organization` hint (✓ Match)
- Mockup: analysis/design-context/mockups/po-za-o-eniu-organizacji-strona-na-subdomenie.html (rendered: `screenshots/mockup-org-founded.png`)
- Screenshot: `screenshots/01-org-found-hint.png`, `screenshots/10-org-hint-reserved-name.png`
- Layout: unchanged card, „Załóż **organizację**” serif heading with accent word, description, name field, full-width primary button: matches
- Hint: directly under the name field, ink-soft text with the bold address and „(ostateczny adres nadamy po założeniu)”: matches word for word
- States covered: empty (no hint), typed name, reserved name (`mail-2`), 63-character cap

### screen:org-founded — panel 2, welcome banner on the subdomain (⚠ Minor Deviation)
- Mockup: same file, panel 2
- Screenshot: `screenshots/02-subdomain-welcome-banner.png`, `screenshots/03-welcome-copied.png`
- Content: soft-green card, „🎉 Twoja organizacja jest gotowa”, the copy line, a white address pill with a round „Kopiuj” button, the „✓ Skopiowano” pill after copying: matches
- Deviation: the banner renders above the whole page layout (above the cover and name), not below the Organization header as in the mockup. Known, accepted deviation.
- Impact: same information, slightly different reading order
- Recommendation: none (accepted)

### screen:owner-address-card (⚠ Minor Deviation)
- Mockup: analysis/design-context/mockups/adres-strony-na-stronie-w-a-ciciela-i-wariant-bez-subdomeny.html (rendered: `screenshots/mockup-owner-address-card.png`)
- Screenshot: `screenshots/09-owner-address-card.png`, `screenshots/02-subdomain-welcome-banner.png`
- Content: paper card, „ADRES TWOJEJ STRONY” eyebrow, address in a tinted field, „Kopiuj” (primary) and „Udostępnij” (ghost) side by side, „Widoczne tylko dla Ciebie.” footnote: matches
- Deviation 1: placement above the whole layout rather than under the page header. Known, accepted deviation.
- Deviation 2: „Udostępnij” is a neutral ghost button with a ↗ icon (grey border), while the mockup has a teal outline with teal text. Styling via the existing `BTN_GHOST` token.
- Variant (apex path + long-name footnote): not rendered, no data (see Open Questions)
- Recommendation: none required

### component:authsheet-subdomain (⚠ Minor Deviation)
- Mockup: analysis/design-context/mockups/panel-logowania-gooo-pl-vs-subdomena.html (rendered: `screenshots/mockup-authsheet-subdomain.png`)
- Screenshot: `screenshots/05-authsheet-subdomain-guest.png`
- Structure: ModalSheet with title, ✕, message; the tinted explanation box „Logowanie odbywa się na **lvh.me**. Po zalogowaniu wrócisz od razu na tę stronę.”; full-width primary „Zaloguj się na lvh.me” and ghost „Załóż konto na lvh.me”; no tabs or form: matches
- Deviation: title „Zapisz się” and message „Zapisy na wydarzenie wymagają konta. Zaloguj się albo załóż konto — zostaniesz na tej stronie.” instead of the mockup's „Potrzebne konto” / „Zaloguj się, aby zapisać się na wydarzenie.”. This follows spec §E.20 („keeps the title, ✕ and message”), so it is not a defect.
- Not checked: the accepted „ghost Załóż konto first” order when the sheet opens on the register tab
- Recommendation: none
