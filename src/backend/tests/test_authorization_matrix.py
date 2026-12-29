"""`resolve_requirement` tests for the fine-grained edit/delete rows added
across task groups G2+G3 (implementation/spec.md §4 authorization matrix).

Each new row must resolve to the `("EDIT", "mcp:edit")` permission tuple,
and — because first-match-wins ordering is significant — the pre-existing
`/api/groups/mine/...` and `/api/public/groups/...` rows must keep resolving
to their own requirements despite the new `PATCH /api/groups/{id}` row.
"""

from __future__ import annotations

import time
import uuid

import jwt
import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.core.authorization_matrix import (
    AUTHORIZATION_MATRIX,
    MatrixEntry,
    resolve_requirement,
)
from app.core.security import decode_base64_hmac_key

EDIT = ("EDIT", "mcp:edit")
READ = ("READ", "mcp:read")


def test_resolveRequirement_patchTerm_resolvesToEdit() -> None:
    assert resolve_requirement("PATCH", "/api/terms/42") == EDIT


def test_resolveRequirement_patchNeededItem_resolvesToEdit() -> None:
    assert resolve_requirement("PATCH", "/api/needed-items/42") == EDIT


def test_resolveRequirement_deleteNeededItem_resolvesToEdit() -> None:
    assert resolve_requirement("DELETE", "/api/needed-items/42") == EDIT


def test_resolveRequirement_patchGroup_resolvesToEdit() -> None:
    assert resolve_requirement("PATCH", "/api/groups/42") == EDIT


def test_resolveRequirement_patchInventoryItem_resolvesToEdit() -> None:
    assert resolve_requirement("PATCH", "/api/inventory-items/42") == EDIT


def test_resolveRequirement_deleteInventoryItem_resolvesToEdit() -> None:
    assert resolve_requirement("DELETE", "/api/inventory-items/42") == EDIT


def test_resolveRequirement_deleteFamilyMember_resolvesToEdit() -> None:
    assert resolve_requirement("DELETE", "/api/families/10/guardians/42") == EDIT


def test_resolveRequirement_patchFamilyGuardian_requiresEdit() -> None:
    assert resolve_requirement("PATCH", "/api/families/x/guardians/y") == EDIT


@pytest.mark.parametrize("method", ["PATCH", "DELETE"])
def test_resolveRequirement_organizationMutation_resolvesToEdit(method: str) -> None:
    assert resolve_requirement(method, "/api/organizations/x") == EDIT


def test_resolveRequirement_groupsMineAttendances_notRegressedByGroupsPatchRow() -> None:
    assert resolve_requirement("GET", "/api/groups/mine/attendances") == READ


def test_resolveRequirement_pledgesMine_resolvesToRead() -> None:
    assert resolve_requirement("GET", "/api/pledges/mine") == READ


def test_resolveRequirement_notificationsMine_resolvesToRead() -> None:
    assert resolve_requirement("GET", "/api/notifications/mine") == READ


def test_resolveRequirement_notificationsMarkRead_resolvesToEdit() -> None:
    assert resolve_requirement("POST", "/api/notifications/42/read") == EDIT


@pytest.mark.parametrize(
    ("method", "path", "expected"),
    [
        ("GET", "/api/conversations", ("READ",)),
        ("GET", "/api/conversations/unread-count", ("READ",)),
        ("POST", "/api/conversations/item", ("EDIT",)),
        ("POST", "/api/conversations/event", ("EDIT",)),
        ("POST", "/api/conversations/42/read", ("EDIT",)),
    ],
)
def test_resolveRequirement_conversationRoutes_resolveToReadOrEditWithoutMcpScopes(
    method: str, path: str, expected: tuple[str, ...]
) -> None:
    assert resolve_requirement(method, path) == expected


def test_matrix_row93_conversationPutDelete_editWithoutMcpRightAfterRows53And54() -> None:
    """Row 93 (block/unblock) follows rows 53-54 and accepts no `mcp:*`
    scope; GET and POST still resolve through rows 53-54."""
    patterns = [entry.pattern.pattern for entry in AUTHORIZATION_MATRIX]
    row_53 = patterns.index(r"^/api/conversations(/.*)?$")
    rows = AUTHORIZATION_MATRIX[row_53 : row_53 + 3]

    assert [entry.methods for entry in rows] == [
        frozenset({"GET"}),
        frozenset({"POST"}),
        frozenset({"PUT", "DELETE"}),
    ]
    assert rows[2].pattern.pattern == r"^/api/conversations(/.*)?$"
    assert rows[2].requirement == ("EDIT",)
    assert resolve_requirement("PUT", "/api/conversations/42/block") == ("EDIT",)
    assert resolve_requirement("DELETE", "/api/conversations/42/block") == ("EDIT",)
    assert resolve_requirement("DELETE", "/api/conversations/blocks/7") == ("EDIT",)
    assert resolve_requirement("GET", "/api/conversations/blocks") == ("READ",)
    assert resolve_requirement("POST", "/api/conversations/42/report") == ("EDIT",)
    assert resolve_requirement("PATCH", "/api/conversations/42") == "AUTHENTICATED"


