# Clarifications (Phase 1)

## TL;DR
Real consent (OLX-style "Akceptuję / Odrzuć / Ustawienia"); Google Maps embed waits for consent (click-to-load), cookieless own statistics keep running. Pages at /pomoc, /regulamin, /cookies (new reserved slugs). Terms acceptance as notice text only (also next to Google sign-in), no DB change. Google Fonts self-hosted via next/font. Claude drafts all content (Regulamin + Pomoc FAQ) with placeholders like /privacy.

## Key Decisions
- Consent box: real consent with categories — "Prawdziwa zgoda": banner with Akceptuję / Odrzuć / Ustawienia; without consent the Google Maps embed shows a "Pokaż mapę" placeholder; cookieless own statistics beacon is NOT gated.
- URLs: /pomoc, /regulamin, /cookies — top-level Polish segments, reserved in all three slug lists + tests + runbook slug-collision query.
- Regulamin acceptance: informational text only ("Zakładając konto, akceptujesz Regulamin i znasz Politykę prywatności"), also shown near the Google button; no checkbox, no migration.
- Google Fonts: self-host via next/font (no request to Google on page views).
- Content: Claude writes the draft Regulamin (fitted to gooo features: items, swaps, points, groups, terms, events) with bracketed placeholders like /privacy, and the Pomoc page as categorized Q&A. User answer verbatim: "chce żebys to to zrobił".

## Open Questions / Risks
- Draft legal text should be reviewed by a lawyer before launch (placeholders to be filled by the owner).

## Q&A
1. Q: How should the consent box work? A: Prawdziwa zgoda (Recommended).
2. Q: Which URLs? A: /pomoc, /regulamin, /cookies (Recommended).
3. Q: Regulamin acceptance at sign-up? A: Sam tekst informacyjny (Recommended).
4. Q: Self-host fonts? A: Tak, na nasz serwer (Recommended).
5. Q: Who writes Pomoc and Regulamin content? A: "chce żebys to to zrobił" (Claude writes it).
