# Production Readiness Report

**Date**: 2026-12-07
**Path**: working tree of `feature/group-scenes`, scoped to the organizer-identity-display change set (71 files, no Alembic revision)
**Target**: production
**Status**: Ready (with concerns)

## TL;DR

- **Recommendation: GO.** The change touches only read paths and display names, plus one extra read on the PERSONAL take/propose write paths. It adds no schema migration, no config and no new dependency, so an image-only rollback of backend or web is safe in either order.
- **Deploy order: backend first, then web.** Both mixed states degrade gracefully, with no 500s and no redirect loops:
  - **Old web against the new backend**: party URLs show the Organization name and own-only dates without redirecting. An Organization owner with nothing listed now gets an empty items page instead of a 404.
  - **New web against the old backend**: the profile redirect works, because `organization` and `is_me` already existed. The items, meetings and groups redirects never fire, because `owner.slug` stays null. Party group pages 404, which is how they behaved before.
- **Shared cache**: the repo's nginx has no `proxy_cache`, so `s-maxage=60` only matters if a CDN or caching proxy sits in front. The code has no "suspend Organization" or delete operation, and the slug cannot be changed (only `name` is PATCHable). So a cached redirect can never point at a dead slug; the worst case is a name that lags by up to 60 s.
- **Tests**: 0 regressions. Backend 2325/2326 and frontend 2561/2587 pass; every failure is on the known baseline list.

## Key Decisions

- I treated platform-level checklist items (Sentry-style error tracking, metrics, global rate limiting, HTTPS/HSTS) as **out of scope** for this change set. This change neither adds nor removes any of them, so they are not blockers here. Where they matter for the new routes, they are listed as concerns.
- I judged rollback safety only from the code: `git status` shows no `alembic/versions` change. Response schemas keep their exact key sets; only `owner` values and name strings change.
- I used the repo's `src/frontend/nginx.conf` as the proxy truth. Whether anything fronts it (a CDN or TLS proxy) is unknown, and earlier runbooks leave that open too (architecture.md, search deploy step 6 and e-mail runbook step 1).
- No secret values were read or printed. No env, `.env` or container inspection was done.

## Open Questions / Risks

1. **Is there a CDN or caching proxy in front of nginx?**
   - If not, `s-maxage=60` does nothing. Browsers get `max-age=0` and the routes send no ETag, so they refetch every time.
   - If so, then for up to 60 s after someone founds an Organization:
     - anonymous visitors to `/<party-id>/items|meetings|groups|group/<gid>/terms` still get the person version (no redirect);
     - `/<org-slug>/…` reads may serve the old name for up to 60 s after a rename.
   - This is accepted in the spec.
2. **No Organization "suspend" or delete path exists today** (no `valid_to` writer, no DELETE route in `app/organizations/router.py`). If one is added later, cached party responses (≤60 s, CDN only) and every open tab's TanStack cache could redirect visitors to a slug that 404s. That future work should drop the cache or accept the risk explicitly.
3. **Both new PUBLIC routes are not rate-limited.** nginx's `/api/` location carries no `limit_req`; only `/api/public/search` and `/api/categories` do. This matches the existing party routes (pre-existing pattern), but each new read costs about 4–6 statements.
4. **`get_own_organization` uses `scalar_one_or_none()` on the OWNER membership.** A party holding two active OWNER memberships would raise `MultipleResultsFound`, a 500, on every party read touched here. This is pre-existing (already used by `owner_items.owner_summary`), but its reach grows to party items, meetings, groups and the PERSONAL take/propose. I found no DB uniqueness for "one active OWNER per party" during this review; worth confirming.
5. **SEO and crawlers**: the redirect is client-side only, so a crawler indexing `/<party-id>` sees the skeleton (accepted, out of scope).

## Executive Summary

- **Recommendation**: GO
- **Overall Readiness**: 90 %
- **Deployment Risk**: Low
- **Blockers**: 0, **Concerns**: 4, **Recommendations**: 4

## Category Breakdown