def test_matrix_row94_adminChatModeration_adminRightAfterRow93() -> None:
    """Row 94 (admin chat reports and bans) follows row 93 and is ADMIN for
    every method; neighbouring admin paths do not match it."""
    patterns = [entry.pattern.pattern for entry in AUTHORIZATION_MATRIX]
    row_93 = patterns.index(r"^/api/conversations(/.*)?$") + 2
    row_94 = AUTHORIZATION_MATRIX[row_93 + 1]

    assert row_94.methods is None
    assert row_94.pattern.pattern == r"^/api/admin/chat-(reports|bans)(/.*)?$"
    assert row_94.requirement == ("ADMIN",)
    for method, path in (
        ("GET", "/api/admin/chat-reports"),
        ("GET", "/api/admin/chat-reports/count"),
        ("POST", "/api/admin/chat-reports/42/ban"),
        ("POST", "/api/admin/chat-reports/42/dismiss"),
        ("GET", "/api/admin/chat-bans"),
        ("DELETE", "/api/admin/chat-bans/7"),
    ):
        assert resolve_requirement(method, path) == ("ADMIN",)
    assert resolve_requirement("GET", "/api/admin/chat-reportsx") == "AUTHENTICATED"


def _oauth_token(username: str, scopes: list[str]) -> str:
    """An OAuth2-shaped token: `scopes` instead of `permissions` (no `aud`,
    which `decode_token` does not accept)."""
    issued_at = int(time.time())
    claims = {
        "iss": "http://localhost",
        "sub": username,
        "scopes": scopes,
        "iat": issued_at,
        "exp": issued_at + 300,
    }
    return jwt.encode(claims, key=decode_base64_hmac_key(settings.jwt_secret), algorithm="HS256")


async def test_conversationRoutes_mcpScopeToken_returns403_loginTokenReaches200(
    client: AsyncClient,
) -> None:
    registered = await client.post(
        "/api/auth/register",
        json={"role": "GUEST", "email": "matrix.mcp@example.com", "password": "secret123"},
    )
    assert registered.status_code == 201, registered.text
    login_token = registered.json()["token"]
    username = jwt.decode(login_token, options={"verify_signature": False})["sub"]
    mcp = {"Authorization": f"Bearer {_oauth_token(username, ['mcp:read', 'mcp:edit'])}"}

    inbox = await client.get("/api/conversations", headers=mcp)
    unread = await client.get("/api/conversations/unread-count", headers=mcp)
    send = await client.post(
        f"/api/conversations/{uuid.uuid4()}/messages", json={"body": "Cześć"}, headers=mcp
    )
    allowed = await client.get(
        "/api/conversations", headers={"Authorization": f"Bearer {login_token}"}
    )

    assert inbox.status_code == 403, inbox.text
    assert unread.status_code == 403, unread.text
    assert send.status_code == 403, send.text
    assert allowed.status_code == 200, allowed.text


@pytest.mark.parametrize(
    ("method", "path", "expected"),
    [
        ("GET", "/api/wants", ("READ",)),
        ("GET", "/api/wants/42/matches", ("READ",)),
        ("GET", "/api/wants/42/suggestions", ("READ",)),
        ("GET", "/api/wants/42/similar", ("READ",)),
        ("POST", "/api/wants", ("EDIT",)),
        ("PATCH", "/api/wants/42", ("EDIT",)),
        ("POST", "/api/wants/42/close", ("EDIT",)),
    ],
)
def test_resolveRequirement_wantRoutes_resolveToReadOrEditWithoutMcpScopes(
    method: str, path: str, expected: tuple[str, ...]
) -> None:
    assert resolve_requirement(method, path) == expected


@pytest.mark.parametrize(
    ("method", "path", "expected"),
    [
        ("GET", "/api/points/config", ("ADMIN",)),
        ("PUT", "/api/points/config", ("ADMIN",)),
        ("GET", "/api/points/attendance-rules", ("READ",)),
        ("GET", "/api/points/me", ("READ",)),
        ("GET", "/api/points/me/history", ("READ",)),
        ("POST", "/api/points/config", "AUTHENTICATED"),
    ],
)
def test_resolveRequirement_pointsRoutes_configAdminOtherwiseReadWithoutMcpScopes(
    method: str, path: str, expected: tuple[str, ...] | str
) -> None:
    assert resolve_requirement(method, path) == expected


@pytest.mark.parametrize(
    ("method", "path", "expected"),
    [
        ("POST", "/api/auth/password-reset", "PUBLIC"),  # 74
        ("POST", "/api/auth/password-reset/confirm", "PUBLIC"),  # 75
        ("POST", "/api/auth/email-verification/confirm", "PUBLIC"),  # 76
        ("POST", "/api/auth/account-tokens/lookup", "PUBLIC"),  # 82
        ("POST", "/api/auth/email-verification", ("EDIT",)),  # 77
        ("POST", "/api/email/unsubscribe/some-token", "PUBLIC"),  # 78
        ("GET", "/api/email/unsubscribe/some-token", "PUBLIC"),  # 78
        ("POST", "/api/email/webhooks/mailgun", "PUBLIC"),  # 79
        ("GET", "/api/email/preferences", ("READ",)),  # 80
        ("PUT", "/api/email/preferences", ("EDIT",)),  # 81
        ("GET", "/api/auth/password-reset", "AUTHENTICATED"),
        ("POST", "/api/email/unsubscribe/a/b", "AUTHENTICATED"),
        ("GET", "/api/email/unsubscribe/a/b", "AUTHENTICATED"),
        ("PUT", "/api/email/unsubscribe/some-token", "AUTHENTICATED"),
        ("POST", "/api/email/preferences", "AUTHENTICATED"),
    ],
)
def test_resolveRequirement_emailRoutes_resolveToTheirRowsWithoutMcpScopes(
    method: str, path: str, expected: tuple[str, ...] | str
) -> None:
    assert resolve_requirement(method, path) == expected


