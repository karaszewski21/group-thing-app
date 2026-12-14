# Clarifications (Phase 1)

## TL;DR
All three stages (E1+E2+E3) are implemented in this task. `/privacy` uses the spec's text with explicit placeholders for the data administrator. The beacon location gets `access_log off` in nginx. A new small footer in `PublicLayout` carries the „Prywatność” link.

## Key Decisions
- Scope: E1 + E2 + E3 in one implementation (migrations 0126, 0127) — E2 collects nothing until `ANALYTICS_ENABLED` is on and `/privacy` is published.
- `/privacy`: feature-spec text with clear placeholders (e.g. `[NAZWA ADMINISTRATORA]`, `[E-MAIL]`) that the owner fills in before enabling E2.
- nginx: `location = /api/analytics/events` sets `access_log off`, so „nie przechowujemy IP ani przeglądarki” stays true (resolves conflict C8).
- Privacy link: a new discreet footer in `PublicLayout` with „Prywatność” (resolves C4), plus the line under the registration form.

## Q&A
1. Zakres (E1/E2/E3)? → Wszystkie 3 etapy.
2. /privacy — dane administratora? → Tekst z projektu + placeholdery.
3. Log nginx z IP/UA dla beaconu? → Wyłączyć log dla beaconu.
4. Gdzie link do /privacy? → Nowa mała stopka.
