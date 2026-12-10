# Clarifications (Phase 1)

## TL;DR
Shared session across *.gooo.pl (cookie Domain=.gooo.pl), login itself (incl. Google) on the apex only. Subdomain is canonical; gooo.pl/<slug>/… 301-redirects to <slug>.gooo.pl/…. All Organization pages (home, groups, items, meetings, events, terms, products) are served on the subdomain; app-wide pages link to the apex. Scope = app code + nginx + a deploy runbook for wildcard DNS and wildcard TLS (user performs registrar steps).

## Key Decisions
- Session: shared across subdomains via `Domain=.gooo.pl` cookie — user can act (RSVP, reserve) on the subdomain; login/Google stays on apex
- Canonical: subdomain; apex path `/<slug>/…` 301 → `https://<slug>.gooo.pl/…`; share buttons and link previews use the subdomain
- Scope: every Organization page and sub-page; general app pages (search, messages, account, login) go to the apex
- Infrastructure: code + nginx + runbook (DNS `*.gooo.pl`, wildcard cert via DNS-01); registrar actions by the user

## Q&A
1. Logowanie na subdomenie → **Wspólna sesja** (cookie dla całego .gooo.pl; logowanie, także Google, tylko na gooo.pl)
2. Adres główny → **Subdomena + przekierowanie 301** z gooo.pl/<slug>
3. Zakres stron → **Wszystkie strony organizacji**; ogólne strony aplikacji prowadzą na gooo.pl
4. DNS/HTTPS → **Kod + instrukcja wdrożenia (runbook)**

## Context carried from memory
- Demo code, no real data, no back-compat (2026-12-08) → existing over-long/reserved slugs can simply be fixed by a migration, no grandfathering.
