"""Import boundary of the read-only page modules `app.pages` and
`app.search` and of `app.wants`: only `app/main.py` imports them, their code outside
`infrastructure/` reaches no other context (`domain/` only itself), and their
ACLs never import their own schemas. `app.points` is imported only by
`app/main.py` and the two consumer ACLs, under the same inner rules.
`app.email` is imported only by `app/main.py` and the notifications and auth
`email_acl.py`; outside `infrastructure/` it reaches only `app.core`, `app.db`,
`app.config` and itself, never `app.notifications`. The compute-only
`app.embeddings` imports only `app.config` and `app.core`. `app.scenes` is
imported only by `app/main.py` and the four consumer `scenes_acl.py` files and
never imports `app.settings`. `app.settings` is imported only by `app/main.py`
(the per-account limits moved to `app.plans`); its code outside
`infrastructure/` stays within its own allowed packages. The leaf `app.plans`
is imported only by `app/main.py` and the consumer `plans_acl.py` files
(groups, scenes, pages), which are the only way those modules reach a plan
limit; outside `infrastructure/` it reaches only `app.core`, `app.db` and
itself, its `infrastructure/` also `app.organizations`, and it never imports
`app.groups`, `app.scenes`, `app.pages` or `app.settings`. `app.analytics` is
imported only by `app/main.py` and the producer `analytics_acl.py` files
(auth, users, search, pages); outside `infrastructure/` it reaches only
`app.core`, `app.db`, `app.config` and itself, and its `infrastructure/`
reads other contexts through Core table refs, importing no other module
but the leadership rule `app.groups.infrastructure.membership`.
Imports are read from the AST, so docstrings and comments that mention a
module do not count."""

from __future__ import annotations

import ast
import uuid
from collections.abc import Iterator
from pathlib import Path

import pytest

_APP_ROOT = Path(__file__).resolve().parents[1] / "app"
MODULES = ("pages", "search", "wants")


def _module_name(path: Path) -> str:
    parts = path.relative_to(_APP_ROOT.parent).with_suffix("").parts
    if parts[-1] == "__init__":
        parts = parts[:-1]
    return ".".join(parts)


def _package_of(path: Path) -> str:
    module = _module_name(path)
    return module if path.name == "__init__.py" else module.rpartition(".")[0]


def _imported_modules(path: Path) -> Iterator[str]:
    package = _package_of(path)
    for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
        if isinstance(node, ast.Import):
            yield from (alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom):
            base = node.module or ""
            if node.level:
                anchor = package.rsplit(".", node.level - 1)[0]
                base = f"{anchor}.{base}" if base else anchor
            for alias in node.names:
                yield base if alias.name == "*" else f"{base}.{alias.name}"


def _matches(module: str, package: str) -> bool:
    return module == package or module.startswith(f"{package}.")


def _app_imports(path: Path) -> set[str]:
    return {module for module in _imported_modules(path) if _matches(module, "app")}


@pytest.mark.parametrize("name", MODULES)
def test_appModules_importingModule_onlyMain(name: str) -> None:
    root = _APP_ROOT / name
    importers = sorted(
        str(path.relative_to(_APP_ROOT).as_posix())
        for path in _APP_ROOT.rglob("*.py")
        if not path.is_relative_to(root)
        and any(_matches(module, f"app.{name}") for module in _app_imports(path))
    )

    assert importers == ["main.py"]


@pytest.mark.parametrize("name", MODULES)
def test_moduleCode_outsideInfrastructure_importsOnlyAllowedPackages(name: str) -> None:
    root = _APP_ROOT / name
    offenders = []
    for path in sorted(root.rglob("*.py")):
        if path.is_relative_to(root / "infrastructure"):
            continue
        allowed = (
            (f"app.{name}.domain",)
            if path.is_relative_to(root / "domain")
            else ("app.core", "app.db", "app.storage", f"app.{name}")
        )
        offenders.extend(
            f"{path.relative_to(_APP_ROOT).as_posix()}: {module}"
            for module in sorted(_app_imports(path))
            if not any(_matches(module, package) for package in allowed)
        )

    assert offenders == []


@pytest.mark.parametrize("name", MODULES)
def test_moduleAcls_importingOwnSchemas_none(name: str) -> None:
    offenders = sorted(
        f"{path.relative_to(_APP_ROOT).as_posix()}: {module}"
        for path in (_APP_ROOT / name / "infrastructure").rglob("*.py")
        for module in _app_imports(path)
        if _matches(module, f"app.{name}.schemas")
    )

    assert offenders == []


_POINTS_IMPORTERS = {
    "main.py",
    "groups/infrastructure/points_acl.py",
    "inventory/infrastructure/points_acl.py",
}


