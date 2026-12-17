# Production Readiness Report

**Date**: 2026-12-16
**Path**: task `2026-12-16-pomoc-regulamin-cookies` (frontend `features/legal/`, `features/consent/`, `lib/documentCookie.ts`, `app/fonts.ts`, `app/layout.tsx`, reserved slugs on both stacks, `deploy/`, runbook in `.maister/docs/project/architecture.md` §"Launch runbook for the legal pages and cookie consent")
**Target**: production
**Status**: Not Ready (release gates still open; no code defects blocking)

## TL;DR

The code is ready for production. The release is not ready yet. Nothing in the code blocks it: the cookie attributes, the domain sharing, consent gating, the storage inventory and the reserved slugs are all correct. But the legal pages still contain placeholders, and **every push to `main` deploys automatically** (`.github/workflows/deploy.yml`). So committing and pushing this work before the release gates are closed would publish pages that say "[NAZWA ADMINISTRATORA]", and it would publish them without, or out of step with, the carousel. Verdict: **NO-GO now**, and **GO after the 3 gate items below are done**. One runbook defect needs fixing: the placeholder grep in step 3 can never pass as written.

## Key Decisions

- **NO-GO is about the release process, not the code.** The blockers are the open release gate (placeholders, lawyer review, paired carousel release) combined with auto-deploy on push. They are not missing infrastructure.
- **Production run time has no new external dependency.** Fonts are self-hosted through `next/font/google`. The only new network need is at build time: the VPS image build has to reach `fonts.googleapis.com`/`fonts.gstatic.com`.
- **Generic checks (health check, error tracking, rate limiting, connection pooling) are out of scope.** The task adds no endpoint, migration or env var. Those checks are unchanged by this task and are not counted against it.

## Open Questions

1. Is a GitHub "Required reviewers" rule active on the `production` environment? If it is not, the only thing holding back the deploy is the discipline of not pushing to `main`. The workflow comment says runbook steps "need it done before the push, or Required reviewers…".
2. Will the two tasks go out as one commit/push, or as two pushes held back until both are ready? Each push to `main` deploys whatever `main` contains at that moment.
3. Who fills the placeholders, and when? This includes `[TERMIN USUNIĘCIA KONTA]` and `[DATA WEJŚCIA W ŻYCIE]` in the Regulamin, which are legal decisions, not contact details.
4. Has `next build` (with network access) been run anywhere? It was not run during implementation. The first real build would happen on the production VPS.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|-----------|
| Push to `main` deploys pages with placeholders, or without the carousel | Medium | High (public legal pages showing placeholders; consent text out of step with behaviour) | Hold the push until gates 1–4 are closed, or enable Required reviewers |
| First `next build` fails on the VPS (font fetch, network, config) | Low–Medium | Low (the script builds before `up`, `set -e`, so the old containers keep serving) but the deploy is blocked | Run `npm run build` once with network access before the push |
| Runbook placeholder grep never comes back empty | Certain | Low (the operator is confused or skips the check) | Fix the regex or the comments (see Concern C1) |
| Rollback of web brings back external Google Fonts and the SiteFooter | Certain on rollback | Low | Accepted: the runbook already ties the rollback to the carousel |

## Executive Summary

- **Recommendation**: NO-GO (now) → GO once the release gate is closed
- **Overall Readiness**: 82%
- **Deployment Risk**: Medium (only because of auto-deploy on push combined with the open gates; low once they are closed)
- **Blockers**: 2  Concerns: 5  Recommendations: 4

## Category Breakdown

| Category | Score | Status |
|----------|-------|--------|
| Configuration | 90% | Ready: no new env var; `JWT_EXPIRATION_MS` default 3600000 in `docker-compose.prod.yml` and `env.prod.example`, which matches the "about one hour" in `/cookies` |
| Monitoring | n/a (85%) | Unchanged: frontend-only, no new server surface; the health check in `remote-deploy.sh` still applies |
| Resilience | 90% | Ready: parse failures fall back to `"undecided"`; SSR-safe store (`typeof document`); the build fails before `up` |
| Performance | 90% | Ready: fonts self-hosted (fewer third-party round trips); the Maps iframe loads only with consent |
| Security / Privacy | 90% | Ready: cookie attributes correct; maps and functional storage gated; storage inventory complete |
| Deployment | 55% | Not ready: placeholders present, lawyer review pending, paired release with the carousel, runbook grep defect, `next build` never run |

