# Visual Coverage Matrix

## TL;DR
All 9 screens and components in `analysis/design-context/INDEX.md` are covered by at least one task group (9/9).
`screen:cookie-policy` has two covering groups: Group 3 builds the settings card in section 1 and Group 4 builds the page. `screen:account-guest` and `component:info-section` share one mockup, both covered by Group 6.

## Key Decisions
- Settings sheet (`screen:consent-settings`): it adds the approved third "Funkcjonalne" row, and the intro sentence is a wrapping body paragraph, not the subtitle. Both deviations are recorded in the spec's Visual Design section.
- The sign-up notices (Group 7) are UI changes with no mockup. They are not a row in INDEX.md, so they are not in this matrix.

Source: `analysis/design-context/INDEX.md`

| Screen/Component ID | Covered By Task Group(s) | Status |
|---------------------|--------------------------|--------|
| screen:consent-box | Group 3 (Consent UI) | ✅ |
| screen:consent-settings | Group 3 (Consent UI) | ✅ |
| component:map-placeholder | Group 5 (Map consent gate) | ✅ |
| screen:account-guest | Group 6 (Konto for guests + Informacje) | ✅ |
| screen:account-logged-in | Group 6 (Konto for guests + Informacje) | ✅ |
| component:info-section | Group 6 (Konto for guests + Informacje) | ✅ |
| screen:help | Group 4 (Legal pages) | ✅ |
| screen:terms | Group 4 (Legal pages) | ✅ |
| screen:cookie-policy | Group 4 (Legal pages), Group 3 (`CookieSettingsCard`, section 1) | ✅ |

## Uncovered Items

All screens covered.