@pytest.mark.parametrize(
    ("method", "path", "expected"),
    [
        ("GET", "/api/admin/settings", ("ADMIN",)),
        ("PUT", "/api/admin/settings", ("ADMIN",)),
        ("POST", "/api/admin/settings/meeting-avatar", ("ADMIN",)),
        ("DELETE", "/api/admin/settings/meeting-avatar", ("ADMIN",)),
        ("PATCH", "/api/admin/settings", "AUTHENTICATED"),
        ("GET", "/api/admin/settings/other", "AUTHENTICATED"),
    ],
)
def test_resolveRequirement_adminSettingsRoutes_adminRow83(
    method: str, path: str, expected: tuple[str, ...] | str
) -> None:
    assert resolve_requirement(method, path) == expected


@pytest.mark.parametrize(
    ("method", "path", "expected"),
    [
        ("GET", "/api/admin/scene-templates", ("ADMIN",)),
        ("POST", "/api/admin/scene-templates", ("ADMIN",)),
        ("PUT", "/api/admin/scene-templates/42", ("ADMIN",)),
        ("POST", "/api/admin/scene-templates/42/background", ("ADMIN",)),
        ("DELETE", "/api/admin/scene-templates/42/avatar", ("ADMIN",)),
        ("GET", "/api/admin/scene-templatesX", "AUTHENTICATED"),
        ("GET", "/api/public/scene-templates", "PUBLIC"),
    ],
)
def test_resolveRequirement_sceneTemplateRoutes_adminRow84PublicListPublic(
    method: str, path: str, expected: tuple[str, ...] | str
) -> None:
    assert resolve_requirement(method, path) == expected


def test_matrix_sceneTemplatesRow84_followsRow83BeforeCatchAll() -> None:
    patterns = [entry.pattern.pattern for entry in AUTHORIZATION_MATRIX]
    row_83 = patterns.index(r"^/api/admin/settings(/meeting-avatar)?$")

    assert patterns[row_83 + 1] == r"^/api/admin/scene-templates(/.*)?$"
    assert AUTHORIZATION_MATRIX[row_83 + 1].methods is None
    assert patterns[-1] == r"^.*$"


def test_matrix_rows85to87_orderAfterRow84() -> None:
    """85 (admin user scenes), 86 (own scenes GET) and 87 (own scenes
    writes) follow row 84 in this order, before row 69; no `mcp:*` scope."""
    patterns = [entry.pattern.pattern for entry in AUTHORIZATION_MATRIX]
    row_84 = patterns.index(r"^/api/admin/scene-templates(/.*)?$")
    rows = AUTHORIZATION_MATRIX[row_84 + 1 : row_84 + 4]

    assert [entry.pattern.pattern for entry in rows] == [
        r"^/api/admin/user-scenes(/.*)?$",
        r"^/api/scenes(/.*)?$",
        r"^/api/scenes(/.*)?$",
    ]
    assert rows[0].methods is None
    assert rows[1].methods == frozenset({"GET"})
    assert rows[2].methods == frozenset({"POST", "PUT", "DELETE"})
    assert [entry.requirement for entry in rows] == [("ADMIN",), ("READ",), ("EDIT",)]
    assert patterns[row_84 + 4] == r"^/api/points(/.*)?$"


@pytest.mark.parametrize(
    ("method", "path", "expected"),
    [
        ("GET", "/api/admin/user-scenes", ("ADMIN",)),
        ("PUT", "/api/admin/user-scenes/42/blocked", ("ADMIN",)),
        ("GET", "/api/scenes", ("READ",)),
        ("GET", "/api/scenes/42", ("READ",)),
        ("POST", "/api/scenes", ("EDIT",)),
        ("PUT", "/api/scenes/42", ("EDIT",)),
        ("POST", "/api/scenes/42/background", ("EDIT",)),
        ("DELETE", "/api/scenes/42", ("EDIT",)),
        ("GET", "/api/scenesX", "AUTHENTICATED"),
    ],
)
def test_resolveRequirement_userSceneRoutes_rows85to87(
    method: str, path: str, expected: tuple[str, ...] | str
) -> None:
    assert resolve_requirement(method, path) == expected


async def test_apiScenes_mcpToken_403_guest_401_login_reaches(client: AsyncClient) -> None:
    registered = await client.post(
        "/api/auth/register",
        json={"role": "GUEST", "email": "matrix.scenes@example.com", "password": "secret123"},
    )
    assert registered.status_code == 201, registered.text
    login_token = registered.json()["token"]
    username = jwt.decode(login_token, options={"verify_signature": False})["sub"]
    mcp = {"Authorization": f"Bearer {_oauth_token(username, ['mcp:read', 'mcp:edit'])}"}
    login = {"Authorization": f"Bearer {login_token}"}
    scene_url = f"/api/scenes/{uuid.uuid4()}"
    draft = {
        "name": "Moja",
        "category": "HOME",
        "layout": {
            "total": 1,
            "rest": 0,
            "seat_size": 4.0,
            "organizer": [80.0, 20.0],
            "rest_point": [140.0, 180.0],
            "seats": [[50.0, 100.0]],
        },
    }

    refused = [
        await client.get("/api/scenes", headers=mcp),
        await client.get(scene_url, headers=mcp),
        await client.post("/api/scenes", json=draft, headers=mcp),
        await client.put(scene_url, json={}, headers=mcp),
    ]
    guest = [await client.get("/api/scenes"), await client.post("/api/scenes", json=draft)]
    listed = await client.get("/api/scenes", headers=login)
    unknown = await client.get(scene_url, headers=login)

    for response in refused:
        assert response.status_code == 403, response.text
    for response in guest:
        assert response.status_code == 401, response.text
    assert listed.status_code == 200, listed.text
    assert unknown.status_code == 404, unknown.text


