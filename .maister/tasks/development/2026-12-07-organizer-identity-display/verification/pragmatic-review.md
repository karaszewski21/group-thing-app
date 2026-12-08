# Pragmatic Review: Organizer identity display

## TL;DR
**Status: ✅ Appropriate.** The task adds two public reads, five client redirects and five Organization-first name spots. It does this with about 790 backend and ~600 frontend changed lines. It adds no new module, ACL, hook, view-state module or schema. Each abstraction it does add is small and earns its place:
- `PartyRef` and `PartyLabel` replace a `str` return, so one batched lookup can carry two values.
- The owner-keyed builders `_owner_groups` and `_owner_group_terms` remove what would otherwise be two copies of the group reads.
- The `OwnerRef` hooks reuse a pattern that `useOwnerItems` and `useOwnerMeetings` already set.

Severity counts: **0 Critical, 0 High, 2 Medium, 5 Low.** No change blocks release. Every finding is a small consistency or tidy-up item that takes minutes to fix.

## Key Decisions
- **The project is at early production scale** (single VPS, real users, strict module boundaries, statement-budget tests). At that scale the task's structure fits. Splitting work into thin entry points over shared builders is the house style, and the ACL types exist because the boundary tests require them.
- **`PartyRef` / `PartyLabel` are justified, but they are two names for one shape.** They have to stay separate types, because `app.groups` and `app.messaging` each own their `organizations_acl`. Their spelling should still match: today one is a frozen dataclass with `prefix` and the other a NamedTuple with `slug`, and `list_party_slugs` now returns labels, not slugs (Medium M1).
- **The group terms code now has three ways to say "Organization name, else profile name":**
  - `swap_offers.party_public_refs`
  - `term_item_listings._organization_names`
  - an inline `get_own_organization` in `reservation_context`

  The ACL boundary explains why messaging and pages each have their own copy. It does not explain three copies inside the groups package (Medium M2).
- **The frontend should stay as it is.** The `isPartyId` → `{X}Page` / `Organization{X}` / `{X}Content` triple now appears in four pages (items, meetings, groups, group terms). The skeleton + `<Navigate replace>` redirect case appears in five. Each copy is 5–10 lines, and a generic "owner page shell" would be harder to read than the copies. They should only be unified if a fifth owner sub-page arrives.
- **Tests are proportionate.** There are 9 backend tests in `test_party_groups.py` (inside the 2–8-per-feature norm plus one gap fill) and one new table-tested view-state file. No speculative tests.

## Open Questions / Risks
- **The rule is now copied about 10 times.** "Organization name, else profile name" is written by hand in `public_view` (2), `reservation_context`, `party_owner_summary`, `owner_items.owner_summary`, the term listings (2 paths), `swap_offers`, `my_reservations`, `conversations` and `inbox`. If the rule changes (for example, a suspended Organization showing "(zawieszona)"), every one of these has to change too. The question is whether this deserves a line in `architecture.md` listing the spots, or a standards note, so the next change finds them all. The spec's N1–N5 table is the only index today.
- **`organization_page._party_owner` calls the private `owner_pages._account_profile`.** The spec accepted this, but it crosses an underscore boundary between sibling modules (Low L1).
- **`/parties/{id}/groups` builds the whole page only to redirect an Organization owner.** This is accepted in the spec. The waste has a constant size and is not a problem at this scale.

---

## 1. Complexity Assessment

| Indicator | Value |
|---|---|
| Project scale | Early production (single VPS, public users, strict module-boundary + statement-count guards) |
| New backend modules / ACLs / tables | 0 / 0 / 0 |
| New backend routes | 2 (thin, mirror existing party routes) |
| New backend types | 2 (`PartyRef`, `PartyLabel`), both 2-field value holders |
| New backend functions | `party_owner_summary`, `party_public_refs` (rename+extend), `_organization_names`, `_owner_groups`, `_owner_group_terms`, `_organization_owner`, `_party_owner`, `get_party_groups`, `get_party_group_terms` |
| New frontend modules | 0 (only `getPartyGroups`/`getPartyGroupTerms` API fns) |
| New view-state kinds | `redirect` in 5 existing view states |
| Complexity rating | **Low–Medium**, proportional to a cross-cutting display rule touching 5 bounded contexts' read paths |

Fit: appropriate. The task changed many files because the rule shows up on many reads. Each change follows the local pattern and adds no new layer.

## 2. Key Issues Found

### Medium

