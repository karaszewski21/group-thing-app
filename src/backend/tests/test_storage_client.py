"""The Spaces client is bounded: storage calls also run under row locks
(uploads that swap keys under a row lock), so a slow endpoint must fail
within seconds."""

from __future__ import annotations

from app.storage.service import SpacesStorage


def test_spacesStorage_client_hasConnectReadTimeoutsAndBoundedRetries() -> None:
    storage = SpacesStorage(
        endpoint_url="https://spaces.test",
        region="fra1",
        bucket="bucket",
        key="test-key",
        secret="test-secret",
        public_base_url="https://cdn.test",
    )

    config = storage._client.meta.config
    assert (config.connect_timeout, config.read_timeout) == (5, 30)
    assert config.retries == {"total_max_attempts": 3, "mode": "standard"}
    assert config.signature_version == "s3v4"
    assert config.request_checksum_calculation == "when_required"
