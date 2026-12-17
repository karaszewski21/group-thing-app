# Requirements

## TL;DR
Three static public pages (/pomoc FAQ, /regulamin draft terms, /cookies policy with real inventory), an OLX-style consent box with a settings sheet backed by a domain-wide `gooo_consent` cookie read on the server, a click-to-load placeholder for Google Maps embeds, a guest-reachable Konto with a bottom "Informacje" section, removal of SiteFooter, sign-up notices mentioning the Regulamin, self-hosted fonts via next/font/google and three new reserved slugs. Frontend-heavy; backend only gets the slugs.

## Key Decisions
- Consent = first-party `gooo_consent` cookie, server-read, no flash; categories Niezbędne + Mapy i treści zewnętrzne (Google); 12 months + version.
- Konto → Informacje is the place to change consent (plus the /cookies page button); SiteFooter removed.
- Claude writes all legal/help copy with bracketed placeholders; lawyer review gated in the runbook.

## Open Questions / Risks
- Draft legal text is not legal advice; owner fills placeholders and gets a lawyer review before launch.

## Initial description
Wdrożyć stronę Pomoc, Regulamin, politykę plików cookie (wstawienie/obsługa cookies) oraz okno zgody na cookies (consent box), wzorując się na tym, jak robi to OLX.

## Q&A (all rounds)
Phase 1 (analysis/clarifications.md): real consent; /pomoc, /regulamin, /cookies; Regulamin acceptance as notice text; fonts self-hosted; Claude writes content.
Phase 2 (analysis/scope-clarifications.md): gooo_consent cookie; 2 categories; Google sign-in necessary; place edit form shows "Wskaż na mapie" instead of auto map without consent; 12 months/version; box on public + panel pages only; "Pokaż mapę" one-off + "Zawsze pokazuj mapy"; consent changed in Konto → Informacje (guest-reachable /account, OLX-style) + /cookies button; SiteFooter removed; PrivacyView gets a linking sentence in sections 3 and 6; Pomoc = topic FAQ without search; next/font/google; runbook launch step.
Phase 5:
- User journey confirmed: guest sees consent box on first visit; Pomoc, Regulamin, Polityka prywatności, Polityka cookies in Konto → Informacje (bottom nav); Regulamin and Polityka prywatności also in the sign-up notice and next to the Google button; on Organization subdomains these links go to the apex domain (APEX_ONLY_SEGMENTS).
- Regulamin content confirmed: gooo is free (no payments inside the service); people give away, swap and trade items for points; groups and Organizations organise meetings and events; paid terms are settled by the organiser outside gooo (external payment link); points are not money and cannot be exchanged for cash.
- Technical confirmed: consent in `gooo_consent`, read by the server at render and passed down (no flash); a change applies immediately to every map on the page and in other tabs; withdrawing map consent hides maps; /cookies explains how to delete Google's own cookies in the browser.

## Similar features / reuse
- PrivacyView + privacy/page.tsx + PrivacyView.test.tsx (page template), AboutPointsView.
- ModalSheet, openSheets, PendingActionsHost (app-wide prompt), VerifyEmailBanner (banner style), uiStyles BTN_*.
- ListCard + AccountView sections; AuthTabs/LoginPage links.
- auth/session.ts cookie writing incl. sharedCookieDomain(); app/layout.tsx server cookie read; useClientValue/useSyncExternalStore patterns.
- PlaceCard/PlaceMapEmbed; LocationAddForm showMap logic.
- Reserved slugs: reservedSlugs.ts, subdomains.ts, organizations/slugs.py + tests (commit 2ed635ef as template).

## Visual assets
analysis/design-context/INDEX.md — 8 approved HTML mockups (binding).

## Functional requirements summary
1. /pomoc, /regulamin, /cookies public server pages with metadata; content in Polish; placeholders [..].
2. Consent box on (public) layout pages when no valid consent; Akceptuję / Odrzuć equally prominent; Ustawienia opens settings sheet.
3. Settings sheet (ModalSheet): Niezbędne locked on, Mapy toggle; Zapisz wybór / Akceptuj wszystkie.
4. gooo_consent cookie {version, maps, date}; 12-month expiry; Domain=<base> when subdomains; server read in root layout; in-memory store with cross-tab sync.
5. PlaceMapEmbed placeholder without consent: Pokaż mapę (once), Zawsze pokazuj mapy, Otwórz w Mapach stays.
6. LocationAddForm: no auto map for an existing pin without consent.
7. /account public: guest variant (login/register prompt, no API calls) + Informacje section; logged-in variant unchanged + Informacje at bottom; account sub-pages stay protected.
8. SiteFooter removed.
9. RegisterForm + near Google button: "akceptujesz Regulamin i znasz Politykę prywatności".
10. PrivacyView: sentences linking /cookies in sections 3 and 6.
11. next/font/google for Bricolage Grotesque + Figtree; globals.css and theme/system.ts use the variables; remove fonts.googleapis.com link.
12. Reserved slugs pomoc, regulamin, cookies in all lists + tests.
13. Runbook launch step in architecture.md + docs/INDEX.md update.

## Scope boundaries
In: the above. Out: storing Terms acceptance in DB, Help search, contact form, consent for own cookieless statistics, gating Google sign-in, admin/OAuth2 pages.

## Technical considerations
SSR safety (ssrSafety.test.tsx), no window access on server; PageViewTracker storage-free assertions stay true; routeManifest INVENTORY; PROTECTED_PREFIXES change for /account (exact path only, sub-paths still protected); next/font needs network at build.
