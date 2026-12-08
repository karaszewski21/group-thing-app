# Scope Clarifications (Phase 2)

## TL;DR
Every gap-analysis recommendation was taken. New public reads cover a person's groups and group terms. The party items, meetings and groups endpoints return the Organization as owner, which triggers a redirect for every viewer. Redirects run on the client. Guest links reach the Organization through those redirects. Chat sender names, the owner's own nearest date and already-stored messages stay as they are.

## Key Decisions
- **C1, a person's groups pages:** new public endpoints `GET /api/public/parties/{id}/groups` and `.../groups/{gid}/terms` in `app/pages`, with person variants of both pages. A person with an Organization gets redirected; a person without one gets working pages.
- **I1, the redirect signal:** party URLs return the Organization as owner (`owner_summary` style), so a non-null `owner.slug` on a party URL means redirect. This costs one constant statement, and the check runs before the "nothing listed" 404.
- **I2, who is redirected on items, meetings and groups:** everyone, the owner included. No viewer data is needed, so the cache headers stay as they are. On `/<party-id>` itself the owner keeps the editor (decided in Phase 1).
- **I3, where the redirect happens:** on the client, as a `{kind:"redirect"}` view state rendered with `<Navigate replace>` (the `itemPageViewState` pattern).
- **I4, a guest's links on term and event pages:** they stay `/<party-id>/…` and reach the Organization through the redirects. Participant payloads do not change.
- **I5, chat sender names:** they stay the person's profile name. Only `counterpart_name` becomes the Organization when the counterpart is the item owner.
- **I6, the owner's own profile nearest date:** unchanged.
- **I7, stored "ustal szczegóły z …" messages:** existing ones are left alone; only new ones use the Organization name.

## Open Questions / Risks
- A `GroupsView` terms link to a PRIVATE group still 404s. This gap exists today and is not addressed here.
- After the redirect, a person's attended dates are no longer public anywhere.