def test_matrix_emailRows_orderedAfterRows73And69() -> None:
    """Rows 74, 75, 76, 82, 77 follow row 73 in exactly this order (77's
    `/email-verification` never shadows 76's `/confirm`, both being anchored);
    rows 78-81 follow row 69, then rows 89-91, 95-96 and the catch-all."""
    patterns = [entry.pattern.pattern for entry in AUTHORIZATION_MATRIX]
    row_73 = patterns.index(r"^/api/auth/google$")
    assert patterns[row_73 + 1 : row_73 + 6] == [
        r"^/api/auth/password-reset$",
        r"^/api/auth/password-reset/confirm$",
        r"^/api/auth/email-verification/confirm$",
        r"^/api/auth/account-tokens/lookup$",
        r"^/api/auth/email-verification$",
    ]
    row_69 = patterns.index(r"^/api/points(/.*)?$")
    assert patterns[row_69 + 1 : row_69 + 5] == [
        r"^/api/email/unsubscribe/[^/]+$",
        r"^/api/email/webhooks/mailgun$",
        r"^/api/email/preferences$",
        r"^/api/email/preferences$",
    ]
    assert patterns[row_69 + 5 : row_69 + 8] == [
        r"^/api/admin/plans$",
        r"^/api/plans/me$",
        r"^/api/admin/organizations/[^/]+/stats$",
    ]
    assert patterns[row_69 + 8] == r"^/api/visits$"
    assert patterns[row_69 + 9] == r"^/api/admin/analytics$"
    assert patterns[row_69 + 10] == r"^.*$"


def test_matrix_rows89to91_followRow81BeforeRows95And96() -> None:
    """89 (admin plans), 90 (own plan read, no `mcp:*`) and 91 (admin
    Organization stats) follow row 81 in this order, then rows 95-96 and the
    catch-all."""
    patterns = [entry.pattern.pattern for entry in AUTHORIZATION_MATRIX]
    methods = [entry.methods for entry in AUTHORIZATION_MATRIX]
    row_81 = next(
        index
        for index, pattern in enumerate(patterns)
        if pattern == r"^/api/email/preferences$" and methods[index] == frozenset({"PUT"})
    )
    rows = AUTHORIZATION_MATRIX[row_81 + 1 : row_81 + 4]

    assert [entry.methods for entry in rows] == [
        frozenset({"GET", "PUT"}),
        frozenset({"GET"}),
        frozenset({"GET"}),
    ]
    assert [entry.requirement for entry in rows] == [("ADMIN",), ("READ",), ("ADMIN",)]
    assert patterns[row_81 + 4] == r"^/api/visits$"
    assert patterns[row_81 + 5] == r"^/api/admin/analytics$"
    assert patterns[row_81 + 6] == r"^.*$"


def test_matrix_rows95and96_followRow91BeforeCatchAll() -> None:
    """95 (the PUBLIC visit beacon) and 96 (the admin analytics read) follow
    row 91 in this order, right before the catch-all."""
    patterns = [entry.pattern.pattern for entry in AUTHORIZATION_MATRIX]
    row_91 = patterns.index(r"^/api/admin/organizations/[^/]+/stats$")
    rows = AUTHORIZATION_MATRIX[row_91 + 1 : row_91 + 3]

    assert [entry.pattern.pattern for entry in rows] == [
        r"^/api/visits$",
        r"^/api/admin/analytics$",
    ]
    assert [entry.methods for entry in rows] == [frozenset({"POST"}), frozenset({"GET"})]
    assert [entry.requirement for entry in rows] == ["PUBLIC", ("ADMIN",)]
    assert patterns[row_91 + 3] == r"^.*$"


_GROUP_STATS_PATTERN = r"^/api/groups/[^/]+/stats$"


def test_matrix_row97_groupStats_readRightAfterRow71BeforeRow26() -> None:
    """Row 97: the organizer's group statistics are for logged-in users only
    (no `mcp:read`), declared right after row 71 and ahead of row 26's
    blanket READ/`mcp:read` row."""
    patterns = [entry.pattern.pattern for entry in AUTHORIZATION_MATRIX]
    row_71 = patterns.index(_PAYMENT_PATTERN)
    row_97 = patterns.index(_GROUP_STATS_PATTERN)

    assert row_97 == row_71 + 1
    assert row_97 < patterns.index(r"^/api/groups(/.*)?$")
    assert AUTHORIZATION_MATRIX[row_97].methods == frozenset({"GET"})
    assert AUTHORIZATION_MATRIX[row_97].requirement == ("READ",)


@pytest.mark.parametrize(
    ("method", "path", "expected"),
    [
        ("POST", "/api/visits", "PUBLIC"),
        ("GET", "/api/visits", "AUTHENTICATED"),
        ("POST", "/api/visits/x", "AUTHENTICATED"),
        ("GET", "/api/admin/analytics", ("ADMIN",)),
        ("POST", "/api/admin/analytics", "AUTHENTICATED"),
        ("GET", "/api/groups/g1/stats", ("READ",)),
        ("POST", "/api/groups/g1/stats", EDIT),
        ("GET", "/api/groups/g1/stats/x", READ),
        ("GET", "/api/groups/g1", READ),
    ],
)
def test_resolveRequirement_analyticsRoutes_rows95to97(
    method: str, path: str, expected: tuple[str, ...] | str
) -> None:
    assert resolve_requirement(method, path) == expected


