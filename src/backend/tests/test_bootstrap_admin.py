"""`BOOTSTRAP_ADMIN_EMAILS`: a listed, verified email gets ADMIN at login."""

from __future__ import annotations

import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.core.security import decode_token

_PASSWORD = "secret123"


async def _register(client: AsyncClient, email: str) -> None:
    response = await client.post(
        "/api/auth/register", json={"role": "GUEST", "email": email, "password": _PASSWORD}
    )
    assert response.status_code == 201


async def _verify(db_session: AsyncSession, email: str) -> None:
    await db_session.execute(
        text("UPDATE user_profiles SET email_verified_at = now() WHERE email = :email"),
        {"email": email},
    )
    await db_session.commit()


async def _login_permissions(client: AsyncClient, email: str) -> list[str]:
    response = await client.post("/api/auth/login", json={"email": email, "password": _PASSWORD})
    assert response.status_code == 200
    return sorted(decode_token(response.json()["token"], settings.jwt_secret)["permissions"])


async def test_login_listedVerifiedEmail_grantsAdminOnce(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "bootstrap_admin_emails", " other@example.com, Boss@Example.com ")
    await _register(client, "boss@example.com")
    await _verify(db_session, "boss@example.com")

    assert await _login_permissions(client, "boss@example.com") == ["ADMIN", "EDIT", "READ"]
    assert await _login_permissions(client, "boss@example.com") == ["ADMIN", "EDIT", "READ"]


async def test_login_listedUnverifiedEmail_noAdmin(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "bootstrap_admin_emails", "squatter@example.com")
    await _register(client, "squatter@example.com")

    assert await _login_permissions(client, "squatter@example.com") == ["EDIT", "READ"]


async def test_login_verifiedEmailNotListed_noAdmin(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "bootstrap_admin_emails", "boss@example.com")
    await _register(client, "someone@example.com")
    await _verify(db_session, "someone@example.com")

    assert await _login_permissions(client, "someone@example.com") == ["EDIT", "READ"]
