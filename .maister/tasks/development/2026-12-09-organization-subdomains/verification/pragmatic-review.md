# Pragmatic Review: Organization subdomains

## TL;DR
**Status: Appropriate.** No Critical or High findings. The feature is one of the few that has to touch every layer (DNS/TLS, nginx, Next proxy, routing facade, session cookie, metadata, e-mail links), and the implementation keeps that spread small:
- one pure module (`routing/subdomains.ts`, 268 LOC, about 85 of them the reserved list);
- one pure `resolveProxy` branch (+~70 LOC);
- translation at the facade's output only;
- one runtime variable;
- one 117-line entrypoint script.

The `publicHostServer`/`publicHostStore`/`publicHostContext` trio is 50 LOC, and each file has a reason to be separate: `server-only`, code outside React, and React. What is left is small: redundant fields and guards, a dead template fallback, a little back-compat in `session.ts` that this demo doesn't need, and belt-and-braces canonical metadata. Together they come to about 60–90 LOC across about 15 files, all optional. One real divergence between the two copies of the URL rule (Python vs TS, `?` handling) is listed under Context Consistency.

Finding counts: Critical 0, High 0, Medium 2, Low 7.

## Key Decisions
- **Verdict basis: requirement-driven, not speculative.** Every larger part maps to a numbered requirement or a user decision: TLS in nginx, canonical/`og:url`, the founding hint, the welcome banner, the address card, the one-shot params, cookie-wins, and the `/oauth2`, `/.well-known` and `/plugins` redirects (`analysis/requirements.md` items 6–13, `scope-clarifications.md`). The review therefore flags only what goes beyond those, or what duplicates another mechanism.
- **Two copies of the subdomain rule (TS + Python) are accepted.** The backend needs it for e-mail links with no DB lookup. The shared `tests/data/subdomain_cases.json` table and the `SUBDOMAIN_RESERVED_LABELS` parity test are the cheapest way to keep them aligned. A codegen step would cost more than it saves.
- **The `nginx/40-public-host.sh` generator is justified.** The official image's envsubst templates can't leave out the 443 server or switch the map off when the variable is empty. A small allowlisting shell script is the simplest thing that works.
- **`publicHostStore` and `PublicHostContext` both exist on purpose.** `session.ts` and `api/client.ts` are not React. The server must not keep per-request host state in a module, so a browser-only store written during `Providers` render is the minimal bridge.

## Open Questions / Risks
- **Python/TS divergence (correctness, not complexity).** `organizations_acl.public_link_url("/acme?x=1")` stays on the apex (it splits only at `/`), while TS `publicUrl` gives `https://acme.gooo.pl/?x=1`. Already noted by the group 12 test review. A one-line fix: cut the segment at `/`, `?` and `#`.
- **`navigationGuard.ts` still reads the raw pathname** (work-log, group 6 follow-up). This is harmless today because guarded pages (scene editor, forms) are apex-only. It becomes a bug as soon as a guarded page is served on a subdomain.
- **Should the canonical tags stay?** (M1) This is a product/SEO call for the user. The code is correct either way.

---

## 1. Complexity Assessment

| Aspect | Value |
|---|---|
| Project scale | Demo / early stage, no real data, no back-compat required (memory: "Demo code, no back-compat") |
| Problem scale | Inherently cross-cutting: host-based routing + shared session + DNS/TLS + e-mail links |
| Diff size | 77 tracked files, +1773/−322 LOC, plus 19 new files (about 650 production LOC, about 970 changed test LOC and about 790 new test LOC) |
| Core modules | `subdomains.ts` 268, `proxy.ts` 145 (+~70), `session.ts` 144 (+~45), `navigation.tsx` +~35, nginx script 117 + `locations.conf` 122 (moved, not new), `slugs.py` +~120, `organizations_acl.py` 23 |
| Abstraction layers | None added beyond one leaf module, one hook (`usePublicUrl`), one context and one store |
| Assessment | **Medium complexity, proportional to the problem** |

