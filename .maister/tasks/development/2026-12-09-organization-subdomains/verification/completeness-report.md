# Completeness Report — Organization subdomains (`<slug>.gooo.pl`)

## TL;DR
- **Status: passed_with_issues** (0 critical, 4 warning, 4 info).
- **Plan:** 87 of 87 checkboxes are `[x]`, covering all 12 groups and 75 steps. Spot checks found code for every group.
- **Standards:** mostly compliant. Component, routing-facade, module-boundary, secrets and testing rules are followed. The gaps are small: one TS/Python divergence that is still open (`/acme?x=1`), the subdomain logout branch has no test, the banner and address card sit in a different place than the mockup, and one helper docstring was not updated.
- **Documentation:** complete. The work log has a dated entry for every group and a final entry, and the four out-of-list edits are recorded. `architecture.md` has the "Organization subdomains" section and its 11-step runbook. `tech-stack.md` lists the env vars and the `lvh.me` dev notes, and `INDEX.md` has the summaries. `.env.example` holds placeholders only.

## Key Decisions
- The four out-of-list edits are accepted as in scope, because each is recorded in the work log:
  - `features/organization-public/useCopyAddress.ts` (G10): a shared copy hook plus the `displayAddress` helper in a `.ts` module, which the components standard allows.
  - `test/AppPage.test.tsx` and `test/TermPage.test.tsx` (G9): fixtures aligned with the new `?saved=1` query and the organizer-slug redirect.
  - `tests/data/subdomain_cases.json` (G12): the shared parity table got its `links` rows.
- The concurrent login-UI changes (LoginPage, LoginForm, RegisterForm, AuthTabs, AuthInputs, LoginLayout) are not part of this feature and were not assessed.
- One deviation from spec §I.31 is accepted: `link_url` is always computed, because `_app_path` turns an absent path into `/` and `public_link_url("/")` = `base_url + "/"`. The behaviour equals the spec's `None` → template fallback.
- The nginx deviation from 11.2 is accepted: the http-level zones, maps and `log_format` stay in `nginx.conf`. nginx requires them at http level, and the server-level locations did move.

## Open Questions / Risks
- **TS/Python link divergence (G12 finding, unfixed).** `public_link_url("/acme?x=1")` stays on the apex, because the code cuts only at `/` (`src/backend/app/email/infrastructure/organizations_acl.py:19`). TS `publicUrl` cuts at `?`/`#` too (`src/frontend/src/routing/subdomains.ts:205-209`) and gives `https://acme.gooo.pl/?x=1`. No current notification `link_path` has the bare `/<slug>?…` shape, so the impact is low. The parity table avoids the row.
- **Subdomain logout has no test.** The branch at `src/frontend/src/auth/AuthContext.tsx:176-182` is untested (G12 note).
- **`navigationGuard.ts` reads the raw `window.location.pathname`/`anchor.pathname`** (lines 73, 96). Today its only callers are apex-only pages (`PluginPageRoute`, `SceneEditorPage`), so this is a latent risk only.
- **DNS zone contents are unknown.** Runbook step 1 must run before go-live.
- **Visual placement.** The welcome banner and address card render in the `beforePage` slot, above the whole layout, not between the header and the content as in the mockup.

---

## 1. Plan Completion — complete

| Metric | Value |
|---|---|
| Checkboxes `[x]` / total | 87 / 87 (0 `[ ]`) |
| Plan steps | 75 / 75 |
| Completion | 100% |

