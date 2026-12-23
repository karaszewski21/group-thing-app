"""Slug generation for an Organization's public page
(`domena.pl/<slug>`, see `PublicOrganizationPage` on the frontend), and the
subdomain rule (`<slug>.domena.pl`) shared with `routing/subdomains.ts`
through `tests/data/subdomain_cases.json`.

`RESERVED_SLUGS` is a manually-maintained allowlist of every top-level path
segment the frontend route tree (`src/app`, mirrored in
`routing/reservedSlugs.ts`) already owns — an organizer can never register
one of these as their Organization's slug, since the public organization
page is the dynamic `[organizationSlug]` segment and every static segment
wins over it, so a colliding slug would otherwise be permanently
unreachable (shadowed by the real page). Update this set whenever a new
top-level route is added under `src/app`.
"""

from __future__ import annotations

import ipaddress
import re
import unicodedata
from dataclasses import dataclass
from urllib.parse import urlsplit

RESERVED_SLUGS: frozenset[str] = frozenset(
    {
        # Top-level frontend routes (`src/app`, `routing/reservedSlugs.ts`)
        # — keep in sync. "home" is the internal rewrite target of `/` for
        # cookie holders (`proxy.ts`).
        "home",
        "login",
        "register",
        "oauth2",
        "krag",
        "panel",
        "onboarding",
        # Panel sections and the other logged-in pages, mounted at the top
        # level (`/items`, `/messages`, `/groups/:id`, …).
        "meetings",
        "items",
        "podarki",
        "profile",
        "settings",
        "places",
        "family",
        "account",
        "search",
        "wanted",
        # The old own-points page, now a redirect to `/about/points`
        # (`proxy.ts`); kept so no Organization takes the URL.
        "points",
        # The own plan and its usage (`/plan`).
        "plan",
        # The own scene library (`/scenes`, `/scenes/new`, `/scenes/<id>`).
        "scenes",
        # The public `/about/...` pages (`/about/points`).
        "about",
        # The privacy policy (`/privacy`).
        "privacy",
        # Pomoc, Regulamin i Polityka cookies (`/pomoc`, `/regulamin`, `/cookies`).
        "pomoc",
        "regulamin",
        "cookies",
        # The e-mail link pages (`/verify-email`, `/reset-password`, `/unsubscribe`).
        "verify-email",
        "reset-password",
        "unsubscribe",
        "add",
        "messages",
        "groups",
        "events",
        "organization",
        "product",
        "products",
        "categories",
        "moderation",
        "plugins",
        # Second-segment organizer routes (`/:slug/product/:id`,
        # `/:slug/group/...`, `/:slug/event/:id`) — reserved
        # so an organization slug never reads like one of those path segments
        # ("product" and "terms" are listed elsewhere).
        "group",
        "event",
        # `/terms/...` panel routes and `/api/public/groups/{group_id}/access`.
        "access",
        "terms",
        # Backend/static namespaces and other names that must never be
        # shadowed by a public organization page.
        "api",
        "assets",
        "static",
        "favicon.ico",
        "index.html",
        "admin",
        "app",
        "public",
        "www",
        "mine",
        "",
        # DNS and infrastructure labels — a slug is also a subdomain label
        # (`<slug>.domena.pl`), so these never become Organization pages.
        "mail",
        "mx",
        "smtp",
        "imap",
        "pop",
        "pop3",
        "ftp",
        "cdn",
        "dev",
        "staging",
        "test",
        "ns1",
        "ns2",
        "autodiscover",
        "autoconfig",
        "webmail",
        "status",
        "docs",
        "email",
        "www2",
        "m",
        # Typical mail/ESP sending and tracking labels.
        "mg",
        "mta",
        "bounce",
        "bounces",
        "em",
        "link",
        "links",
        "track",
        "click",
        "url",
        "send",
        "mailgun",
        "newsletter",
        # The static icon folder (`public/icons/`).
        "icons",
    }
)

MAX_SLUG_LENGTH = 63
"""The DNS label limit, so every new slug can be a subdomain."""

_DNS_LABEL = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")
_HYPHENATED_UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
_CIRCLE_PSEUDO_SLUG = re.compile(r"^k-[0-9a-f]{12}$")
_DEFAULT_PORTS = {"http": 80, "https": 443}

_POLISH_TRANSLATION = str.maketrans(
    "ąćęłńóśźżĄĆĘŁŃÓŚŹŻ",
    "acelnoszzACELNOSZZ",
)


def slugify(name: str) -> str:
    """Lowercase, ASCII-only, hyphen-separated slug derived from `name`.
    Never returns an empty string (falls back to "organizacja") or a
    reserved word on its own — callers are still responsible for the
    uniqueness/reserved-word collision loop (see
    `service._generate_unique_slug`), since this function has no DB
    access and can't check either."""
    value = name.translate(_POLISH_TRANSLATION)
    value = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode("ascii")
    value = value.lower()
    value = re.sub(r"[^a-z0-9]+", "-", value).strip("-")
    value = value[:MAX_SLUG_LENGTH].rstrip("-")
    return value or "organizacja"


def is_circle_pseudo_slug(slug: str) -> bool:
    """`k-<12 hex>` is the shape of a circle's pseudo-slug."""
    return _CIRCLE_PSEUDO_SLUG.fullmatch(slug) is not None


def has_subdomain(slug: str) -> bool:
    """Whether the Organization is served at `<slug>.<base host>`. Checks
    the hyphenated UUID form only (as the frontend does), so a 32-hex slug
    without hyphens still gets a subdomain."""
    return (
        _DNS_LABEL.fullmatch(slug) is not None
        and slug not in RESERVED_SLUGS
        and _HYPHENATED_UUID.fullmatch(slug) is None
        and not is_circle_pseudo_slug(slug)
    )


@dataclass(frozen=True)
class PublicHost:
    """`APP_PUBLIC_BASE_URL` parsed for subdomain links. `port` is empty for
    the scheme's default port; every field is empty when the feature is off."""

    enabled: bool
    scheme: str
    hostname: str
    port: str
    origin: str
    cookie_domain: str | None


DISABLED_PUBLIC_HOST = PublicHost(
    enabled=False, scheme="", hostname="", port="", origin="", cookie_domain=None
)


def _is_ip_literal(hostname: str) -> bool:
    try:
        ipaddress.ip_address(hostname)
    except ValueError:
        return False
    return True


def public_host(base_url: str) -> PublicHost:
    """Subdomains are on only for an http(s) base whose hostname has a dot
    and is neither `localhost` nor an IP literal."""
    try:
        parts = urlsplit(base_url.strip())
        port_number = parts.port
    except ValueError:
        return DISABLED_PUBLIC_HOST
    hostname = (parts.hostname or "").lower()
    if (
        parts.scheme not in _DEFAULT_PORTS
        or "." not in hostname
        or hostname == "localhost"
        or _is_ip_literal(hostname)
    ):
        return DISABLED_PUBLIC_HOST
    port = "" if port_number in (None, _DEFAULT_PORTS[parts.scheme]) else str(port_number)
    origin = f"{parts.scheme}://{hostname}" + (f":{port}" if port else "")
    return PublicHost(
        enabled=True,
        scheme=parts.scheme,
        hostname=hostname,
        port=port,
        origin=origin,
        cookie_domain=hostname,
    )