@pytest.mark.parametrize(
    ("method", "path", "expected"),
    [
        ("GET", "/api/admin/plans", ("ADMIN",)),
        ("PUT", "/api/admin/plans", ("ADMIN",)),
        ("POST", "/api/admin/plans", "AUTHENTICATED"),
        ("GET", "/api/admin/plans/USER", "AUTHENTICATED"),
        ("GET", "/api/plans/me", ("READ",)),
        ("PUT", "/api/plans/me", "AUTHENTICATED"),
        ("GET", "/api/admin/organizations/fundacja/stats", ("ADMIN",)),
        ("GET", "/api/admin/organizations/a/b/stats", "AUTHENTICATED"),
        ("GET", "/api/organizations/mine/stats", READ),
    ],
)
def test_resolveRequirement_planAndStatsRoutes_rows89to91(
    method: str, path: str, expected: tuple[str, ...] | str
) -> None:
    assert resolve_requirement(method, path) == expected


def test_matrix_row92_leaderlessGroupCreate_adminBeforeRow27() -> None:
    """Row 92 (`POST ^/api/groups$` ADMIN) must precede row 27's blanket
    `POST ^/api/groups(/.*)?$` EDIT row; its anchored pattern leaves the
    POST sub-paths on their own rows."""
    patterns = [entry.pattern.pattern for entry in AUTHORIZATION_MATRIX]
    row_92 = patterns.index(r"^/api/groups$")
    row_27 = next(
        index
        for index, entry in enumerate(AUTHORIZATION_MATRIX)
        if entry.pattern.pattern == r"^/api/groups(/.*)?$" and entry.methods == frozenset({"POST"})
    )

    assert AUTHORIZATION_MATRIX[row_92].methods == frozenset({"POST"})
    assert row_92 < row_27
    assert patterns[row_92 - 1] == r"^/api/groups/[^/]+/restore$"
    assert resolve_requirement("POST", "/api/groups") == ("ADMIN",)
    assert resolve_requirement("POST", "/api/groups/mine") == EDIT
    assert resolve_requirement("POST", "/api/groups/mine/new") == EDIT
    assert resolve_requirement("POST", "/api/groups/42/join-code/redeem") == "AUTHENTICATED"
    assert resolve_requirement("GET", "/api/groups") == READ


@pytest.mark.parametrize(
    ("method", "path", "expected"),
    [
        ("POST", "/api/auth/google/nonce", "PUBLIC"),
        ("POST", "/api/auth/google", "PUBLIC"),
        ("GET", "/api/auth/google/nonce", "AUTHENTICATED"),
        ("GET", "/api/auth/google", "AUTHENTICATED"),
    ],
)
def test_resolveRequirement_googleSignInRoutes_postPublicGetAuthenticated(
    method: str, path: str, expected: str
) -> None:
    assert resolve_requirement(method, path) == expected


async def test_wantRoutes_mcpScopeToken_returns403_loginTokenReaches200(
    client: AsyncClient,
) -> None:
    registered = await client.post(
        "/api/auth/register",
        json={"role": "GUEST", "email": "matrix.wants@example.com", "password": "secret123"},
    )
    assert registered.status_code == 201, registered.text
    login_token = registered.json()["token"]
    username = jwt.decode(login_token, options={"verify_signature": False})["sub"]
    mcp = {"Authorization": f"Bearer {_oauth_token(username, ['mcp:read', 'mcp:edit'])}"}
    want_url = f"/api/wants/{uuid.uuid4()}"

    listed = await client.get("/api/wants", headers=mcp)
    created = await client.post("/api/wants", json={"name": "rower"}, headers=mcp)
    edited = await client.patch(want_url, json={"note": "miejski"}, headers=mcp)
    extended = await client.post(f"{want_url}/extend", headers=mcp)
    allowed = await client.get("/api/wants", headers={"Authorization": f"Bearer {login_token}"})

    for refused in (listed, created, edited, extended):
        assert refused.status_code == 403, refused.text
    assert allowed.status_code == 200, allowed.text


async def test_wantSuggestions_guest_returns401_loginTokenReaches404ForAnUnknownWant(
    client: AsyncClient,
) -> None:
    registered = await client.post(
        "/api/auth/register",
        json={"role": "GUEST", "email": "matrix.suggestions@example.com", "password": "secret123"},
    )
    assert registered.status_code == 201, registered.text
    url = f"/api/wants/{uuid.uuid4()}/suggestions"

    guest = await client.get(url)
    logged_in = await client.get(
        url, headers={"Authorization": f"Bearer {registered.json()['token']}"}
    )

    assert guest.status_code == 401, guest.text
    assert logged_in.status_code == 404, logged_in.text


async def test_wantSimilar_mcpReadOnlyToken_returns403_loginTokenReaches404ForAnUnknownWant(
    client: AsyncClient,
) -> None:
    registered = await client.post(
        "/api/auth/register",
        json={"role": "GUEST", "email": "matrix.similar@example.com", "password": "secret123"},
    )
    assert registered.status_code == 201, registered.text
    login_token = registered.json()["token"]
    username = jwt.decode(login_token, options={"verify_signature": False})["sub"]
    url = f"/api/wants/{uuid.uuid4()}/similar"

    mcp = await client.get(
        url, headers={"Authorization": f"Bearer {_oauth_token(username, ['mcp:read'])}"}
    )
    logged_in = await client.get(url, headers={"Authorization": f"Bearer {login_token}"})

    assert mcp.status_code == 403, mcp.text
    assert logged_in.status_code == 404, logged_in.text


def test_resolveRequirement_publicGroup_notRegressedByGroupsPatchRow() -> None:
    assert resolve_requirement("GET", "/api/public/groups/some-id") == "PUBLIC"


