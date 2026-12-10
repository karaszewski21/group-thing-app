"""Anti-corruption layer over `app.organizations`: the ONLY `app.email` module
that knows an Organization's subdomain rule. It reads no database: every
top-level app route is reserved and person paths are UUID-shaped, so any
other first path segment is an Organization slug."""

from __future__ import annotations

import re

from app.config import settings
from app.organizations.slugs import has_subdomain, public_host

__all__ = ["public_link_url"]

_FIRST_SEGMENT = re.compile(r"/([^/?#]*)")
"""The first path segment, cut at `/`, `?` or `#` (`splitPath` in
`routing/subdomains.ts`)."""


def public_link_url(path: str) -> str:
    """The absolute URL of an app path (`/...`): an Organization path on its
    subdomain when the feature is on, everything else on the apex."""
    base_url = (settings.app_public_base_url or "").rstrip("/")
    host = public_host(base_url)
    match = _FIRST_SEGMENT.match(path)
    segment = match.group(1) if match else ""
    if host.enabled and has_subdomain(segment):
        port = f":{host.port}" if host.port else ""
        rest = path[len(segment) + 1 :]
        if not rest.startswith("/"):
            rest = "/" + rest
        return f"{host.scheme}://{segment}.{host.hostname}{port}{rest}"
    return base_url + path