| Category | Score | Status | Notes |
|---|---|---|---|
| Configuration | 100 % | Pass | No new env vars, flags or settings. No hardcoded hosts. |
| Monitoring | 80 % | Pass with concerns | No new logging, which is right for read paths. Errors go through the central handlers (404 `EntityNotFoundException`, 400 for a malformed UUID). No metrics or error tracking at platform level (pre-existing). |
| Resilience | 90 % | Pass | The `KeyError` → 500 risk on browse/mine listings is removed (a lister without a profile is now skipped). The messaging `PartyLabel` dict is built over every requested id, so the lookup is KeyError-safe. The redirects cannot loop, because only party-id URLs redirect. |
| Performance | 90 % | Pass | Constant statement counts, pinned by relative `count_queries` tests. Browse/mine lister names go from 1+N statements to 2 (an improvement). PERSONAL take/propose costs ≤ +2 unlocked reads. |
| Security | 85 % | Pass with concerns | The new routes expose only PUBLIC, non-deleted groups, behind `_account_profile` (same disclosure as the existing profile and meetings routes). They are not personalised, so plain `PUBLIC_CACHE_CONTROL` without `Vary` is correct. No new matrix row is needed (`GET ^/api/public/.*$`). No rate limit (see Concerns). |
| Deployment | 95 % | Pass | No migration, and image-only rollback is safe. Both mixed-version states are graceful. Backend before web is recommended. |

## Detailed Findings

### Deploy order and version skew

| State | Behaviour | Risk |
|---|---|---|
| New backend + old web | Party items, meetings and groups return an Organization-first `owner` (slug set). The old web renders it in place without redirecting. Organization URLs show own-only dates. An Organization owner with zero listings gets 200 (empty) instead of 404. The old web's party group pages still call `/public/organizations/<party-id>/groups` → 404, as before. Name spots N1–N5 change immediately; they are backend-only and need no frontend change. | Low, cosmetic |
| Old backend + new web | `/<party-id>` redirects visitors, using the existing `organization` and `is_me` fields. The other redirects never fire (`owner.slug` is always null). `/api/public/parties/{id}/groups[/…]` → 404 → the neutral not-found copy (R9). | Low |
| Recommended | Backend first, then web. nginx is unchanged, so no nginx image rebuild is needed for this task. | — |

### Shared-cache and client-cache effects

- `/parties/{id}/items` and `/parties/{id}` keep `set_personalised_cache_headers`: `private, no-store` for a principal; for anonymous viewers `public, max-age=0, s-maxage=60` + `Vary: Authorization, Cookie`.
- `/parties/{id}/meetings` and the two new group routes send `PUBLIC_CACHE_CONTROL` with no `Vary`. This is correct, because the Organization-first `owner` does not depend on the viewer.
- nginx (`src/frontend/nginx.conf`) only proxies `/api/` to `backend:8080`: it has no `proxy_cache` and no `limit_req` on `/api/`. So the 60 s window exists only behind an external CDN (Open Question 1).
- Headers are written only on success, so 404s are never shared-cached with `s-maxage`.

### Rollback

- Image-only rollback of either image is safe: there is no schema change and no persisted data change. Notification texts already stored stay as they are (I7).
- Rollback order does not matter for correctness. Rolling the web back first restores the old UI. Rolling the backend back alone leaves the new web with 404 party group pages and no items, meetings or groups redirects, which is still graceful.

### Error handling and logging

- 404 paths: unknown party / no account profile (`_account_profile`), a group that is not one of the party's PUBLIC groups, and an empty party items page for a person without an Organization. A malformed `group_id` or `party_id` gives a 400 (FastAPI UUID validation, which the project maps to 400).
- `party_owner_summary` and `load_personal_context` add plain reads with no locks. The PERSONAL take/propose write paths already run inside `mapped_transaction_conflicts`, so the added read does not change their lock order.
- No new log lines; none needed. No sensitive data is logged.

## Blockers (Must Fix)

None.

## Concerns (Should Fix)

1. **No rate limit on the new PUBLIC routes** (`src/frontend/nginx.conf`, `location /api/`).
   - This matches the existing party routes. Consider extending the `public_reads` zone to `^/api/public/(parties|organizers|organizations)/` later.
   - severity: warning, fixable: true