def test_resolveRequirement_termItemListingsBrowse_andWithdrawAttendance() -> None:
    """Rows for the exchange mechanism (`/api/term-item-listings`,
    `/api/item-listing-preferences`), plus confirmation that
    `POST /api/groups/mine/attendances/{id}/withdraw` needs no new row of
    its own — it falls under the pre-existing blanket
    `POST ^/api/groups(/.*)?$` row (row 27). The term take/propose POSTs
    are gone, so they fall through to the catch-all."""
    assert resolve_requirement("GET", "/api/term-item-listings/browse") == READ
    assert resolve_requirement("POST", "/api/term-item-listings/123/take") == "AUTHENTICATED"
    assert resolve_requirement("PUT", "/api/item-listing-preferences/123") == EDIT
    assert resolve_requirement("PUT", "/api/item-listing-preferences/123/featured") == EDIT
    assert resolve_requirement("POST", "/api/groups/mine/attendances/42/withdraw") == EDIT


def test_resolveRequirement_circulationLedgerRoutes_resolveToExpectedRow() -> None:
    """Row 45 covers only the single-transaction read; the removed points
    routes (`/api/accounts/...`, the transaction list) fall to the
    catch-all."""
    transaction_id = uuid.uuid4()
    assert resolve_requirement("GET", f"/api/circulation-transactions/{transaction_id}") == READ
    assert resolve_requirement("GET", "/api/circulation-transactions") == "AUTHENTICATED"
    assert resolve_requirement("GET", f"/api/accounts/{uuid.uuid4()}/balance") == "AUTHENTICATED"


def test_resolveRequirement_productPhotoAndDescriptionRoutes_resolveToEditOrRead() -> None:
    product_id = uuid.uuid4()
    photo_id = uuid.uuid4()
    assert resolve_requirement("PATCH", f"/api/products/{product_id}/description") == EDIT
    assert resolve_requirement("POST", f"/api/products/{product_id}/photos") == EDIT
    assert resolve_requirement("PUT", f"/api/products/{product_id}/photos/order") == EDIT
    assert resolve_requirement("DELETE", f"/api/products/{product_id}/photos/{photo_id}") == EDIT
    assert resolve_requirement("GET", f"/api/products/{product_id}/photos") == READ


@pytest.mark.parametrize(
    ("method", "path", "expected"),
    [
        ("POST", "/api/groups/42/join-code/redeem", "AUTHENTICATED"),
        ("GET", "/api/groups/42/join-code", READ),
        ("POST", "/api/groups/42/join-code/regenerate", EDIT),
        ("POST", "/api/groups/42/join", EDIT),
        ("POST", "/api/memberships/42/end", EDIT),
    ],
)
def test_resolveRequirement_joinCodeRoutes_resolveToExpectedRow(
    method: str, path: str, expected: object
) -> None:
    """Redeem has its own AUTHENTICATED row; the organizer read and
    regenerate fall to blanket rows 26/27; the removed `/join` path falls to
    row 27; `/api/memberships/{id}/end` keeps row 31."""
    assert resolve_requirement(method, path) == expected


def test_resolveRequirement_withoutJoinCodeRow_redeemFallsToRow27Edit() -> None:
    """Guards the row's placement: without it the redeem path would demand
    EDIT (row 27), stricter than the route's `require_any()` dependency."""
    path = "/api/groups/42/join-code/redeem"
    remaining = [
        entry for entry in AUTHORIZATION_MATRIX if "join-code" not in entry.pattern.pattern
    ]
    assert len(remaining) == len(AUTHORIZATION_MATRIX) - 1
    first_match = next(
        entry
        for entry in remaining
        if (entry.methods is None or "POST" in entry.methods) and entry.pattern.match(path)
    )
    assert first_match.pattern.pattern == r"^/api/groups(/.*)?$"
    assert first_match.requirement == EDIT


@pytest.mark.parametrize(
    "path",
    ["/api/public/organizations/x/layout/CLASSIC", "/api/public/organizations/x/groups/y/terms"],
)
def test_resolveRequirement_getOrganizerPage_resolvesToPublic(path: str) -> None:
    assert resolve_requirement("GET", path) == "PUBLIC"


def test_resolveRequirement_postOrganizerPage_isNotPublic() -> None:
    assert resolve_requirement("POST", "/api/public/organizers/x") != "PUBLIC"


@pytest.mark.parametrize("suffix", ["", "/access"])
def test_resolveRequirement_publicCircleRoutes_notRegressedByOrganizerRow(suffix: str) -> None:
    assert resolve_requirement("GET", f"/api/public/groups/{uuid.uuid4()}{suffix}") == "PUBLIC"


def test_resolveRequirement_getGroupById_stillResolvesToRow26Read() -> None:
    assert resolve_requirement("GET", f"/api/groups/{uuid.uuid4()}") == READ


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("POST", "/api/organizations/x/media"),
        ("PATCH", "/api/organizations/x/media/order"),
        ("PATCH", "/api/organizations/x/media/y/frame"),
        ("DELETE", "/api/organizations/x/media/y"),
    ],
)
def test_resolveRequirement_mediaPostPatchDelete_requireEdit(method: str, path: str) -> None:
    assert resolve_requirement(method, path) == EDIT


def test_resolveRequirement_publicOrganizationSlug_staysPublic() -> None:
    assert resolve_requirement("GET", "/api/public/organizations/some-slug") == "PUBLIC"