def test_pointsModule_importingModule_exactlyMainAndConsumerAcls() -> None:
    root = _APP_ROOT / "points"
    importers = {
        str(path.relative_to(_APP_ROOT).as_posix())
        for path in _APP_ROOT.rglob("*.py")
        if not path.is_relative_to(root)
        and any(_matches(module, "app.points") for module in _app_imports(path))
    }

    assert importers == _POINTS_IMPORTERS


def test_pointsCode_outsideInfrastructure_importsOnlyAllowedPackages() -> None:
    root = _APP_ROOT / "points"
    offenders = []
    for path in sorted(root.rglob("*.py")):
        if path.is_relative_to(root / "infrastructure"):
            continue
        allowed = (
            ("app.points.domain",)
            if path.is_relative_to(root / "domain")
            else ("app.core", "app.db", "app.points")
        )
        offenders.extend(
            f"{path.relative_to(_APP_ROOT).as_posix()}: {module}"
            for module in sorted(_app_imports(path))
            if not any(_matches(module, package) for package in allowed)
        )

    assert offenders == []


_EMAIL_IMPORTERS = {
    "main.py",
    "notifications/infrastructure/email_acl.py",
    "auth/infrastructure/email_acl.py",
}


def test_emailModule_importingModule_exactlyMainAndConsumerAcls() -> None:
    root = _APP_ROOT / "email"
    importers = {
        str(path.relative_to(_APP_ROOT).as_posix())
        for path in _APP_ROOT.rglob("*.py")
        if not path.is_relative_to(root)
        and any(_matches(module, "app.email") for module in _app_imports(path))
    }

    assert importers == _EMAIL_IMPORTERS


def test_emailCode_outsideInfrastructure_importsOnlyAllowedPackages() -> None:
    root = _APP_ROOT / "email"
    allowed = ("app.core", "app.db", "app.config", "app.email")
    offenders = [
        f"{path.relative_to(_APP_ROOT).as_posix()}: {module}"
        for path in sorted(root.rglob("*.py"))
        if not path.is_relative_to(root / "infrastructure")
        for module in sorted(_app_imports(path))
        if not any(_matches(module, package) for package in allowed)
    ]

    assert offenders == []


def test_embeddingsModule_imports_onlyConfigCoreAndItself() -> None:
    offenders = sorted(
        f"{path.relative_to(_APP_ROOT).as_posix()}: {module}"
        for path in (_APP_ROOT / "embeddings").rglob("*.py")
        for module in _app_imports(path)
        if not any(_matches(module, p) for p in ("app.config", "app.core", "app.embeddings"))
    )

    assert offenders == []


def test_searchLinks_termAndEventPaths_matchPagesLinks() -> None:
    # The boundary keeps search from importing `app.pages`, so it holds copies.
    from app.pages.domain import links as pages_links
    from app.search.domain import links as search_links

    slug, group_id, term_id, event_id = "zielony-krag", uuid.uuid4(), uuid.uuid4(), uuid.uuid4()

    term = search_links.term_path(slug, group_id, term_id)
    event = search_links.event_path(slug, event_id)

    assert term == pages_links.term_path(slug, group_id, term_id)
    assert event == pages_links.event_path(slug, event_id)


def test_wantsLinks_productPath_matchesSearchLinks() -> None:
    # The boundary keeps wants from importing `app.search`, so it holds a copy.
    from app.search.domain import links as search_links
    from app.wants.domain import links as wants_links

    slug, item_id = "zielony-krag", uuid.uuid4()

    assert wants_links.product_path(slug, item_id) == search_links.product_path(slug, item_id)


_SETTINGS_IMPORTERS = {"main.py"}
_SETTINGS_ALLOWED = ("app.core", "app.db", "app.storage", "app.outbox", "app.settings")


def test_settingsModule_importingModule_exactlyMain() -> None:
    root = _APP_ROOT / "settings"
    importers = {
        str(path.relative_to(_APP_ROOT).as_posix())
        for path in _APP_ROOT.rglob("*.py")
        if not path.is_relative_to(root)
        and any(_matches(module, "app.settings") for module in _app_imports(path))
    }
    offenders = []
    for path in sorted(root.rglob("*.py")):
        allowed = (
            (*_SETTINGS_ALLOWED, "app.scenes")
            if path.is_relative_to(root / "infrastructure")
            else _SETTINGS_ALLOWED
        )
        offenders.extend(
            f"{path.relative_to(_APP_ROOT).as_posix()}: {module}"
            for module in sorted(_app_imports(path))
            if not any(_matches(module, package) for package in allowed)
        )

    assert importers == _SETTINGS_IMPORTERS
    assert offenders == []


# The full allowlist: the consumer ACLs may be added later, never others.
_SCENES_IMPORTERS = {
    "main.py",
    "groups/infrastructure/scenes_acl.py",
    "search/infrastructure/scenes_acl.py",
    "pages/infrastructure/scenes_acl.py",
    "settings/infrastructure/scenes_acl.py",
}


