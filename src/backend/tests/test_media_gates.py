"""Structural gates for media: neither the media nor the organizations package
may depend on the moderation service (the dependency runs the other way, via
the moderation subject map), media never imports the groups package (the
groups ACL calls into media), and the public read model must validate from a
bare ORM `Organization` with empty media defaults."""

from __future__ import annotations

import ast
import uuid
from pathlib import Path

from app.organizations.models import Organization
from app.organizations.schemas import PublicOrganizationResponse
from tests.conftest import BACKEND_ROOT

PACKAGES = (BACKEND_ROOT / "app" / "media", BACKEND_ROOT / "app" / "organizations")
FORBIDDEN_MODULE = "app.moderation.service"


def _imported_modules(source: Path) -> set[str]:
    modules: set[str] = set()
    for node in ast.walk(ast.parse(source.read_text(encoding="utf-8"))):
        if isinstance(node, ast.Import):
            modules.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
            modules.add(node.module)
            modules.update(f"{node.module}.{alias.name}" for alias in node.names)
    return modules


def test_mediaAndOrganizationsModules_doNotImportModerationService() -> None:
    offenders = {
        f"{package.name}/{path.name}"
        for package in PACKAGES
        for path in package.glob("*.py")
        if FORBIDDEN_MODULE in _imported_modules(path)
    }

    assert (BACKEND_ROOT / "app" / "media" / "service.py").exists()
    assert offenders == set()


def test_mediaModule_doesNotImportGroups() -> None:
    offenders = {
        path.name
        for path in (BACKEND_ROOT / "app" / "media").glob("*.py")
        if any(
            module == "app.groups" or module.startswith("app.groups.")
            for module in _imported_modules(path)
        )
    }

    assert offenders == set()


def test_publicOrganizationResponse_modelValidateOrm_defaultsMedia() -> None:
    organization = Organization(
        party_id=uuid.uuid4(),
        slug="gates-org",
        name="Gates Org",
        page_layout="CLASSIC",
    )

    response = PublicOrganizationResponse.model_validate(organization)

    assert response.logo is None
    assert response.avatar is None
    assert response.cover is None
    assert response.gallery == []
