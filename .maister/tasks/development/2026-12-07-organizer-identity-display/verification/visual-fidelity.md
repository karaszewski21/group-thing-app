# Visual Fidelity Report

**Mode**: Report-only (does NOT gate completion)
**Comparison**: LLM-judged structural match (not pixel-perfect)
**Source**: analysis/design-context/INDEX.md
**Captured**: verification/screenshots/

## TL;DR
Overall fidelity is high: 3 of 4 design IDs match structurally, 1 is a minor coverage gap (⚠), and there is no substantive drift (0 ✗).
The person groups and group-terms pages follow their mockups: the person strip with „← Profil”, the „Grupy” title + count, the group card, „← Wszystkie grupy”, the „Grupa” badge and the next-term card.
The redirect states and the owner card match their mockup. On name spots, only N1 was captured live.

## Key Decisions
- Captured with a 390×844 viewport to match the phone-first mockups.
- The test data has no group descriptions and only one term per group. Comparisons judge the structure of what was rendered, and the missing optional blocks are noted.

## Open Questions / Risks
- The `component:name-spots` mockup's N2–N5 rows (term lister, item chat header, „ustal szczegóły z …”, swap proposer) were not captured, so their fidelity is unverified here.

## Summary
- Total screens compared: 4
- Match (✓): 3
- Minor deviation (⚠): 1
- Substantive drift (✗): 0

## Per-Screen Comparison

### screen:person-groups (✓ Match)
- Mockup: analysis/design-context/mockups/grupy-osoby-bez-organizacji-id-osoby-groups.html
- Screenshot: verification/screenshots/01-person-a-groups.png, verification/screenshots/13-person-groups-empty-state.png
- Layout: a full-width person strip on top (round initials, name, „← Profil”), then the „Grupy” heading with the count on the right, then a list of cards. This matches the mockup.
- Group card: a scene thumbnail, then name, „Najbliższy: …” and „N termin(y) →”, with a „›” chevron. The mockup's description line is absent only because the seeded group has no description.
- Empty state: „0 grup” + „{name} nie ma teraz publicznych grup”, the copy the mockup specifies.
- States covered: default, empty

### screen:person-group-terms (✓ Match)
- Mockup: analysis/design-context/mockups/terminy-grupy-osoby-bez-organizacji-id-osoby-group-id-terms.html
- Screenshot: verification/screenshots/02-person-a-group-terms.png
- Layout: the person strip, then „← Wszystkie grupy”, then the hero with the scene image, the „Grupa” badge and the group name, then the „Najbliższy termin” card with a date tile, time, place and a full-width CTA. This matches the mockup order.
- CTA copy: „Zobacz i zapisz się →”, while the mockup reads „Zobacz termin i zapisz się”. That is the existing `GroupTermsHero` copy, reused unchanged as the spec requires, so it is not counted as drift.
- „Kolejne terminy” was not rendered: the group has a single term, which the hero shows.
- States covered: default (single term)

### screen:redirect-states (✓ Match)
- Mockup: analysis/design-context/mockups/przekierowanie-osoby-z-organizacj-i-wyj-tek-w-a-ciciela.html
- Screenshot: verification/screenshots/08-redirect-skeleton-meetings.png, verification/screenshots/05-anon-meetings-redirected-own-dates-only.png, verification/screenshots/09-owner-profile-stays-with-org-card.png
- Skeleton: the existing meetings skeleton (header block, „Spotkania”, chip row, tile grid) is shown during the hop with no new UI, as the mockup states.
- After the hop: an Organization strip with „← Strona organizacji”, „Spotkania” and the count, listing own dates only. This matches the mockup.
- Owner on `/<party-id>`: the profile editor (cover, avatar, ✏️ name) and the card „Prowadzisz organizację {name}” / „Odwiedzający ten adres trafiają na stronę organizacji.” / „Przejdź do strony organizacji”. The copy is identical to the mockup.
- States covered: loading-then-redirect, Organization meetings, owner exception

### component:name-spots (⚠ Minor Deviation — partial coverage)
- Mockup: analysis/design-context/mockups/nazwy-wystawiasz-organizacja-go-osoba-przed-po.html
- Screenshot: verification/screenshots/12-moje-rezerwacje-owner-org-name.png
- N1 „Moje rezerwacje”: „E2E Rower B 722501 · od E2E Org B 722501”, matching the mockup's „Po” column.
- „Guest stays the person”: the reserver label „Zarezerwowana · przez E2E Osobac 722501” (screenshot 09) stays the person, consistent with the mockup's rule.
- Deviation: this is a coverage gap, not drift. N2–N5 (term lister, chat header, „ustal szczegóły z”, swap proposer) were not captured.
- Recommendation: capture N2–N5 in a later pass if visual proof is wanted.