Patterns used: pure decision functions (`resolveProxy`, `resolveHref`, `publicUrl`, `resolve*View`), table-driven tests and a parity test. No factories, strategies, registries or new infrastructure. These match the project's existing conventions (`resolve…View`, `resolveProxy`, the ACL per bounded context).

## 2. Key Issues Found

### Medium

**M1. Canonical metadata on 8 pages repeats what the 301 already guarantees**
- Evidence: `generateMetadata` was added or extended in `app/(public)/[slug]/{page, groups, items, meetings, group/[groupId]/terms, event/[eventId], group/[groupId]/term/[termId], product/[id]}/page.tsx`, plus `lib/publicMetadata.ts::withCanonical`. That is about 100 LOC with tests (`git diff --stat`: 152 insertions across those files and `pageMetadata.test.ts`). `product/[id]/page.tsx` makes an extra server read (`getPublicOrganizationOnServer(slug)`) only to decide the canonical. The four list pages gained a `generateMetadata` whose only output is the canonical.
- Problem: the proxy already makes the subdomain URL the only one that renders. Apex `/<slug>/…` answers 301, and slugs without a subdomain stay on the apex. So `canonical` always equals the served URL. `og:url` is equally redundant, because scrapers follow the 301. `metadataBase` only matters for relative OG image URLs.
- Impact: low runtime cost (the reads are memoised with the layout), but 8 route files and a test file to keep in sync whenever a public page is added.
- Recommendation: this was an explicit requirement (requirements.md item 8), so it is acceptable to keep. If the user agrees it is redundant, cut `withCanonical` down to `metadataBase` on the root/organization page, or remove it entirely.
  ```ts
  // before (items/page.tsx)
  export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { slug } = await params;
    const organization = await getPublicOrganizationOnServer(slug);
    return withCanonical({}, organization === null ? null : `/${slug}/items`, publicHostConfig());
  }
  // after: no generateMetadata on the list pages; the 301 is the canonicalisation
  ```
- Effort: about 30 min. Removes about 90 LOC and one server read on the product page.

**M2. `previewSlug` ports `slugify` to TS for a hint that says it isn't final**
- Evidence: `routing/subdomains.ts:241-268` (Polish table, NFKD, cap, `isUuidShaped`, `-2` rule), plus its rows in `subdomains.test.ts`. The hint copy itself says "(ostateczny adres nadamy po założeniu)".
- Problem: this is a second implementation of the backend slug algorithm, kept only for a pre-founding hint. The welcome banner and the address card already show the real address right after founding.
- Impact: about 30 LOC plus tests, and one more place to change whenever `slugify` changes. No parity test covers `previewSlug` against Python (only fixture rows).
- Recommendation: keep it, because the user designed it in the `screen:org-founded` mockup. If it drifts, replace it with a generic hint ("Twoja strona dostanie własny adres `<nazwa>.gooo.pl`") instead of adding parity machinery.
- Effort: about 20 min if ever removed.

### Low

**L1. `config.enabled && currentLabel !== null` repeated, though `currentLabel` is already `null` whenever the feature is off**
- Evidence: `auth/AuthContext.tsx` (logout), `api/client.ts` (401 branch) and `features/auth/AuthSheet.tsx` (`onSubdomain`). `internalPathname` (`subdomains.ts:198`) also checks `!publicHost.config.enabled`. `computeCurrentLabel` (`publicHostServer.ts:282`) already returns `null` when the feature is off.
- Recommendation: test `currentLabel !== null` alone, or add `isOnSubdomain(host)` next to `PublicHost`. This removes a redundant clause in 4 places. Effort: 10 min.

**L2. `cookieDomain` / `cookie_domain` always equals `hostname`; the backend `PublicHost.origin`, `cookie_domain` and `DISABLED_PUBLIC_HOST` are used only by tests**
- Evidence: `subdomains.ts:128,173`; `slugs.py` dataclass. The only production backend reader is `organizations_acl.py`, which uses `enabled`, `scheme`, `hostname` and `port`. In TS, `cookieDomain` is read once, in `session.ts:81`.
- Recommendation: drop `cookieDomain` and `cookie_domain` (use `hostname`) and the matching columns in `subdomain_cases.json`. In `public_link_url`, either use `origin` or drop it from the Python dataclass. Effort: 15 min, about 10 LOC and 9 fixture columns.

