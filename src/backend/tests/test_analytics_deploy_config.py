"""Static checks of the tracked nginx, compose and env example files for the
analytics beacon (`POST /api/visits`). Reads files only; the rate limit and
log behaviour are verified by the runbook smoke test."""

import re
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]


def _read(relative: str) -> str:
    return (REPO_ROOT / relative).read_text(encoding="utf-8")


def _location_block(config: str, header: str) -> str:
    start = config.index(header)
    return config[start : config.index("}", start)]


def test_visitsLocation_stackAndHostNginx_logOffAndLimited() -> None:
    stack = _location_block(_read("src/frontend/nginx/locations.conf"), "location = /api/visits {")
    host = _location_block(_read("deploy/host-nginx-gooo.pl.conf"), "location = /api/visits {")

    assert "access_log off;" in stack
    assert "limit_req zone=analytics_events burst=20 nodelay;" in stack
    assert "client_max_body_size 4k;" in stack
    assert "error_page 429 @too_many_requests;" in stack
    assert "proxy_pass http://backend:8080;" in stack
    assert "access_log off;" in host
    assert "proxy_pass http://127.0.0.1:8180;" in host
    assert "proxy_set_header X-Forwarded-For $remote_addr;" in host


def test_visitsLocation_stackNginx_beforeApiPrefixWithZoneDeclared() -> None:
    locations = _read("src/frontend/nginx/locations.conf")
    nginx = _read("src/frontend/nginx.conf")

    assert locations.index("location = /api/visits {") < locations.index("location /api/ {")
    assert "limit_req_zone $binary_remote_addr zone=analytics_events:10m rate=2r/s;" in nginx


def test_analyticsEnabled_envAndComposeFiles_defaultFalse() -> None:
    assert re.search(r"^ANALYTICS_ENABLED=false$", _read(".env.example"), re.M)
    assert re.search(r"^ANALYTICS_ENABLED=false$", _read("deploy/env.prod.example"), re.M)
    for compose in ("docker-compose.yml", "deploy/docker-compose.prod.yml"):
        assert re.search(
            r"^\s+ANALYTICS_ENABLED: \$\{ANALYTICS_ENABLED:-false\}$", _read(compose), re.M
        ), compose


def test_publicItemsLocation_stackNginx_limitedBeforeApiPrefix() -> None:
    locations = _read("src/frontend/nginx/locations.conf")
    block = _location_block(locations, "location = /api/public/items {")

    assert "limit_req zone=public_reads burst=20 nodelay;" in block
    assert "error_page 429 @too_many_requests;" in block
    assert "proxy_pass http://backend:8080;" in block
    assert locations.index("location = /api/public/items {") < locations.index("location /api/ {")
