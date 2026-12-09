# Visual Coverage Matrix

Source: `analysis/design-context/INDEX.md`

| Screen/Component ID | Mockup | Covered By Task Group(s) | Status |
|---------------------|--------|--------------------------|--------|
| screen:admin-plans | `mockups/admin-plans-page.html` (lines 228–243) | Group 6 (Frontend Admin Plans Page and Settings Trim): the page, the form and the nav entry. Group 2 (Plans Module and Admin Plans API) supplies the 409 and 400 texts the page shows. | ✅ |
| screen:account-my-plan | `mockups/account-twoj-plan.html` (lines 231–241) | Group 7 (Frontend „Twój plan” Section). Group 5 (Account and Organization Stats Reads) serves `GET /api/plans/me`. | ✅ |
| screen:org-owner-stats | `mockups/org-owner-stats.html` (lines 229–245) | Group 9 (Frontend Organization Stats Panel): the owner and admin variants. Group 5 serves both stats reads. | ✅ |
| component:group-limit-notice | `mockups/group-limit-notice.html` (lines 229–234) | Group 8 (Frontend Group-Limit Notice): the hint and the disabled actions. Group 4 (Group Cap and ADMIN-only Leaderless Create) supplies the 409 copy. | ✅ |

## Deliberate deviations (from spec.md)

- **component:group-limit-notice, 409 toast (mockup lines 233–234):** if a 409 still happens, it shows verbatim in `GroupCreateView`'s existing inline `role="alert"` instead of a toast. That view is where the request runs, and the draft stays visible. Group 8 step 8.5 checks this.
- **Scene library limit:** this one has no mockup. The library keeps reading `max_scenes` from `GET /api/scenes`, now valued from the caller's plan (Group 3).
- **screen:org-owner-stats, „Strona (widok właściciela)” (mockup lines 246–247):** this is the existing page and is out of scope.

## Uncovered Items

All screens covered (4 of 4).
