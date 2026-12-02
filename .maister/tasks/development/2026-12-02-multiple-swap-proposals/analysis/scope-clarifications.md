# Scope Clarifications (Phase 2)

## TL;DR
Each person may have one pending proposal per item, enforced by the app and a unique partial index. Every proposal action uses one lock order and answers a conflict with a 409. This is a dev app: no legacy-data script, and the matcher markers are reset instead of backfilled. Non-owners see only the proposal count. A withdrawn proposal gets the new WITHDRAWN status and a SWAP_WITHDRAWN notification (bell + e-mail). The owner's item-page list shows each offered item's name, linked to its page, with Przyjmij/Odrzuć buttons. The "Wybierz" list in "Moje rzeczy" is removed.

## Key Decisions
- One PROPOSED proposal per (listing item, proposer). Enforced by an app guard plus a unique partial index `(listing_item_id, proposer_party_id) WHERE status='PROPOSED'` in migration 0121. To change an offer, withdraw it and propose again.
- One lock order on propose, accept, reject, withdraw and auto-reject: event FOR SHARE → item → listing preference FOR UPDATE → proposals ORDER BY id. State is re-checked under the lock, and every path runs inside `mapped_transaction_conflicts` (409, never 500).
- Legacy orphan proposals: none handled. The user said: "to jest apka dev mozna wywalić i od nowa". No pre-deploy guard count, no script, no take-side backstop.
- Public label: everyone sees only the count ("N propozycji zamiany"). Only the owner sees proposer names. A proposer also sees "Twoja propozycja".
- Withdraw status: a new `WITHDRAWN` value (no DB migration: string-backed enum, no CHECK).
- Withdraw notification: a new `SWAP_WITHDRAWN` kind for the owner, shown in the bell AND sent by e-mail (user chose "Dzwonek + mail").
- E-mail volume: unchanged, one mail per event. Existing caps and quiet hours apply.
- Offering an item that has its own pending proposals: refused with a Polish 409.
- Expiry of PROPOSED proposals after the term or event starts: out of scope, a follow-up.
- Matcher: 0121 recreates `matchable_listings` without the PROPOSED filter and drops the swap_proposals term from `changed_at`. Pending items are NOT backfilled. The user said: "mozesz zrobić reset matcher i zaczą od nowa", so the dev reset of matcher markers/matches replaces the bump.
- "Masz N propozycji" count: a `pending_proposals` field in the "Moje rzeczy" list response. The per-item fetch is removed.
- The old "Wybierz" list in the "Moje rzeczy" settings sheet is removed. The tile links to the owner's item page. The proposals endpoint stays for the item page, with its N+1 fixed.
- Item-page owner list entry: the offered item's name, linked to its item page so the owner can view photos and description, plus two buttons, Przyjmij and Odrzuć. No inline photo. The user said: "lista - nazwa rzeczy - podlinkowany do danej rzeczy, oraz 2 przycski przyjmj/odrzuć".
- API shape: new fields `pending_proposals: int` and `proposed_by_me: bool`. `reserved_by` is set only for real reservations.

## Open Questions / Risks
- After this change the public response shapes differ. Deploy the backend before web.
- Dev-only reset of matcher state and of any orphan proposals. Do not reuse this approach for production without a runbook.