**L3. Dead fallback in the notification templates**
- Evidence: `notification.html.j2` / `.txt.j2`: `{% set cta_url = link_url or (base_url ~ "/") %}`. `_context` always sets `link_url = public_link_url(_app_path(...))`, which always returns a non-empty string (`_app_path` falls back to `"/"`).
- Recommendation: `{% set cta_url = link_url %}`. Effort: 2 min.

**L4. Back-compat cleanup of host-only cookies in a demo with no users**
- Evidence: `session.ts`: `readCookieTokens()`, the `tokens.length > 1` branch in `sharedCookieWinner()`, and `expireHostOnlyCookie()` inside `setSession`. Spec "Legacy host-only cookie (accepted)".
- Problem: this exists to handle cookies written before the deploy. With no real users, that case only arises on a developer machine that toggles `APP_PUBLIC_BASE_URL`.
- Recommendation: acceptable as is (about 15 LOC, tested), because it also covers the dev toggle between `localhost` and `lvh.me`. If simplified, `sharedCookieWinner` becomes `readCookieToken()`, and `clearSession` still expires both. Effort: 15 min. Optional.

**L5. Subdomain `/oauth2`, `/.well-known` and `/plugins` → apex redirects in nginx**
- Evidence: `40-public-host.sh:78-90` (second `map` plus a generated `subdomains.conf` with an `if`).
- Problem: nothing in the app ever links to these paths on a subdomain. The proxy already sends `/oauth2/authorize` (in `APEX_ONLY_SEGMENTS`) to the apex, so the nginx rule only covers hand-typed URLs.
- Recommendation: keep it (it was a requirement and gives the OAuth issuer one origin), but it could be one of the first things cut if the script needs to shrink. Effort: n/a.

**L6. Another clipboard helper**
- Evidence: `features/organization-public/useCopyAddress.ts` (new, not in the plan). `navigator.clipboard.writeText` with its own status state already lives in `ShareButton.tsx`, `GroupsView.tsx`, `JoinCodeCard.tsx`, `TermCards.tsx`, `EventWhenCard.tsx` and `TermBookingCard.tsx`.
- Problem: the duplication was already there before this task; this adds a 7th copy, though it is the first one written as a reusable hook.
- Recommendation: no change in this task. Suggest moving `useCopyAddress` to `src/hooks/` and adopting it in the other call sites later. Effort: 1 h (follow-up).

**L7. The compose default `FRONTEND_HTTPS_PORT=127.0.0.1:` is clever but opaque**
- Evidence: `docker-compose.yml`: `"${FRONTEND_HTTPS_PORT:-127.0.0.1:}:443"` publishes 443 on a random loopback port in dev.
- Problem: it works, but a reader has to stop to understand it, and `docker compose ps` shows a random port.
- Recommendation: optional. Keep it (it is commented) or move the 443 mapping to a `docker-compose.prod.yml` override. Effort: 10 min.

## 3. Developer Experience
- **Good:** with the variable empty, the feature is fully off and every layer behaves as before (`DISABLED_PUBLIC_HOST` default parameters keep the old `proxy.test.ts` calls valid). Dev with subdomains is one value, `http://lvh.me:5174`, with no `/etc/hosts` edits.
- **Good:** the nginx script logs one clear line about its decision (`subdomains on …`, `TLS on …`, or the reason it is off). The `Dockerfile` strips CRs for Windows checkouts, a real pitfall on this machine.
- **Good:** call sites keep using internal paths. Only the facade output translates them, so feature code didn't need to change.
- **Friction:** host `next dev` on 5173 needs the variable in `src/frontend/.env.local` separately from the root `.env` (documented in `.env.example`).
- **Friction:** `renderWithRoute` has no subdomain mode. Subdomain tests use a separate `renderOnHost` pattern (work-log, group 6). Fine for now.