@pytest.mark.parametrize(
    ("method", "path", "expected"),
    [
        ("DELETE", "/api/groups/x", EDIT),
        ("PATCH", "/api/groups/x", EDIT),
        ("POST", "/api/groups/x/restore", ("ADMIN",)),
        ("POST", "/api/leaderships", ("ADMIN",)),
        ("POST", "/api/leaderships/x/end", EDIT),
        ("GET", "/api/groups/x", READ),
        ("GET", "/api/groups/mine/attendances", READ),
        ("GET", "/api/groups/mine/terms", READ),
        ("GET", "/api/groups/x/terms", READ),
        ("GET", "/api/public/groups/x", "PUBLIC"),
        ("POST", "/api/groups/x/rsvp", EDIT),
    ],
)
def test_resolveRequirement_groupSoftDeleteAndLeadershipRows_resolveToExpectedRow(
    method: str, path: str, expected: object
) -> None:
    assert resolve_requirement(method, path) == expected


@pytest.mark.parametrize(
    ("method", "path", "expected"),
    [
        ("GET", "/api/locations/mine", READ),
        ("POST", "/api/locations", EDIT),
        ("PUT", "/api/locations/x", EDIT),
        ("DELETE", "/api/locations/x", EDIT),
        ("GET", "/api/localities", READ),
        ("GET", "/api/events/mine", READ),
        ("GET", "/api/events/attending", READ),
        ("GET", "/api/public/events/x", "PUBLIC"),
        ("PATCH", "/api/events/x", EDIT),
        ("DELETE", "/api/events/x", EDIT),
        ("POST", "/api/events", EDIT),
        ("POST", "/api/events/x/banner", EDIT),
        ("POST", "/api/events/x/attendances", EDIT),
        ("POST", "/api/events/x/attendances/withdraw", EDIT),
    ],
)
def test_resolveRequirement_locationRows_resolveToExpectedRowNotCatchAll(
    method: str, path: str, expected: object
) -> None:
    requirement = resolve_requirement(method, path)
    assert requirement == expected
    assert requirement != "AUTHENTICATED"


def test_matrix_inventoryLocationRow_isRemoved() -> None:
    assert not any("mine/location" in entry.pattern.pattern for entry in AUTHORIZATION_MATRIX)


async def test_adminLoginToken_carriesEdit(client: AsyncClient, db_session: AsyncSession) -> None:
    """An ADMIN deletes any Circle through the EDIT-gated DELETE route, so
    the ADMIN login token must also carry EDIT."""
    email = "matrix.admin@example.com"
    registered = await client.post(
        "/api/auth/register", json={"role": "GUEST", "email": email, "password": "secret123"}
    )
    assert registered.status_code == 201
    await db_session.execute(
        text(
            "INSERT INTO user_permissions (user_id, permission) "
            "SELECT u.id, 'ADMIN' FROM users u "
            "JOIN user_profiles p ON p.account_user_id = u.id WHERE p.email = :email"
        ),
        {"email": email},
    )
    await db_session.commit()

    login = await client.post("/api/auth/login", json={"email": email, "password": "secret123"})

    claims = jwt.decode(login.json()["token"], options={"verify_signature": False})
    assert {"ADMIN", "EDIT"} <= set(claims["permissions"])


def _first_match_without(method: str, path: str, removed_pattern: str) -> MatrixEntry:
    remaining = [e for e in AUTHORIZATION_MATRIX if e.pattern.pattern != removed_pattern]
    assert len(remaining) == len(AUTHORIZATION_MATRIX) - 1
    return next(
        e for e in remaining if (e.methods is None or method in e.methods) and e.pattern.match(path)
    )


@pytest.mark.parametrize(
    "path",
    [
        "/api/public/organizers/x/items",
        f"/api/public/parties/{uuid.uuid4()}/items",
        f"/api/public/parties/{uuid.uuid4()}",
        "/api/public/organizers/x/meetings",
        f"/api/public/parties/{uuid.uuid4()}/meetings",
        f"/api/public/items/{uuid.uuid4()}/details",
        f"/api/public/items/{uuid.uuid4()}/actions",
        "/api/public/search",
        "/api/public/items",
    ],
)
def test_resolveRequirement_itemsPageReadRoutes_resolveToPublic(path: str) -> None:
    assert resolve_requirement("GET", path) == "PUBLIC"


def test_matrix_removedReservationRows_absent() -> None:
    """The old term/event take/propose rows are gone; the GET term-item-listings
    rows and the swap-proposal/reservation action rows stay."""
    patterns = {(entry.methods, entry.pattern.pattern) for entry in AUTHORIZATION_MATRIX}
    for removed in (
        r"^/api/term-item-listings(/.*)?$",
        r"^/api/term-item-listings/[^/]+/propose$",
        r"^/api/events/[^/]+/items/[^/]+/(take|propose)$",
    ):
        assert not any(
            pattern == removed and methods is not None and "POST" in methods
            for methods, pattern in patterns
        ), removed
    for action in ("take", "propose"):
        event_path = f"/api/events/{uuid.uuid4()}/items/{uuid.uuid4()}/{action}"
        assert resolve_requirement("POST", event_path) == "AUTHENTICATED"
        assert resolve_requirement("POST", f"/api/term-item-listings/x/{action}") == "AUTHENTICATED"
    assert resolve_requirement("GET", "/api/term-item-listings/x/swap-proposals") == READ
    assert resolve_requirement("POST", "/api/swap-proposals/x/accept") == EDIT
    assert resolve_requirement("POST", "/api/swap-proposals/x/reject") == EDIT
    assert resolve_requirement("POST", "/api/reservations/x/confirm-transaction") == EDIT
    assert resolve_requirement("POST", "/api/reservations/x/cancel-transaction") == EDIT
    assert resolve_requirement("POST", f"/api/events/{uuid.uuid4()}/attendances") == EDIT