**M1. Two ACL value types for one concept, named differently, and a function name that no longer fits**
- Evidence:
  - `src/backend/app/groups/application/swap_offers.py:32-37`: `@dataclass(frozen=True) class PartyRef: prefix: str; organization_name: str | None`
  - `src/backend/app/messaging/infrastructure/organizations_acl.py:19-21`: `class PartyLabel(NamedTuple): slug: str; organization_name: str | None`
  - `messaging/infrastructure/organizations_acl.py:24`: `list_party_slugs(...) -> dict[uuid.UUID, PartyLabel]`. The function keeps its old name although it now returns labels (kept on purpose, according to the G4 work-log note).
- Problem: the values are the same (`derive_party_slug` + Organization name) but use two container kinds and two field names (`prefix` vs `slug`). A reader moving between the two contexts has to map one onto the other. `list_party_slugs` returning `PartyLabel` misleads the reader at both call sites (`conversations.py:214`, `inbox.py:89`).
- Why the types themselves are fine: the boundary rule forbids sharing one type across `groups` and `messaging` ACLs, so keeping two types is right.
- Recommendation: rename `list_party_slugs` → `list_party_labels` (2 callers plus their tests), and use one field name (`prefix` in both, which matches `derive_party_slug`'s meaning). The container choice does not matter much, but one choice for both would be cleaner.
- Effort: ~10 min.

**M2. Three ways to write the same name rule inside `app.groups`**
- Evidence:
  - `groups/application/swap_offers.py:41-53` `party_public_refs` (batched: prefix + Organization name)
  - `groups/application/term_item_listings.py:598-602` `_organization_names` (batched: Organization name only, a strict subset of the above)
  - `groups/application/reservation_context.py:287-291` inline `organizations_acl.get_own_organization` + ternary
- Problem: within one bounded context, the batched helper already exists (`party_public_refs`, used by `my_reservations` and `swap_offers`), yet `term_item_listings` adds a second batched helper doing a subset of it. A third copy of "Organization name, else profile name" sits in `reservation_context`.
- Recommendation: either have `term_item_listings` call `party_public_refs` and read `.organization_name` (the unused prefix derivation is pure Python and costs no extra statement), or move `_organization_names` into `swap_offers.py` beside `party_public_refs` so the groups name rule lives in one module. Before/after for the term listings:
  ```python
  # before
  organization_names = await _organization_names(db, {row.owner_party_id for row in rows})
  ... organization_names.get(row.owner_party_id, names.party_names[row.owner_party_id])
  # after
  refs = await party_public_refs(db, {row.owner_party_id for row in rows})
  ... refs[row.owner_party_id].organization_name or names.party_names[row.owner_party_id]
  ```
- Impact: −7 LOC and one fewer helper. Statement counts are unchanged.
- Effort: ~15 min plus re-running `test_term_item_listings.py`, `test_public_term.py` and `test_reserved_listings.py`.

### Low

**L1. A private function used from a sibling module**
- `src/backend/app/pages/application/organization_page.py:232`: `owner_pages._account_profile(db, party_id)`.
- The spec planned this handoff, and `owner_pages` already exposes `party_owner_summary`. It would be simpler to make `_account_profile` public (`account_profile`), or to add `owner_pages.party_owner(db, party_id)` returning the summary and use it from both modules. `get_party_owner_meetings` (`owner_pages.py:418-419`) runs the same two lines.
- Effort: 5 min.

**L2. The Organization owner summary is built in two modules**
- `organization_page.py:224-228` `_organization_owner` builds `OwnerSummaryResponse(party_id=…, display_name=organization.name, slug=organization.slug)`. `owner_pages.py` builds the same thing inline in `get_organization_owner_items`, `get_organization_owner_meetings` and now in `party_owner_summary`, which makes four constructions of the same object.
- Recommendation: one `owner_pages.organization_summary(organization, party_id)` helper. The duplication was already there before this task; the task added two more copies.
- Effort: 10 min.

**L3. Redirect targets are built in two ways**
- `ownerItemsViewState.ts:52` and `ownerMeetingsViewState.ts:57` use template strings (`` `/${slug}/items${search}` ``), while the group view states use `organizationGroupsPath(slug)` / `groupTermsPath(slug, groupId)` from `routing/paths.ts`. The profile view state uses `` `/${slug}${search}` ``.
- This is not a bug, but the redirects could all use path helpers, adding `ownerItemsPath` / `ownerMeetingsPath` if they don't exist. Either way the result is the same. Optional.

**L4. `load_personal_context` reads the profile even when an Organization replaces the name**
- `reservation_context.py:287-291`: `get_profile_by_party` always runs, then `get_own_organization`. The profile read doubles as the existing 404 guard, so keeping it is defensible. The spec says this path costs at most +2 statements. Only a comment would help here, and even that is optional.

**L5. `PartyRef` comments are placed on fields, not in a docstring**
- `swap_offers.py:33-36` puts `#` comments on the fields, while the rest of the module uses docstrings. This is a matter of style only. Ignore it unless M1 is being fixed anyway.

## 3. Developer Experience
- **Positive:**
  - Each name spot changes one or two lines at the point where the response is built. The rule is easy to find from the response field.
  - The `redirect` kind lives in the pure `resolve…View()` functions and is table-tested, as `components.md` asks.
  - Query keys keep their prefixes (`[ORGANIZATION_GROUPS_KEY, owner]`), so `invalidateSceneQueries` and the retry resets still match.
- **Friction:**
  - M1's `list_party_slugs` → `PartyLabel` mismatch.
  - The scattered name rule (see Open Questions). A developer changing how Organization names display has to grep for `organization_name or`, `organization.name if organization`, `organization_names.get(` and `.organization_name is not None`, which are four different spellings.

## 4. Requirements Alignment
- R1–R9 are all present, with no extra features.
- The spec required the two group entry points to be thin wrappers. They are one line each, over shared builders.
- The spec asked for "no new response fields, exact key sets unchanged". This holds: `OrganizationGroupsResponse` and `OrganizationGroupTermsResponse` are reused, not copied into party-specific types. This is the most important anti-over-engineering choice in the task, and it was made correctly.
- There is no future-proofing such as feature flags, configurable rules or cached Organization names. The live lookup matches the spec's "nothing cached" decision.
- `public_view.py` changes are earlier uncommitted work that the plan explicitly keeps (plan line 12). They are consistent with the rule and were not counted against this task.

## 5. Context Consistency
- No dead code: `person_summary` is still used (profile + `party_owner_summary` fallback). The removed per-lister loop in `_resolve_lister_display_names` left no orphan helper. `get_profile_by_party` is still imported and used in `term_item_listings.py` elsewhere (not re-verified in full; ruff reported no unused imports).
- Two consistency issues: the name rule is written in several different ways (M2, Open Questions), and the two ACL types are spelled differently (M1).
- Error handling stays consistent: the profile-less lister is skipped on both listing paths (`term_item_listings.py:637` mirrors `:818`), so the read can never raise a `KeyError`.

## 6. Recommended Simplifications (Top 3)
1. **M2: one batched name helper in groups.** `term_item_listings` should use `party_public_refs` (or move `_organization_names` next to it). Saves about 7 LOC and one helper, and makes "Organization-first" one function in the groups package. ~15 min.
2. **M1: rename `list_party_slugs` → `list_party_labels` and use the same field name in `PartyLabel` and `PartyRef`.** The two ACLs then read alike. ~10 min.
3. **L1 + L2: put the pages owner helpers in one place.** In `owner_pages`, add a public `party_owner(db, party_id)` (profile + Organization-first summary) and an `organization_summary(...)` helper, then use them from `organization_page` and the four inline constructions. Removes the private-access call and about 12 LOC of repeated constructor calls. ~15 min.

## 7. Summary Statistics

| Metric | Current | After top-3 |
|---|---|---|
| Groups-internal Org-name helpers | 2 batched + 1 inline | 1 batched + 1 inline |
| `OwnerSummaryResponse(… organization.name …)` constructions in `app/pages` | 4 | 1 |
| Cross-module private calls added | 1 | 0 |
| Differently spelled ACL value types for "prefix + Org name" | 2 (dataclass/`prefix`, NamedTuple/`slug`) | 2, consistently named |
| New dependencies / infrastructure | 0 | 0 |
| LOC reduction | — | ~20 |

## 8. Conclusion
The task's size matches the problem, and it avoided the over-engineering it could easily have fallen into:
- no new party-specific response types
- no shared cross-context "display name service"
- no server-side redirect layer
- no cached Organization names

The abstractions the brief asked about each pay for themselves: `PartyRef`/`PartyLabel` (one statement, two values), the owner-keyed builders (one builder for org and party URLs) and the `OwnerRef` hooks (an existing pattern, reused). The remaining work is small cleanup of about 40 minutes in total (M1, M2, L1, L2), and none of it blocks release. As a standards note, the team could record the "Organization name, else profile name" display rule and its spot list in `architecture.md`, so later changes to it find every place it is applied.
