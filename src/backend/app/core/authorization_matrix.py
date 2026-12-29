"""`AUTHORIZATION_MATRIX`/`resolve_requirement` reproduce spec.md's full
25-entry authorization matrix verbatim, in its exact evaluation order, as a
directly-testable reference: FastAPI has no native path-pattern
security-filter-chain equivalent to wire this table centrally the way Spring
does, so actual enforcement for rows 11-25 still happens per-route via
`require_any(...)` (each router declares the call matching its own row);
rows 1-10 (public) need no dependency at all — that's the FastAPI default.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal

# --- Full authorization matrix (spec.md, verbatim, evaluation order) -------

Requirement = Literal["PUBLIC", "AUTHENTICATED"] | tuple[str, ...]


@dataclass(frozen=True, slots=True)
class MatrixEntry:
    methods: frozenset[str] | None  # None = any method
    pattern: re.Pattern[str]
    requirement: Requirement


def _methods(*names: str) -> frozenset[str]:
    return frozenset(names)


# Raw (methods, path-regex, requirement) rows — spec.md's table verbatim,
# kept as plain strings/tuples here so each row fits on one line; compiled
# into `AUTHORIZATION_MATRIX` below.
_RawEntry = tuple[frozenset[str] | None, str, Requirement]

_RAW_MATRIX: tuple[_RawEntry, ...] = (
    (_methods("GET"), r"^/\.well-known/oauth-authorization-server$", "PUBLIC"),  # 1
    (_methods("POST"), r"^/oauth2/register$", "PUBLIC"),  # 2
    (_methods("POST"), r"^/oauth2/token$", "PUBLIC"),  # 3
    (_methods("POST"), r"^/oauth2/introspect$", "PUBLIC"),  # 4
    (_methods("GET"), r"^/api/oauth2/client-info$", "PUBLIC"),  # 5
    (_methods("POST"), r"^/api/auth/login$", "PUBLIC"),  # 6
    (_methods("GET"), r"^/api/health$", "PUBLIC"),  # 7
    (None, r"^/assets/.*$", "PUBLIC"),  # 8
    (None, r"^(/|/index\.html|/[^/]+\.js|/[^/]+\.css|/favicon\.ico)$", "PUBLIC"),  # 9
    # 10 - any path NOT starting with /api/. Spec.md's table literally says
    # method "any", but its own prose note says `/oauth2/authorize` (a POST,
    # non-/api/ path) is deliberately NOT public and needs authentication —
    # a literal "any method" reading of row 10 would swallow it here, before
    # ever reaching row 25, contradicting that note. Resolved as GET-only:
    # this rule covers browser navigation to non-API paths (page paths now
    # get a JSON 404 here; Next.js serves them), a GET concern; scoping it to GET
    # excludes `/oauth2/authorize` (POST) without needing to special-case
    # that path, and lets it correctly fall through to row 25.
    (_methods("GET"), r"^(?!/api/).*$", "PUBLIC"),
    # Every anonymous-friendly read lives under `/api/public/` (organizer and
    # party pages, the circle page and access, events, item details and
    # actions). A valid token may still personalise the response.
    (_methods("GET"), r"^/api/public/.*$", "PUBLIC"),
    (_methods("GET"), r"^/api/products(/.*)?$", ("READ", "mcp:read")),  # 11
    (_methods("GET"), r"^/api/plugins$", ("READ",)),  # 13
    (_methods("GET"), r"^/api/plugins/[^/]+$", ("READ",)),  # 14
    (_methods("GET"), r"^/api/plugins/[^/]+/objects(/.*)?$", ("READ",)),  # 15
    (_methods("GET"), r"^/api/plugins/[^/]+/products/[^/]+/data$", ("READ",)),  # 16
    # 17 — PATCH covers the shared description; the gallery uses POST/PUT/DELETE.
    (
        _methods("POST", "PUT", "PATCH", "DELETE"),
        r"^/api/products(/.*)?$",
        ("EDIT", "mcp:edit"),
    ),
    (_methods("PUT", "DELETE"), r"^/api/plugins/[^/]+/objects(/.*)?$", ("EDIT",)),  # 18
    (_methods("PUT", "DELETE"), r"^/api/plugins/[^/]+/products/[^/]+/data$", ("EDIT",)),  # 19
    # 20-22: ADMIN added as an additive alternative alongside PLUGIN_MANAGEMENT
    # (implementation plan Task Group 4 / spec.md Core Requirement #6) — a
    # principal with either permission reaches these 3 routes; no other
    # plugin route or behavior changes.
    (_methods("PUT"), r"^/api/plugins/[^/]+/manifest$", ("PLUGIN_MANAGEMENT", "ADMIN")),  # 20
    (_methods("PATCH"), r"^/api/plugins/[^/]+/enabled$", ("PLUGIN_MANAGEMENT", "ADMIN")),  # 21
    (_methods("DELETE"), r"^/api/plugins/[^/]+$", ("PLUGIN_MANAGEMENT", "ADMIN")),  # 22
    # Caller's own Term RSVPs (R10). Declared ahead of the public groups rows
    # and row 26's blanket `^/api/groups(/.*)?$` READ row so the literal
    # `mine/attendances` path matches here. Caller's party is derived from the
    # principal in the route — no ownership check beyond authentication + READ.
    (_methods("GET"), r"^/api/groups/mine/attendances$", ("READ", "mcp:read")),
    # Redeeming a PRIVATE Circle's join code needs only an account-backed
    # principal (`require_any()` on the route). Declared ahead of row 27's
    # blanket `POST ^/api/groups(/.*)?$` EDIT row, which would otherwise
    # swallow this path and demand EDIT.
    (_methods("POST"), r"^/api/groups/[^/]+/join-code/redeem$", "AUTHENTICATED"),
    # Fine-grained circle rename and soft delete — declared ahead of row 26's
    # blanket /api/groups READ row and after the /mine rows above,
    # so first-match evaluation reaches it. The active-organizer-or-ADMIN
    # checks live in `app.groups.service.update_group` / `soft_delete_group`;
    # the matrix only gates them to EDIT (an ADMIN login token carries EDIT).
    (_methods("PATCH", "DELETE"), r"^/api/groups/[^/]+$", ("EDIT", "mcp:edit")),
    # ADMIN-only Circle moderation list and restore — declared ahead of rows
    # 26-27's blanket /api/groups READ/EDIT rows so these paths don't fall
    # through to the weaker rules below.
    (_methods("GET"), r"^/api/groups/moderation$", ("ADMIN",)),
    (_methods("POST"), r"^/api/groups/[^/]+/restore$", ("ADMIN",)),
    # 92: the leaderless Circle create (`POST /api/groups`) is an uncapped
    # admin override like restore, so ADMIN-only; declared ahead of row 27,
    # and anchored, so `/api/groups/mine`, `/mine/new` and the other POST
    # sub-paths still reach their own rows or row 27.
    (_methods("POST"), r"^/api/groups$", ("ADMIN",)),  # 92
    # 70: the organizer's presence tick (app.groups `attendance_points`).
    # Rows 26-27 cover only GET/POST, so without it the PUT would fall to
    # the AUTHENTICATED catch-all; the organizer check lives in the service.
    (
        _methods("PUT"),
        r"^/api/groups/[^/]+/terms/[^/]+/attendees/[^/]+/presence$",
        ("EDIT", "mcp:edit"),
    ),  # 70
    # 71: the organizer's "opłacone" toggle (app.groups `attendance_points`),
    # declared before the blanket rows 26/27 like row 70; the organizer
    # check lives in the service.
    (
        _methods("PUT"),
        r"^/api/groups/[^/]+/terms/[^/]+/attendees/[^/]+/payment$",
        ("EDIT", "mcp:edit"),
    ),  # 71
    # 97: app.analytics - the organizer's group statistics, declared before
    # row 26's blanket READ row; for logged-in users only, so the OAuth
    # `mcp:read` scope is not accepted. The organizer check lives in the
    # service.
    (_methods("GET"), r"^/api/groups/[^/]+/stats$", ("READ",)),  # 97
    # 26-47: app.party / app.inventory — added beyond spec.md's original 25
    # rows for the Organizer/Circle/Family + Wypożyczalnia domain. Ownership
    # checks the matrix itself can't express (active organizer, own-family
    # guardian, reservation party, ...) are enforced in each vertical's
    # service.py — see standards/backend/security.md.
    (_methods("GET"), r"^/api/groups(/.*)?$", ("READ", "mcp:read")),  # 26
    (_methods("POST"), r"^/api/groups(/.*)?$", ("EDIT", "mcp:edit")),  # 27
    # Fine-grained families routes — declared ahead of rows 28-29's blanket
    # families requirements, in evaluation order. Idempotent create-own
    # family and the guardian-only rename; the PATCH guardian check itself
    # lives in `app.families.service.rename_family` (raises
    # AccessDeniedException), the matrix only gates it to EDIT.
    (_methods("POST"), r"^/api/families/mine$", ("EDIT", "mcp:edit")),
    (_methods("PATCH"), r"^/api/families/[^/]+$", ("EDIT", "mcp:edit")),
    # Guardian-only member edit (child birth year) and soft-close — declared
    # ahead of rows 28-29's blanket families rows (which only cover
    # GET/POST, so a PATCH/DELETE would otherwise fall through to row 25's
    # AUTHENTICATED catch-all). The guardian checks live in
    # `app.families.service.update_child_birth_year` /
    # `remove_family_member`; the matrix gates to EDIT.
    (_methods("PATCH", "DELETE"), r"^/api/families/[^/]+/guardians/[^/]+$", ("EDIT", "mcp:edit")),
    (_methods("GET"), r"^/api/families(/.*)?$", ("READ", "mcp:read")),  # 28
    (_methods("POST"), r"^/api/families(/.*)?$", ("EDIT", "mcp:edit")),  # 29
    # Assigning a Leadership hands over a Circle, so it is ADMIN-only; ending
    # one stays EDIT on row 30 with the organizer-or-ADMIN check in
    # `app.groups.service.remove_leadership`.
    (_methods("POST"), r"^/api/leaderships$", ("ADMIN",)),
    (_methods("POST"), r"^/api/leaderships(/.*)?$", ("EDIT", "mcp:edit")),  # 30
    (_methods("POST"), r"^/api/memberships(/.*)?$", ("EDIT", "mcp:edit")),  # 31
    # Fine-grained term / needed-item edit + soft-delete — ahead of the
    # blanket rows below (first-match-wins). Active-organizer checks live in
    # `app.groups.service`; the matrix only gates them to EDIT.
    # ADMIN-only Term overview — ahead of the PATCH/GET /api/terms rows below,
    # same reasoning as /api/groups/moderation.
    (_methods("GET"), r"^/api/terms/moderation$", ("ADMIN",)),
    (_methods("PATCH"), r"^/api/terms/[^/]+$", ("EDIT", "mcp:edit")),
    (_methods("GET"), r"^/api/terms(/.*)?$", ("READ", "mcp:read")),  # 32
    (_methods("POST"), r"^/api/terms(/.*)?$", ("EDIT", "mcp:edit")),  # 33
    (_methods("PATCH", "DELETE"), r"^/api/needed-items/[^/]+$", ("EDIT", "mcp:edit")),
    (_methods("GET"), r"^/api/needed-items(/.*)?$", ("READ", "mcp:read")),  # 34
    (_methods("POST"), r"^/api/needed-items(/.*)?$", ("EDIT", "mcp:edit")),  # 35
    (_methods("GET"), r"^/api/pledges(/.*)?$", ("READ", "mcp:read")),  # 36
    (_methods("POST"), r"^/api/pledges(/.*)?$", ("EDIT", "mcp:edit")),  # 37
    (_methods("GET"), r"^/api/inventories(/.*)?$", ("READ", "mcp:read")),  # 38
    (_methods("POST"), r"^/api/inventories(/.*)?$", ("EDIT", "mcp:edit")),  # 39
    # Fine-grained inventory-item edit + soft-delete — ahead of rows 40-41's
    # blanket inventory-items requirements (first-match-wins). The owner check
    # (`inventory.owner_user_id == acting user`) lives in
    # `app.inventory.service`; the matrix only gates it to EDIT.
    (_methods("PATCH", "DELETE"), r"^/api/inventory-items/[^/]+$", ("EDIT", "mcp:edit")),
    (_methods("GET"), r"^/api/inventory-items(/.*)?$", ("READ", "mcp:read")),  # 40
    (_methods("POST"), r"^/api/inventory-items(/.*)?$", ("EDIT", "mcp:edit")),  # 41
    (_methods("GET"), r"^/api/reservations(/.*)?$", ("READ", "mcp:read")),  # 42
    (_methods("GET"), r"^/api/circulation-transactions/[^/]+$", ("READ", "mcp:read")),  # 45
    (_methods("GET"), r"^/api/people(/.*)?$", ("READ", "mcp:read")),  # 46
    # The caller's own profile edit, appearance and media; ownership is the
    # principal itself.
    (_methods("PATCH"), r"^/api/people/me(/appearance)?$", ("EDIT", "mcp:edit")),
    (_methods("POST"), r"^/api/people/me/media$", ("EDIT", "mcp:edit")),
    (_methods("PATCH"), r"^/api/people/me/media/order$", ("EDIT", "mcp:edit")),
    (_methods("PATCH"), r"^/api/people/me/media/[^/]+/frame$", ("EDIT", "mcp:edit")),
    (_methods("DELETE"), r"^/api/people/me/media/[^/]+$", ("EDIT", "mcp:edit")),
    # 47: public self-registration — the party-module counterpart to row 6's
    # `/api/auth/login`. No existing row matches this literal path, so it's
    # appended here rather than inserted next to row 6, to avoid renumbering
    # rows 7-22's original spec.md sequence.
    (_methods("POST"), r"^/api/auth/register$", "PUBLIC"),  # 47
    # 72-73: Google sign-in, appended after register like row 47. Auth-flow
    # POSTs, not data reads: the nonce route sets the `aj_google_nonce`
    # cookie and the sign-in route clears it; neither returns stored data.
    (_methods("POST"), r"^/api/auth/google/nonce$", "PUBLIC"),  # 72
    (_methods("POST"), r"^/api/auth/google$", "PUBLIC"),  # 73
    # 74-76, 82: e-mail account flows, after row 73 like the Google routes.
    # Auth-flow POSTs, not data reads: each takes a single-use token or an
    # address from someone who cannot log in (forgot password, a link opened
    # in another browser), answers without revealing whether an account
    # exists, and returns no stored data beyond the token's own purpose.
    (_methods("POST"), r"^/api/auth/password-reset$", "PUBLIC"),  # 74
    (_methods("POST"), r"^/api/auth/password-reset/confirm$", "PUBLIC"),  # 75
    (_methods("POST"), r"^/api/auth/email-verification/confirm$", "PUBLIC"),  # 76
    (_methods("POST"), r"^/api/auth/account-tokens/lookup$", "PUBLIC"),  # 82
    # 77: resending the verification mail is for the logged-in account only,
    # so, as for wants and points, the OAuth `mcp:edit` scope is not accepted.
    (_methods("POST"), r"^/api/auth/email-verification$", ("EDIT",)),  # 77
    (_methods("GET"), r"^/api/organizations(/.*)?$", ("READ", "mcp:read")),  # 49
    (  # 50
        _methods("POST", "PATCH", "DELETE"),
        r"^/api/organizations(/.*)?$",
        ("EDIT", "mcp:edit"),
    ),
    # app.locations — the caller's saved places. Ownership (only the owning
    # party may edit/delete) lives in `app.locations.service`.
    (_methods("PUT", "DELETE"), r"^/api/locations/[^/]+$", ("EDIT", "mcp:edit")),
    (_methods("GET"), r"^/api/locations(/.*)?$", ("READ", "mcp:read")),
    (_methods("POST"), r"^/api/locations(/.*)?$", ("EDIT", "mcp:edit")),
    # The TERYT locality dictionary the place form searches.
    (_methods("GET"), r"^/api/localities$", ("READ", "mcp:read")),
    # app.events — one-off events, their banner and sign-ups. Authorship (only
    # the author may upload the banner) lives in `app.events.service`.
    # The public event page is `GET /api/public/events/{id}`. Signing up and
    # withdrawing need an account.
    (_methods("GET"), r"^/api/events/(mine|attending)$", ("READ", "mcp:read")),
    (_methods("POST"), r"^/api/events/[^/]+/attendances(/withdraw)?$", ("EDIT", "mcp:edit")),
    (_methods("PATCH", "DELETE"), r"^/api/events/[^/]+$", ("EDIT", "mcp:edit")),
    (_methods("POST"), r"^/api/events$", ("EDIT", "mcp:edit")),
    (_methods("POST"), r"^/api/events/[^/]+/banner$", ("EDIT", "mcp:edit")),
    # Reserving an item in a term, an event or personally needs an account;
    # eligibility lives in the use case.
    (_methods("POST"), r"^/api/items/[^/]+/(take|propose)$", ("EDIT", "mcp:edit")),
    # 51-52: app.notifications — the caller's own in-app inbox. `/mine` +
    # `/unread-count` are GETs, `/{id}/read` + `/read-all` are POSTs, so the
    # two blanket rows cover every route; recipient-ownership ("only my own
    # notifications") is enforced in `app.notifications.service.mark_read`.
    (_methods("GET"), r"^/api/notifications(/.*)?$", ("READ", "mcp:read")),  # 51
    (_methods("POST"), r"^/api/notifications(/.*)?$", ("EDIT", "mcp:edit")),  # 52
    # 53-54: app.messaging — conversations. Literal paths (`/unread-count`,
    # `/item`, `/group`, `/term`, `/event`) and `/{id}` routes share the two blanket
    # rows; who may read or write a conversation is computed in
    # `application/access.py`. Private chats are for logged-in users only, so
    # unlike rows 51-52 the OAuth `mcp:read`/`mcp:edit` scopes are not accepted.
    (_methods("GET"), r"^/api/conversations(/.*)?$", ("READ",)),  # 53
    (_methods("POST"), r"^/api/conversations(/.*)?$", ("EDIT",)),  # 54
    # 93: personal chat blocks (`PUT`/`DELETE /{id}/block`, `DELETE
    # /blocks/{party_id}`); as rows 53-54, no OAuth `mcp:*` scope.
    (_methods("PUT", "DELETE"), r"^/api/conversations(/.*)?$", ("EDIT",)),  # 93
    # 94: the admin chat moderation queue (reports, ban, dismiss) and the
    # list and lifting of chat bans (`app/messaging/admin_router.py`).
    (None, r"^/api/admin/chat-(reports|bans)(/.*)?$", ("ADMIN",)),  # 94
    # 98: app.users - the admin list of registered accounts (read-only).
    (_methods("GET"), r"^/api/admin/users$", ("ADMIN",)),  # 98
    # 55-56: app.category — reintroduced standalone Category reference
    # table (implementation/spec.md). The tree is static, non-personalised
    # reference data, so its GETs are PUBLIC: guests use it in the search
    # Kategoria filter. This is the one PUBLIC read outside `/api/public/`.
    # All mutations (create/update/delete/reorder) are ADMIN-only, unlike
    # app.product's EDIT-gated mutations.
    (_methods("GET"), r"^/api/categories(/.*)?$", "PUBLIC"),  # 55
    (_methods("POST", "PUT", "DELETE", "PATCH"), r"^/api/categories(/.*)?$", ("ADMIN",)),  # 56
    # 57-60: app.groups' exchange mechanism (`/api/term-item-listings`,
    # `/api/item-listing-preferences`, implementation/spec.md's
    # lending-exchange task). The term-item-listings routes are read-only:
    # takes and proposals go through `POST /api/items/{id}/take|propose`.
    # `/mine` and `/browse` need no separate literal-segment row the way
    # `pledges.py`'s `/mine` needed none either here.
    # `POST /api/groups/mine/attendances/{id}/withdraw` likewise needs no
    # new row: it already falls under row 27's blanket
    # `POST ^/api/groups(/.*)?$`.
    (_methods("GET"), r"^/api/term-item-listings(/.*)?$", ("READ", "mcp:read")),  # 57
    (_methods("GET"), r"^/api/item-listing-preferences(/.*)?$", ("READ", "mcp:read")),  # 59
    (_methods("PUT"), r"^/api/item-listing-preferences(/.*)?$", ("EDIT", "mcp:edit")),  # 60
    # 62-64 and 88: the SWAP accept/reject flow, the proposer's withdraw
    # (row 88, added later and kept beside reject) and post-Term confirmation
    # (implementation/spec.md's giveaway/exchange rework, Task Group 5), with
    # the same permission requirement as `POST /api/items/{id}/take|propose`.
    # `/api/swap-proposals` (accept/reject/withdraw) and
    # `/api/reservations/{id}/confirm-transaction`/`cancel-transaction` have
    # no blanket POST row (`/api/reservations` is otherwise read-only), so
    # those rows are load-bearing.
    (_methods("POST"), r"^/api/swap-proposals/[^/]+/accept$", ("EDIT", "mcp:edit")),  # 62
    (_methods("POST"), r"^/api/swap-proposals/[^/]+/reject$", ("EDIT", "mcp:edit")),  # 63
    (_methods("POST"), r"^/api/swap-proposals/[^/]+/withdraw$", ("EDIT", "mcp:edit")),  # 88
    (
        _methods("POST"),
        r"^/api/reservations/[^/]+/(confirm|cancel)-transaction$",
        ("EDIT", "mcp:edit"),
    ),  # 64
    # 65: app.moderation — the ADMIN review queue and decisions (every method).
    (None, r"^/api/moderation(/.*)?$", ("ADMIN",)),  # 65
    # 66-67: app.wants - what a party is looking for. As conversations (rows
    # 53-54): for logged-in users only, so the OAuth `mcp:read`/`mcp:edit`
    # scopes are not accepted. Every `/{id}` route (incl. `/matches`,
    # `/suggestions` and `/similar`) selects the caller's own want in
    # `app.wants.application`.
    (_methods("GET"), r"^/api/wants(/.*)?$", ("READ",)),  # 66
    (_methods("POST", "PATCH"), r"^/api/wants(/.*)?$", ("EDIT",)),  # 67
    # 68-69: app.points. The tunable config is ADMIN-only; every other read
    # (attendance rules, the owner's balance and history) is for logged-in
    # users only, so, as for wants, the OAuth `mcp:*` scopes are not accepted.
    (_methods("GET", "PUT"), r"^/api/points/config$", ("ADMIN",)),  # 68
    # 83: app.settings - the app-wide admin settings (default scene) and the
    # system meeting avatar upload/delete, beside the other ADMIN config
    # row; no other row matches its paths.
    (
        _methods("GET", "PUT", "POST", "DELETE"),
        r"^/api/admin/settings(/meeting-avatar)?$",
        ("ADMIN",),
    ),  # 83
    # 84: app.scenes - the scene template editor API (plugin `scenes`). The
    # published list is a PUBLIC read under `/api/public/`.
    (None, r"^/api/admin/scene-templates(/.*)?$", ("ADMIN",)),  # 84
    # 85-87: app.scenes - the admin list and block of user scenes, then each
    # user's own scene library; personal routes, so, as for wants, the OAuth
    # `mcp:*` scopes are not accepted.
    (None, r"^/api/admin/user-scenes(/.*)?$", ("ADMIN",)),  # 85
    (_methods("GET"), r"^/api/scenes(/.*)?$", ("READ",)),  # 86
    (_methods("POST", "PUT", "DELETE"), r"^/api/scenes(/.*)?$", ("EDIT",)),  # 87
    (_methods("GET"), r"^/api/points(/.*)?$", ("READ",)),  # 69
    # 78-79: app.email provider and link routes. The one-click unsubscribe
    # POST (RFC 8058) is authorised by the signed token in its path, and the
    # Mailgun webhook by its HMAC signature, so neither carries a login; the
    # unsubscribe GET only redirects to the page (no read, no write). None
    # returns stored data.
    (_methods("GET", "POST"), r"^/api/email/unsubscribe/[^/]+$", "PUBLIC"),  # 78
    (_methods("POST"), r"^/api/email/webhooks/mailgun$", "PUBLIC"),  # 79
    # 80-81: the caller's own e-mail preferences, for logged-in users only
    # (no OAuth `mcp:*` scopes), like wants and points.
    (_methods("GET"), r"^/api/email/preferences$", ("READ",)),  # 80
    (_methods("PUT"), r"^/api/email/preferences$", ("EDIT",)),  # 81
    # 89: app.plans - the admin edit of the per-plan limits.
    (_methods("GET", "PUT"), r"^/api/admin/plans$", ("ADMIN",)),  # 89
    # 90-91: app.pages - the caller's own plan with its usage (logged-in
    # users only, no OAuth `mcp:*` scopes, like wants and points) and the
    # admin's statistics of any Organization. The owner's own statistics are
    # row 49's `/api/organizations` READ.
    (_methods("GET"), r"^/api/plans/me$", ("READ",)),  # 90
    (_methods("GET"), r"^/api/admin/organizations/[^/]+/stats$", ("ADMIN",)),  # 91
    # 95-96: app.analytics. The page-view beacon is PUBLIC because the
    # measurement must work for guests; a visitor's identity comes only from
    # a Bearer token, never from the cookie. The dashboard read is ADMIN.
    (_methods("POST"), r"^/api/visits$", "PUBLIC"),  # 95
    (_methods("GET"), r"^/api/admin/analytics$", ("ADMIN",)),  # 96
    (None, r"^.*$", "AUTHENTICATED"),  # 25 - catch-all
)

AUTHORIZATION_MATRIX: tuple[MatrixEntry, ...] = tuple(
    MatrixEntry(methods, re.compile(pattern), requirement)
    for methods, pattern, requirement in _RAW_MATRIX
)


def resolve_requirement(method: str, path: str) -> Requirement:
    """Walks `AUTHORIZATION_MATRIX` in spec.md's exact evaluation order,
    first match wins. Exposed for direct verification and as the single
    source of truth future routers should consult when deciding which
    `require_any(...)` call matches their own route.
    """
    normalized_method = method.upper()
    for entry in AUTHORIZATION_MATRIX:
        if entry.methods is not None and normalized_method not in entry.methods:
            continue
        if entry.pattern.match(path):
            return entry.requirement
    return "AUTHENTICATED"  # unreachable: row 25 matches every path/method