2. **Shared-cache window behind an unknown CDN** (deployment topology).
   - Confirm whether a CDN or caching proxy fronts nginx. If one does, accept the ≤60 s founding lag and rename lag, or purge on founding.
   - severity: warning, fixable: false
3. **`get_own_organization` → `scalar_one_or_none()`** (`app/organizations/service.py:97-107`).
   - The blast radius is wider now: party reads and the PERSONAL take/propose 500 if a party ever has two active OWNER memberships.
   - Confirm DB-level uniqueness, or rely on the create path's guard.
   - severity: warning, fixable: false (data-model decision)
4. **Platform monitoring** (pre-existing, not introduced here).
   - No error tracker or metrics, so a regression in the name spots or redirects would surface only through user reports.
   - severity: info, fixable: false

## Recommendations (Nice to Have)

- If an Organization suspend or delete path is ever added, revisit the party-read `owner.slug` redirect signal and the cache window (Open Question 2).
- Add a short deploy note to `architecture.md`: "backend before web, image-only rollback safe, no migration". This keeps the runbook style consistent with the other entries.
- Consider a server-side redirect, or at least `<link rel="canonical">`, for `/<party-id>` → `/<org-slug>` in a later SEO task.
- Clear the stale baseline test failures (1 backend, 26 frontend), so future regressions in those files are not hidden.

## Next Steps

1. Deploy the backend image, smoke-check:
   - `GET /api/public/parties/<id>/groups` and `/groups/<gid>/terms`: 200 for a person, 404 for an Organization's own party;
   - `/parties/<id>/items` for an Organization owner: 200 with `owner.slug` set.
2. Deploy the web image, then check the redirects in a browser for `/<party-id>`, `/items`, `/meetings`, `/groups` and `/group/<gid>/terms`, with `?query` kept. The owner must stay on `/<party-id>`.
3. Answer Open Questions 1 and 3 before the next change that writes Organization ownership.

## Structured Result

```yaml
status: "with_concerns"
recommendation: "GO"
report_path: "C:\\Users\\karas\\Desktop\\swaptime\\group-thing-app\\.maister\\tasks\\development\\2026-12-07-organizer-identity-display\\verification\\production-readiness-report.md"
overall_readiness: 90
deployment_risk: "low"
categories:
  configuration: { score: 100, status: "pass" }
  monitoring: { score: 80, status: "pass_with_concerns" }
  resilience: { score: 90, status: "pass" }
  performance: { score: 90, status: "pass" }
  security: { score: 85, status: "pass_with_concerns" }
  deployment: { score: 95, status: "pass" }
issues:
  - source: "production_readiness"
    severity: "warning"
    category: "security"
    description: "New PUBLIC party group routes have no nginx rate limit (pre-existing pattern for /api/public/parties)"
    location: "src/frontend/nginx.conf (location /api/)"
    fixable: true
    suggestion: "Apply the public_reads limit_req zone to /api/public/(parties|organizers|organizations)/"
  - source: "production_readiness"
    severity: "warning"
    category: "deployment"
    description: "s-maxage=60 window (founding/rename lag) applies only if a CDN fronts nginx; topology unconfirmed"
    location: "app/core/cache_headers.py, deployment topology"
    fixable: false
    suggestion: "Confirm CDN presence; accept the 60 s lag or purge on Organization founding"
  - source: "production_readiness"
    severity: "warning"
    category: "resilience"
    description: "get_own_organization uses scalar_one_or_none; two active OWNER memberships would 500 the party reads and PERSONAL take/propose"
    location: "src/backend/app/organizations/service.py:97-107"
    fixable: false
    suggestion: "Confirm DB-level uniqueness of the active OWNER membership per party"
  - source: "production_readiness"
    severity: "info"
    category: "monitoring"
    description: "No error tracking/metrics at platform level (pre-existing)"
    location: "platform"
    fixable: false
    suggestion: "Out of scope for this task"
issue_counts:
  critical: 0
  warning: 3
  info: 1
```