## Verified (evidence)

- **Cookie attributes** (`src/frontend/src/lib/documentCookie.ts`): `Path=/; SameSite=Lax`, `Secure` whenever `window.location.protocol === "https:"` (production is served over TLS by the host nginx), `Domain=<base hostname>` only while Organization subdomains are on (`browserPublicHost().config.enabled`), otherwise host-only. `gooo_consent` gets `Max-Age` 365 days. The values are not HttpOnly by design, because JS reads them and they carry no secret. The `auth/session.ts` refactor matches the old `writeCookie` behaviour exactly (diff reviewed).
- **Shadowing**: `saveConsent` expires any host-only copy before it writes the domain copy (`consentStore.ts`), so a subdomain cannot shadow the shared choice. `expireDocumentCookie` clears both copies, falling back to the parsed apex.
- **Consent parsing on the server**: `app/layout.tsx` parses `gooo_consent` through `cookies()`. The layout was already dynamic because it reads `auth_token`, so this adds no rendering-mode change. A version mismatch, malformed value or future date gives `"undecided"`.
- **Gating**: `PlaceMapEmbed` is the only Maps Embed iframe. The `LocationAddForm` automatic map shows only with consent. Places/Maps JS loads only on user action (focus, typing, "Wskaż na mapie"), and `/cookies` §6 says so. GIS loading is not gated and is disclosed. `recentlyViewedStore.ts` writes only under `hasFunctionalConsent()`, re-checks through `subscribeConsent`, and is expired on withdrawal.
- **Storage inventory**: every `localStorage`/`sessionStorage` key written in non-test code (`auth_token`, `pendingActionSnooze:…`, `hint_…_dismissed:…`, `home.radius`, `home.location.declined`, `search.lastLocality`, `search-scroll`, `pendingJoinCode:…`) and every cookie (`auth_token`, `aj_google_nonce`, `gooo_consent`, `recently_viewed`) is listed in `CookiePolicyView.tsx`.
- **Fonts**: no `fonts.googleapis`/`fonts.gstatic` reference is left in `src/` outside tests. The `<link rel=preconnect/stylesheet>` tags were removed from `layout.tsx`.
- **Reserved slugs**: `pomoc`, `regulamin`, `cookies` are in `app/organizations/slugs.py`, `routing/reservedSlugs.ts` and `routing/subdomains.ts`.
- **Build failure mode** (`deploy/remote-deploy.sh`): `set -euo pipefail`, images built one at a time **before** the `pg_dump` and `compose up`. A font-fetch failure stops the deploy while the old containers keep serving. `:previous` tags are kept for rollback.
- **Session length**: the prod default is `JWT_EXPIRATION_MS=3600000`, consistent with the `/cookies` text. Runbook step 3 checks the running value and prints only that non-secret variable.

## Blockers (Must Fix before the production release)

**B1. Placeholders in the public legal copy** (release gate, runbook step 3)
- `features/legal/TermsOfServiceView.tsx:42, 63–64, 140, 326, 367`: `[DATA WEJŚCIA W ŻYCIE]`, `[NAZWA ADMINISTRATORA]`, `[ADRES]`, `[NIP]`, `[E-MAIL]`, `[TERMIN USUNIĘCIA KONTA]`
- `features/legal/CookiePolicyView.tsx:241`: `[E-MAIL]`, `[DATA OSTATNIEJ ZMIANY]`
- `features/privacy/PrivacyView.tsx:20, 35, 104, 125`: `[NAZWA ADMINISTRATORA]`, `[ADRES]`, `[OKRES]`, `[DOSTAWCA HOSTINGU]`, `[DATA OSTATNIEJ ZMIANY]`, now publicly linked from Konto → „Informacje” and the sign-up notices
- `HelpView.tsx`: none.
- Fix: the owner fills them in, then the lawyer review (runbook step 4) runs. Not fixable by an agent (legal and business data). `fixable: false`.

