"""The ADMIN account list `GET /api/admin/users` (matrix row 98): access,
response shape, search and paging, and a statement count that does not grow
with the page."""

from __future__ import annotations

from typing import Any

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from app.core.authorization_matrix import resolve_requirement
from app.core.pagination import PageParams
from app.users import admin_reads
from tests.conftest import count_queries
from tests.test_category_tree import _admin, _register

URL = "/api/admin/users"
ACCOUNT_KEYS = {
    "party_id",
    "display_name",
    "email",
    "email_verified",
    "has_password",
    "has_google",
    "permissions",
    "organization",
    "created_at",
}


def test_matrixRow98_adminUsersGet_adminOnly() -> None:
    assert resolve_requirement("GET", URL) == ("ADMIN",)
    assert resolve_requirement("POST", URL) == "AUTHENTICATED"


async def _list(client: AsyncClient, headers: dict[str, str], **params: Any) -> dict[str, Any]:
    response = await client.get(URL, params=params, headers=headers)
    assert response.status_code == 200, response.text
    return dict(response.json())


async def test_listAccounts_nonAdminAndGuest_refused(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers = await _register(client, "accounts-user@example.com")

    assert (await client.get(URL, headers=headers)).status_code == 403
    assert (await client.get(URL)).status_code == 401


async def test_listAccounts_admin_returnsExactKeysWithPermissionsAndOrganization(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    admin = await _admin(client, db_session, "accounts-admin@example.com")
    owner = await _register(client, "accounts-owner@example.com")
    founded = await client.post(
        "/api/organizations/mine", json={"name": "Fundacja Kont"}, headers=owner
    )
    assert founded.status_code == 201, founded.text

    page = await _list(client, admin, q="accounts-")

    assert set(page) == {"items", "total", "page", "size"}
    assert page["total"] == 2
    by_email = {item["email"]: item for item in page["items"]}
    assert [set(item) for item in page["items"]] == [ACCOUNT_KEYS, ACCOUNT_KEYS]
    assert [item["email"] for item in page["items"]] == [
        "accounts-owner@example.com",
        "accounts-admin@example.com",
    ]
    admin_row = by_email["accounts-admin@example.com"]
    owner_row = by_email["accounts-owner@example.com"]
    assert "ADMIN" in admin_row["permissions"]
    assert "ADMIN" not in owner_row["permissions"]
    assert admin_row["has_password"] is True
    assert admin_row["has_google"] is False
    assert admin_row["organization"] is None
    assert owner_row["organization"]["name"] == "Fundacja Kont"
    assert owner_row["organization"]["slug"]


async def test_listAccounts_search_matchesNameOrEmailCaseInsensitive(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    admin = await _admin(client, db_session, "search-admin@example.com")
    await _register(client, "Zofia.Szukana@example.com")

    by_email = await _list(client, admin, q="ZOFIA.szukana")
    wildcard = await _list(client, admin, q="%")

    assert [item["email"] for item in by_email["items"]] == ["zofia.szukana@example.com"]
    assert wildcard["total"] == 0


async def test_listAccounts_paging_constantStatements(
    client: AsyncClient, db_session: AsyncSession, engine: AsyncEngine
) -> None:
    admin = await _admin(client, db_session, "paging-admin@example.com")
    for index in range(3):
        await _register(client, f"paging-{index}@example.com")

    second = await _list(client, admin, q="paging-", page=2, size=2)
    db_session.expunge_all()
    with count_queries(engine) as one_row:
        await admin_reads.list_accounts(db_session, "paging-0", PageParams(page=1, size=20))
    db_session.expunge_all()
    with count_queries(engine) as four_rows:
        await admin_reads.list_accounts(db_session, "paging-", PageParams(page=1, size=20))

    assert (second["total"], second["page"], second["size"], len(second["items"])) == (4, 2, 2, 2)
    assert len(one_row) == len(four_rows) == 4