## 4. Requirements Alignment
- Implementation matches the spec. The deviations are documented and justified:
  - the absolute redirect for `/terms` on a subdomain;
  - http-level zones staying in `nginx.conf` (an nginx constraint);
  - `real_ip` as a runbook note;
  - `useCopyAddress.ts` added outside the declared file list.
- No features beyond the requirements were found. No requirement inflation: TLS, canonical, hint, banner and card were all chosen by the user in the clarification and mockup phases.
- Canonical owner redirects (the `redirect` kinds in `eventViewState` and `termViewState`) are needed, not speculative. Without them, `acme.gooo.pl/event/<id of another org>` would render under the wrong Organization's host.

## 5. Context Consistency
- **Divergence:** Python `public_link_url` vs TS `publicUrl`/`resolveHref` on hrefs where `?` or `#` follows the slug (see Open Questions). The parity table doesn't cover link building, only the predicate and host parsing. Consider adding the `/acme?x=1` row to `subdomain_cases.json` and asserting it on both stacks.
- **Duplicated list:** `SUBDOMAIN_RESERVED_LABELS` is a hand-kept copy of the backend `RESERVED_SLUGS`, guarded by `reservedSlugs.test.ts`. Accepted.
- **Unused code:** nothing truly dead. The only production-unused items are the backend dataclass fields (`origin`, `cookie_domain`), `DISABLED_PUBLIC_HOST` (internal only) and the template fallback (L2, L3). The `hostnameOf` IPv6 bracket branch (`subdomains.ts:181-184`) can never lead to a match, since IP bases disable the feature, but it keeps comparisons correct for odd `Host` headers. Harmless.
- `ItemCreatedState` was removed when the one-shot params replaced it, which is good cleanup.
- Error-handling patterns are consistent: every cross-host move is a full load (`assignDocument`/`replaceDocument`), and every redirect origin comes from config, never from `request.url`.

## 6. Recommended Simplifications (top 3)

| # | Action | Before → After | Impact | Effort |
|---|---|---|---|---|
| 1 | Fix and pin the `?`/`#` split in `public_link_url` (correctness first) | `path[1:].partition("/")` → split the first segment at `/`, `?` or `#`; add one fixture row | Two stacks agree | 15 min |
| 2 | Drop redundant config fields and guards (L1, L2, L3) | `cookieDomain`/`cookie_domain`, unused backend `origin`, `config.enabled &&` before `currentLabel`, template `or` fallback → removed | About 25 LOC and 9 fixture columns fewer, simpler reading | 30 min |
| 3 | Decide on canonical metadata (M1) with the user | 8 `generateMetadata` + `withCanonical` + 1 extra product-page read → none, or `metadataBase` only | About 90 LOC and one server read fewer | 30 min |

## 7. Summary Statistics

| Metric | Current | After optional simplifications |
|---|---|---|
| Production LOC added (approx.) | ~650 new + ~600 net changed | −100 to −130 |
| Route files touched for metadata | 8 | 0–1 |
| `PublicHostConfig` fields | 6 | 5 |
| Places that compute "on a subdomain" | 4 | 1 helper |
| Server reads added on the product page | 1 (memoised) | 0 |
| New dependencies | 0 | 0 |
| New infrastructure | nginx entrypoint script, optional TLS server (required) | unchanged |

## 8. Conclusion
The feature is proportionate. It solves a cross-cutting problem with pure, table-tested functions and a single translation point, and it adds no frameworks or infrastructure beyond the TLS edge it needs. No action is required before merging. Recommended:
1. Fix the Python/TS `?` divergence (15 min).
2. Optionally apply the L1–L3 trims (30 min).
3. Ask the user whether the per-page canonical tags (M1) are worth keeping, given the 301.

Leave the rest (L4–L7, M2) as is, or log them as follow-ups. Total optional effort: about 1–1.5 h.