def test_matrix_swapProposalWithdrawRow88_followsRow63AsEdit() -> None:
    """Row 88 (the proposer's withdraw) sits right after row 63 (reject):
    POST only, EDIT or `mcp:edit` like accept/reject."""
    patterns = [entry.pattern.pattern for entry in AUTHORIZATION_MATRIX]
    row_63 = patterns.index(r"^/api/swap-proposals/[^/]+/reject$")
    row_88 = AUTHORIZATION_MATRIX[row_63 + 1]

    assert row_88.pattern.pattern == r"^/api/swap-proposals/[^/]+/withdraw$"
    assert row_88.methods == frozenset({"POST"})
    assert row_88.requirement == EDIT
    assert resolve_requirement("POST", "/api/swap-proposals/x/withdraw") == EDIT
    assert resolve_requirement("GET", "/api/swap-proposals/x/withdraw") == "AUTHENTICATED"


def test_resolveRequirement_withoutPublicPrefixRow_publicReadsNeedLogin() -> None:
    """Guards placement: the single `/api/public/` row is what keeps these
    reads anonymous; without it they fall to the catch-all."""
    first_match = _first_match_without("GET", "/api/public/parties/p1/items", r"^/api/public/.*$")
    assert first_match.requirement == "AUTHENTICATED"


@pytest.mark.parametrize(
    ("path", "expected"),
    [
        ("/api/inventory-items/i1", READ),
        ("/api/inventory-items/i1/details", READ),
        ("/api/inventory-items/mine", READ),
        ("/api/groups/public/x", READ),
        ("/api/groups/public/organizers/x", READ),
        ("/api/organizations/public/x", READ),
        ("/api/events/x", "AUTHENTICATED"),
        ("/api/items/i1/actions", "AUTHENTICATED"),
    ],
)
def test_resolveRequirement_oldPublicPaths_areNoLongerPublic(path: str, expected: object) -> None:
    assert resolve_requirement("GET", path) == expected


@pytest.mark.parametrize("action", ["take", "propose"])
def test_resolveRequirement_itemTakeOrPropose_requiresEdit(action: str) -> None:
    assert resolve_requirement("POST", f"/api/items/{uuid.uuid4()}/{action}") == EDIT
    assert resolve_requirement("POST", f"/api/items/{uuid.uuid4()}/{action}/x") == "AUTHENTICATED"


def test_resolveRequirement_postItemsPageReadRoutes_areNotPublic() -> None:
    assert resolve_requirement("POST", "/api/public/organizers/x/items") != "PUBLIC"
    assert resolve_requirement("POST", "/api/public/items/i1/details") != "PUBLIC"
    assert resolve_requirement("POST", "/api/public/items/i1/actions") != "PUBLIC"


def test_resolveRequirement_termPresencePut_resolvesToRow70EditAheadOfRows26And27() -> None:
    """Row 70: the organizer's presence PUT needs EDIT/mcp:edit. Rows 26-27
    cover only GET/POST, so without it the PUT would fall to the
    AUTHENTICATED catch-all; it is declared ahead of them."""
    path = "/api/groups/g1/terms/t1/attendees/p1/presence"
    assert resolve_requirement("PUT", path) == EDIT
    assert resolve_requirement("GET", "/api/groups/g1/terms/t1/attendance") == READ
    patterns = [entry.pattern.pattern for entry in AUTHORIZATION_MATRIX]
    row_70 = patterns.index(r"^/api/groups/[^/]+/terms/[^/]+/attendees/[^/]+/presence$")
    assert row_70 < patterns.index(r"^/api/groups(/.*)?$")


_PAYMENT_PATTERN = r"^/api/groups/[^/]+/terms/[^/]+/attendees/[^/]+/payment$"


def test_resolveRequirement_termPaymentPut_resolvesToRow71EditAheadOfRows26And27() -> None:
    """Row 71: the organizer's payment PUT needs EDIT/mcp:edit instead of
    falling to the AUTHENTICATED catch-all; it sits right after row 70."""
    path = "/api/groups/g1/terms/t1/attendees/p1/payment"
    assert resolve_requirement("PUT", path) == EDIT
    patterns = [entry.pattern.pattern for entry in AUTHORIZATION_MATRIX]
    row_70 = patterns.index(r"^/api/groups/[^/]+/terms/[^/]+/attendees/[^/]+/presence$")
    row_71 = patterns.index(_PAYMENT_PATTERN)
    assert row_71 == row_70 + 1
    assert row_71 < patterns.index(r"^/api/groups(/.*)?$")


def test_resolveRequirement_row71_matchesOnlyPaymentPut() -> None:
    row_71 = next(e for e in AUTHORIZATION_MATRIX if e.pattern.pattern == _PAYMENT_PATTERN)
    assert row_71.methods == frozenset({"PUT"})
    assert row_71.requirement == EDIT
    payment = "/api/groups/g1/terms/t1/attendees/p1/payment"
    assert resolve_requirement("GET", payment) == READ
    assert resolve_requirement("POST", payment) == EDIT
    assert resolve_requirement("PATCH", payment) == "AUTHENTICATED"
    assert resolve_requirement("PUT", payment + "/x") == "AUTHENTICATED"
    assert (
        resolve_requirement("PUT", "/api/groups/g1/terms/t1/attendees/p1/paid") == "AUTHENTICATED"
    )
    assert resolve_requirement("PUT", "/api/groups/g1/terms/t1/attendees/p1/presence") == EDIT
    assert resolve_requirement("GET", "/api/groups/g1/terms/t1/attendees") == READ