### Code spot checks (each group)
| Group | Evidence |
|---|---|
| G1 slug rules | `app/organizations/slugs.py`: `MAX_SLUG_LENGTH = 63` (l.133), `slugify` (l.147), `has_subdomain` (l.167), `public_host` (l.205); `tests/test_subdomains.py`, `tests/data/subdomain_cases.json` with `slugs`/`hosts`/`links` |
| G2 e-mail | `app/email/infrastructure/organizations_acl.py::public_link_url` (no DB); `sending.py:413` `link_url`; both templates `cta_url = link_url or (base_url ~ "/")` |
| G3 core | `src/routing/subdomains.ts` (`splitPath`, `resolveHref`, `publicUrl`…), `test/subdomains.test.ts` |
| G4 plumbing | `lib/publicHostServer.ts`, `routing/publicHostStore.ts`, `routing/publicHostContext.ts` (context + hook in `.ts`), `test/publicHost.test.tsx` |
| G5 proxy | `src/proxy.ts` and its tests (80 passing per the work log) |
| G6 facade | `test/navigationHydration.test.tsx` (new); `next/navigation`/`next/link` imported nowhere outside `src/routing`, `src/app`, `src/test` (grep: none) |
| G7 session/AuthSheet | `AuthContext.tsx:176-182` apex logout; `test/AuthSheetSubdomain.test.tsx` |
| G8 public URLs | `lib/usePublicUrl.ts`, `test/usePublicUrl.test.tsx`; all eight `[slug]` pages modified (git status) |
| G9 redirects | `eventViewState.ts`, `EventPage.tsx`, `EventCreateView.tsx`, `ItemCreateView.tsx` modified |
| G10 owner UI | `OrganizationWelcomeBanner.tsx`, `OrganizationAddressCard.tsx`, `useCopyAddress.ts` and their tests |
| G11 nginx/runbook | `nginx/locations.conf`, `nginx/40-public-host.sh`; compose passes `APP_PUBLIC_BASE_URL` to three services (l.65/112/130) with `FRONTEND_HTTPS_PORT`/`NGINX_CERTS_DIR` defaults; runbook `architecture.md:1223+` |
| G12 gap tests | `links` parity rows, proxy/facade round-trip, SSR owner-page case |

Suite results (`verification/test-suite-results.md`):
- Frontend: 2812/2812 passed.
- Backend: 2433 passed and 1 failed. The failure is the pre-existing stale `test_migration0053_downgradeUpgrade_roundTrip`, unrelated to this feature.
- Lint and type deltas are all 0.

## 2. Standards Compliance — mostly compliant

| Standard | Applies? | Reasoning / Result |
|---|---|---|
| global/minimal-implementation.md | Yes | One leaf module and no speculative config. Followed |
| global/validation.md | Yes | Explicit `_LOCAL_BASE_URL` allowlist plus the `lvh.me.evil.tld` rejection test. Followed |
| global/error-handling.md | Partly | No new error paths besides the proxy and nginx redirects. Followed |
| global/conventions.md | Yes | Env vars documented, `.env.example` placeholders (l.116, 122-124). Followed |
| global/coding-style.md, commenting.md | Yes | Comments explain the non-obvious rules (ACL docstring, logout comment). Followed |
| backend/security.md | Yes | `isSafeReturnTarget` (scheme, host, port, userinfo), domain cookie, OAuth on the apex via nginx 301. Followed |
| backend/api.md | Marginal | No new endpoints. N/A |
| backend/models.md, migrations.md, queries.md, jooq.md | No | No schema, migration or query changes |
| backend/time.md, plugin-auth.md | No | Not touched (plugins 301 to the apex only at nginx) |
| Module boundaries (models.md ACL rule) | Yes | E-mail reaches organizations only via `infrastructure/organizations_acl.py`; `test_module_boundaries.py` passed in G2. Followed |
| frontend/components.md | Yes | Facade-only router access (grep clean), component modules export only components (`CopyFeedback`, `OrganizationAddressCard`; hook and helper in `useCopyAddress.ts`), `resolve…View` redirect kinds with `it.each`, `ssrSafety` `initialToken` subdomain case, full loads via `replaceDocument`/`assignDocument`. Followed |
| frontend/accessibility.md | Yes | AuthSheet links are real `<a>` inside `ModalSheet`; `role="status"` copy feedback. Followed, though the guard follow-up above is still open |
| frontend/css.md, responsive.md | Yes | Tokens and `uiStyles`; the theme guard tests pass. Placement deviates from the mockup (warning) |
| frontend/data-fetching.md | Yes | No new fetch hooks or `api/server.ts` loaders; existing memoised loaders reused. Followed |
| testing/backend-testing.md | Yes | Flat `tests/test_subdomains.py`; only the two spec-named existing tests changed. Followed |
| testing/frontend-testing.md | Yes | Navigation mock extended centrally (`rewrittenPrefix`), explicit vitest imports, parity read via `readFileSync`. Followed |
| CLAUDE.md secrets rule | Yes | Runbook checks presence only; no values in docs or `.env.example`. Followed |

