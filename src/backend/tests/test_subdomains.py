"""`has_subdomain`, `public_host` and the e-mail `public_link_url` against
the shared case table `tests/data/subdomain_cases.json`, which the frontend
suite asserts too."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from app.config import settings
from app.email.infrastructure.organizations_acl import public_link_url
from app.organizations.slugs import has_subdomain, public_host

_CASES: dict[str, list[dict[str, Any]]] = json.loads(
    (Path(__file__).parent / "data" / "subdomain_cases.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("case", _CASES["slugs"], ids=lambda case: case["slug"] or "<empty>")
def test_hasSubdomain_caseTableSlug_matchesExpected(case: dict[str, Any]) -> None:
    assert has_subdomain(case["slug"]) is case["has_subdomain"]


@pytest.mark.parametrize("case", _CASES["hosts"], ids=lambda case: case["base_url"] or "<empty>")
def test_publicHost_caseTableBaseUrl_matchesExpected(case: dict[str, Any]) -> None:
    host = public_host(case["base_url"])

    assert {
        "enabled": host.enabled,
        "scheme": host.scheme,
        "hostname": host.hostname,
        "port": host.port,
        "origin": host.origin,
        "cookie_domain": host.cookie_domain,
    } == {key: value for key, value in case.items() if key != "base_url"}


@pytest.mark.parametrize(
    "case", _CASES["links"], ids=lambda case: f"{case['base_url']}{case['path']}"
)
def test_publicLinkUrl_caseTableLink_matchesFrontendPublicUrl(
    case: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "app_public_base_url", case["base_url"])

    assert public_link_url(case["path"]) == case["url"]
