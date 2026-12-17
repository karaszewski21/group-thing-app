# Scope Clarifications (Phase 2)

## TL;DR
Consent stored in a first-party `gooo_consent` cookie (whole domain incl. Organization subdomains, 12 months, versioned). Categories: Niezbędne + "Mapy i treści zewnętrzne (Google)". Consent box on public + panel pages only. Konto (/account) opens for guests too, OLX-style, with a bottom "Informacje" section (Pomoc, Regulamin, Polityka prywatności, Polityka cookies, Ustawienia plików cookie) — the only place to change consent besides /cookies. The site footer (SiteFooter) is removed.

## Key Decisions
- Consent storage — first-party cookie `gooo_consent` (version, maps flag, date; Path=/, SameSite=Lax, Secure on https, not HttpOnly, 12 months, Domain=<base> when subdomains on, like auth_token); read in root layout and passed down so no flash. (critical)
- Categories — "Niezbędne" always on + one optional "Mapy i treści zewnętrzne (Google)"; no empty OLX analytics/marketing categories.
- Google sign-in — treated as necessary, described on /cookies; no gating.
- Place forms — typing and "Wskaż na mapie" stay ungated; without consent the edit form no longer auto-opens the map for an existing pin (shows "Wskaż na mapie" button).
- Validity — version + date; re-ask after 12 months or on version change.
- Banner scope — public + panel pages (PublicLayout); not admin, not OAuth2 consent screen. User confirmed "pasek zgody" = the consent box.
- Map placeholder — "Pokaż mapę" loads only that map once; separate "Zawsze pokazuj mapy" link saves consent; "Otwórz w Mapach" stays.
- Reopening/withdrawing consent — user answer: "tylko w konto ustawienia", refined: /account becomes reachable for guests (removed from PROTECTED_PREFIXES; account sub-pages stay protected). Guests see a login/register prompt at the top; everyone sees a bottom section "Informacje" with Pomoc, Regulamin, Polityka prywatności, Polityka cookies and "Ustawienia plików cookie" (opens the consent settings). Logged-in users see their current menu + that section. User confirmed "Tak, dokładnie tak" (so the /cookies page also keeps its settings button).
- Footer — user answer: "usunać tą stopkę prywatność": remove the SiteFooter entirely (links now live in the Konto section).
- PrivacyView — add a sentence linking to /cookies in sections "Statystyki" and "Usługi zewnętrzne"; 8 sections unchanged.
- Pomoc — static FAQ grouped by topic (disclosure/`<details>`), table of contents, contact as [E-MAIL] placeholder, no search, ~30 questions.
- Fonts — next/font/google (downloaded at build time, served from our domain); globals.css and theme/system.ts switch to the next/font CSS variables.
- Launch gate — runbook step in architecture.md: fill placeholders in Regulamin, Pomoc, /cookies, lawyer review, slug-collision query for pomoc/regulamin/cookies.

## Open Questions / Risks
- Removing the footer removes the /privacy link from every public page; it then lives only in Konto → Informacje and the sign-up notice (tests in PublicLayout.test.tsx / ssrSafety.test.tsx assert the footer link and must change).
- Opening /account to guests changes proxy gating (`PROTECTED_PREFIXES`), BottomNav comment ("every tab but Start is behind AuthGuard") and routeManifest tests; AccountView must render a guest variant without calling authenticated APIs.
- next/font/google needs network at Docker build time.