Gaps:
1. **Warning: TS/Python parity.**
   - Standard: frontend/components.md, under its shared-code parity theme.
   - Problem: `public_link_url` and `publicUrl` disagree on a `/<slug>?query` path.
   - Evidence: `organizations_acl.py:19` (`partition("/")`) against `subdomains.ts:206` (`search(/[?#]/)`).
   - Fixable: yes.
2. **Warning: testing.** The subdomain logout branch has no test (`AuthContext.tsx:176-182`). Fixable: yes.
3. **Warning: visual acceptance (G10).** The banner and card are rendered above the whole layout, not under the page header (work log, G10 entry). Fixable: probably, but it would touch the LayoutRenderer, which this task left out of scope.
4. **Info: commenting.**
   - The `app/email/rendering.py` docstring (~l.56) lists the context keys but not `link_url`.
   - G2 flagged it as a follow-up outside the group's files.
   - Fixable: yes.

## 3. Documentation Completeness — complete

- **implementation-plan.md:** intact; every step is `[x]`.
- **work-log.md:**
  - Covers the start, all 12 groups and the final "Implementation Complete" entry, each with a timestamp.
  - Records the standards applied and discovered, the files modified and the deviations: the G5 absolute `/terms` redirect, the G11 http-level split and the G10 placement.
  - Records all four out-of-list files.
  - Missing: no separate entry describes G9's aborted first attempt, though the retry is noted.
- **Spec alignment:** sections A–J all map to groups (A/B → G1/G3, C → G5, D → G6, E → G7, F → G8, G → G9, H → G10, I → G2, J → G11).
  - §J.35 runbook steps 1–11 are present (`architecture.md:1223-1236`), including the zone check, certbot `<dns-plugin>`, the Google console, `real_ip`, the read-only queries, smoke checks, rollback and the `lvh.me` dev setups.
  - §J.36: the `tech-stack.md` lines 45, 68, 123 and 124 are updated, and the `INDEX.md` architecture and tech-stack summaries mention subdomains, the `nginx/locations.conf` + `40-public-host.sh` setup and the new env var names.
- **User documentation:** the spec does not require any.

## Issues

| # | Source | Severity | Description | Location | Fixable | Suggestion |
|---|---|---|---|---|---|---|
| 1 | standards | warning | `/slug?query` link differs between Python and TS | `src/backend/app/email/infrastructure/organizations_acl.py:19` | yes | Cut the segment at `/`, `?` or `#`; add a `/acme?x=1` row to `links` |
| 2 | standards | warning | Subdomain logout → apex `/login` untested | `src/frontend/src/auth/AuthContext.tsx:176-182` | yes | One test with a provided `publicHost` on a subdomain |
| 3 | plan_completion | warning | Banner and address card placement differs from the mockup | `features/organization-public/OrganizationOwnerPage.tsx` (beforePage slot) | partly | Accept, or add a slot between the header and the content |
| 4 | standards | warning | `navigationGuard.ts` uses raw pathnames, not internal paths | `src/frontend/src/routing/navigationGuard.ts:73,96` | yes | Apply `internalPathname` before a guard is used on subdomain pages |
| 5 | documentation | info | `rendering.py` docstring omits `link_url` | `src/backend/app/email/rendering.py:~56` | yes | Mention `link_url` |
| 6 | documentation | info | `link_url` is never `None` (spec §I.31 wording) | `src/backend/app/email/sending.py:408-413` | yes | Equivalent behaviour; adjust the spec wording or leave as is |
| 7 | plan_completion | info | Pre-existing stale backend migration test fails | `tests/test_terms_circle_occurs_on_index_migration.py` | yes | Outside this feature |
| 8 | documentation | info | `.gitattributes` `*.sh eol=lf` suggested for `40-public-host.sh` but not added | repo root | yes | Add it, so a Windows checkout cannot break the entrypoint with CRLF |

Issue counts: critical 0, warning 4, info 4.