def test_scenesModule_importingModule_mainAndConsumerAclsOnly() -> None:
    root = _APP_ROOT / "scenes"
    importers = {
        str(path.relative_to(_APP_ROOT).as_posix())
        for path in _APP_ROOT.rglob("*.py")
        if not path.is_relative_to(root)
        and any(_matches(module, "app.scenes") for module in _app_imports(path))
    }

    assert "main.py" in importers
    assert importers <= _SCENES_IMPORTERS


def test_scenesCode_outsideInfrastructure_importsOnlyAllowedPackages() -> None:
    root = _APP_ROOT / "scenes"
    offenders = []
    for path in sorted(root.rglob("*.py")):
        if path.is_relative_to(root / "infrastructure"):
            continue
        allowed = (
            ("app.scenes.domain",)
            if path.is_relative_to(root / "domain")
            else ("app.core", "app.db", "app.storage", "app.outbox", "app.scenes")
        )
        offenders.extend(
            f"{path.relative_to(_APP_ROOT).as_posix()}: {module}"
            for module in sorted(_app_imports(path))
            if not any(_matches(module, package) for package in allowed)
        )

    assert offenders == []


def test_scenesAcls_importingOwnSchemasOrSettings_none() -> None:
    offenders = sorted(
        f"{path.relative_to(_APP_ROOT).as_posix()}: {module}"
        for path in (_APP_ROOT / "scenes").rglob("*.py")
        for module in _app_imports(path)
        if _matches(module, "app.settings")
        or (
            path.is_relative_to(_APP_ROOT / "scenes" / "infrastructure")
            and _matches(module, "app.scenes.schemas")
        )
    )

    assert offenders == []


# The full allowlist: the consumer ACLs land with their groups, never others.
_PLANS_IMPORTERS = {
    "main.py",
    "groups/infrastructure/plans_acl.py",
    "scenes/infrastructure/plans_acl.py",
    "pages/infrastructure/plans_acl.py",
}
_PLANS_ALLOWED = ("app.core", "app.db", "app.plans")
_PLANS_FORBIDDEN = ("app.groups", "app.scenes", "app.pages", "app.settings")


def test_plansModule_importingModule_mainAndConsumerAclsOnly() -> None:
    root = _APP_ROOT / "plans"
    importers = {
        str(path.relative_to(_APP_ROOT).as_posix())
        for path in _APP_ROOT.rglob("*.py")
        if not path.is_relative_to(root)
        and any(_matches(module, "app.plans") for module in _app_imports(path))
    }

    assert "main.py" in importers
    assert importers <= _PLANS_IMPORTERS


def test_plansCode_importsOnlyAllowedPackages() -> None:
    root = _APP_ROOT / "plans"
    offenders = []
    for path in sorted(root.rglob("*.py")):
        allowed = (
            (*_PLANS_ALLOWED, "app.organizations")
            if path.is_relative_to(root / "infrastructure")
            else _PLANS_ALLOWED
        )
        offenders.extend(
            f"{path.relative_to(_APP_ROOT).as_posix()}: {module}"
            for module in sorted(_app_imports(path))
            if not any(_matches(module, package) for package in allowed)
            or any(_matches(module, package) for package in _PLANS_FORBIDDEN)
        )

    assert offenders == []


# The full allowlist, written once: the producer ACLs land with their groups.
_ANALYTICS_IMPORTERS = {
    "main.py",
    "auth/infrastructure/analytics_acl.py",
    "users/infrastructure/analytics_acl.py",
    "search/infrastructure/analytics_acl.py",
    "pages/infrastructure/analytics_acl.py",
}
_ANALYTICS_ALLOWED = ("app.core", "app.db", "app.config", "app.analytics")


def test_analyticsModule_importingModule_mainAndProducerAclsOnly() -> None:
    root = _APP_ROOT / "analytics"
    importers = {
        str(path.relative_to(_APP_ROOT).as_posix())
        for path in _APP_ROOT.rglob("*.py")
        if not path.is_relative_to(root)
        and any(_matches(module, "app.analytics") for module in _app_imports(path))
    }

    assert "main.py" in importers
    assert importers <= _ANALYTICS_IMPORTERS


def test_analyticsCode_importsOnlyAllowedPackages() -> None:
    root = _APP_ROOT / "analytics"
    offenders = []
    for path in sorted(root.rglob("*.py")):
        allowed = (
            (*_ANALYTICS_ALLOWED, "app.groups.infrastructure.membership")
            if path.is_relative_to(root / "infrastructure")
            else _ANALYTICS_ALLOWED
        )
        offenders.extend(
            f"{path.relative_to(_APP_ROOT).as_posix()}: {module}"
            for module in sorted(_app_imports(path))
            if not any(_matches(module, package) for package in allowed)
        )

    assert offenders == []
