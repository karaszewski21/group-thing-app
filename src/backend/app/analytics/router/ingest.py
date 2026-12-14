"""`POST /api/visits` — the page-view beacon (matrix row 95, PUBLIC)."""

from __future__ import annotations

from fastapi import APIRouter, Request, Response, status

from app.config import settings
from app.core.auth_deps import get_current_principal

from ..application.ingest import ingest_page_view
from ..schemas import PageViewRequest

router = APIRouter(tags=["analytics"])

_BEARER_PREFIX = "Bearer "


async def _bearer_username(request: Request) -> str | None:
    """The caller's username from a valid `Authorization: Bearer` token only;
    an invalid token, a `_token` parameter or the cookie make it anonymous."""
    if not request.headers.get("Authorization", "").startswith(_BEARER_PREFIX):
        return None
    principal = await get_current_principal(request)
    return principal.username if principal is not None else None


@router.post("/api/visits", status_code=status.HTTP_204_NO_CONTENT)
async def record_visit(body: PageViewRequest, request: Request) -> Response:
    """Always 204 for a valid body, whether the view was recorded, dropped or
    failed; nothing is recorded while `ANALYTICS_ENABLED` is false."""
    if settings.analytics_enabled:
        await ingest_page_view(
            body,
            username=await _bearer_username(request),
            user_agent=request.headers.get("User-Agent"),
            request_host=request.url.hostname,
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT, headers={"Cache-Control": "no-store"})