**B2. Auto-deploy on push vs. the paired release gate** (runbook step 1)
- `.github/workflows/deploy.yml` deploys every push to `main`. The work is uncommitted on `main`, and the carousel task is in the same working tree. A push of either one alone, or of both before B1 is done, would release it.
- Fix: do not push to `main` until both tasks are complete and B1 plus the lawyer review are done, or enable Required reviewers on the `production` environment. Add this sentence to runbook step 1. `fixable: true` (documentation and process).

## Concerns (Should Fix)

**C1. The runbook placeholder grep can never pass** (`architecture.md` runbook step 3)
- The doc comments list the placeholders themselves: `CookiePolicyView.tsx:66–67` (`` `[E-MAIL]` and `[DATA OSTATNIEJ ZMIANY]` are filled in… ``) and `PrivacyView.tsx:6`. The grep `\[[A-ZĄĆĘŁŃÓŚŹŻ ]\+\]` will keep matching them after the copy is filled.
- Fix: reword those comments without bracketed tokens, or restrict the grep to JSX text (for example exclude lines starting with ` *`). `fixable: true`.

**C2. `next build` was never run** (runbook step 6)
- Typecheck covers the `next/font` options, but the font download, the CSS variable wiring and the full production build have only been exercised by tests. The first real build would be the production VPS build.
- Fix: run `npm run build` in `src/frontend` once on a machine with network access before the push. `fixable: true`.

**C3. Build-time dependency on Google Fonts is documented only in the runbook and tech-stack**
- The VPS build needs outbound HTTPS to `fonts.googleapis.com`/`fonts.gstatic.com` on every deploy, because Docker layer caching does not cache the `next build` step once the source changes. A Google outage or egress firewall blocks every future deploy. It does not take down a running one.
- Fix: also note it in `deploy/README.md` (prerequisites). Optional later: vendor the fonts with `next/font/local`. `fixable: true`.

**C4. Stale CHANGELOG entry** (`CHANGELOG.md:38`)
- It still says `link „Prywatność” w stopce`. The footer is removed, and a new line now says so. Two entries in one unreleased block contradict each other.
- Fix: edit line 38 so it no longer mentions the footer link. `fixable: true`.

**C5. Category name drift in the docs**
- The UI (`CookieSettingsSheet.tsx:41`) and `/cookies` §6 call the category „Mapy i treści zewnętrzne (Google)”. `architecture.md`, the CHANGELOG and `CookieSettingsCard.tsx:23` call it „Mapy Google”. Users see two names.
- Fix: pick one label. `fixable: true`.

## Recommendations (Nice to Have)

- **R1.** If Organization subdomains are ever switched **off** after launch, a leftover `Domain=` copy of `gooo_consent` can coexist with a new host-only copy, and `readConsent` takes the first match. Consider having `saveConsent` call `expireDocumentCookie(CONSENT_COOKIE)` before writing when `domain` is null. Edge case only, and it ties in with the subdomain rollback (runbook step 11 of the subdomain runbook).
- **R2.** Add a smoke-test line to runbook step 5: the first response sets no cookie other than what the backend already sets (only `auth_token` for logged-in users). This confirms nothing non-essential is written before a choice.
- **R3.** In rollback step 7, note that the old web image brings back the external Google Fonts stylesheet and the footer. That is acceptable, but it changes what `/cookies` (absent then) would have promised.
- **R4.** Backend suite: 1 known pre-existing failure (migration 0053 test), unrelated to this task. Track it separately so it does not mask a real regression at deploy time.

## Next Steps (prioritized)

1. Fix C1 (placeholder comments or grep) and add the "push = deploy" sentence to runbook step 1 (B2).
2. Run `npm run build` once with network access (C2).
3. Fix C4 and C5 (CHANGELOG line 38, one category name).
4. The owner fills every placeholder (B1), then the lawyer review (runbook step 4).
5. Confirm the carousel task is verified. Run the slug-collision query (runbook step 2).
6. Push both tasks to `main` together (or approve the `production` environment deploy), then run smoke test step 5.
