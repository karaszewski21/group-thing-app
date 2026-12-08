# Visual Coverage Matrix

## TL;DR
All 4 design items in `analysis/design-context/INDEX.md` are covered: 4 of 4, with nothing uncovered. Groups 5 and 6 cover the screens. Backend groups 3 and 4 cover the name-spot component, because its names come from the backend and its frontend components stay unchanged.

Source: `analysis/design-context/INDEX.md`

| Screen/Component ID | Covered By Task Group(s) | Status |
|---------------------|--------------------------|--------|
| screen:person-groups | Group 6 (Frontend person group pages) | ✅ |
| screen:person-group-terms | Group 6 (Frontend person group pages) | ✅ |
| screen:redirect-states | Group 5 (redirects on items, meetings and profile, plus the R8 owner card), Group 6 (redirects on the group pages, plus the R9 not-found copy) | ✅ |
| component:name-spots | Group 3 (N1, N2, N3, N5 and the attendee who stays a person), Group 4 (N4 item chat) | ✅ |

## Uncovered Items

All screens covered.

The "Organization meetings show own dates only" frame in `screen:redirect-states` is backed by the backend Group 1 (R1, own-only dates). It needs no frontend change, so its visual acceptance is checked through the group 5 meetings tests and the group 1 tests.
