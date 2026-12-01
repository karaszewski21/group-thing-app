"""Scene media in `app.media`: SCENE_BACKGROUND/SCENE_AVATAR rows of one group
or term (`SceneTarget`), owned by the group's party. Each target is its own
slot (replace, takedown, sweep, dedup), uploads are APPROVED and public whatever
the moderation setting says, and the profile reads, the founding copy and the
profile/organization upload routes never see the scene kinds."""

from __future__ import annotations

import asyncio
import uuid
from datetime import datetime, timedelta
from typing import NamedTuple

import pytest
from httpx import AsyncClient
from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession
from starlette.datastructures import UploadFile

import app.main  # noqa: F401 - registers every model's table for FK resolution
from app.auth.models import User
from app.config import settings
from app.core.auth_deps import Principal
from app.core.errors import BusinessConflictException
from app.groups.models import Group, Term
from app.media import (
    SceneTarget,
    copy_scene_media,
    delete_scene_media,
    load_scene_media,
)
from app.media import service as media
from app.media.models import Media, MediaKind
from app.moderation import service as moderation_service
from app.moderation.models import ModerationSubjectType
from app.moderation.status import ModerationStatus
from app.outbox.models import OutboxEntry
from app.party.models import Party, PartyType
from app.storage.outbox_listener import OBJECTS_DELETE
from tests.conftest import count_queries
from tests.fake_storage import FakeStorage, StoredObject
from tests.test_group_scenes import auth, register
from tests.test_media_organization import _image

UNSUPPORTED_KIND = "Nieobsługiwany rodzaj zdjęcia."
_BASE_TIME = datetime(2026, 1, 1, 12, 0, 0)


class _SceneOwner(NamedTuple):
    party_id: uuid.UUID
    uploader: uuid.UUID
    group: SceneTarget
    term: SceneTarget


async def _new_party(db_session: AsyncSession) -> uuid.UUID:
    party = Party(party_type=PartyType.ORGANIZATION)
    db_session.add(party)
    await db_session.flush()
    return party.id


async def _scene_owner(db_session: AsyncSession, name: str) -> _SceneOwner:
    """A group's party, one of its terms and an uploader, written directly
    (the groups API is not what this module tests)."""
    party_id = await _new_party(db_session)
    user = User(username=f"scenemedia-{uuid.uuid4().hex[:8]}", password_hash="x")
    group = Group(party_id=party_id, name=name)
    db_session.add_all([user, group])
    await db_session.flush()
    term = Term(circle_group_id=group.id, occurs_on=datetime(2030, 1, 1, 10, 0))
    db_session.add(term)
    await db_session.flush()
    await db_session.commit()
    return _SceneOwner(
        party_id, user.id, SceneTarget(group_id=group.id), SceneTarget(term_id=term.id)
    )


async def _rows(db_session: AsyncSession, owner_party_id: uuid.UUID) -> list[Media]:
    db_session.expunge_all()
    return list(
        (
            await db_session.execute(
                select(Media).where(Media.owner_party_id == owner_party_id).order_by(Media.id)
            )
        ).scalars()
    )


async def _deleted_keys(db_session: AsyncSession) -> list[str]:
    entries = await db_session.execute(
        select(OutboxEntry.payload).where(OutboxEntry.event_type == OBJECTS_DELETE)
    )
    return [key for payload in entries.scalars() for key in payload["keys"]]


async def _seed(
    db_session: AsyncSession,
    fake_storage: FakeStorage,
    owner_party_id: uuid.UUID,
    uploader_id: uuid.UUID,
    kind: MediaKind,
    status: ModerationStatus,
    target: SceneTarget | None,
    *,
    minutes: int,
) -> Media:
    row = Media(
        owner_party_id=owner_party_id,
        kind=kind,
        storage_key=f"media/{owner_party_id}/{uuid.uuid4()}",
        size_bytes=1000,
        content_sha256=uuid.uuid4().hex * 2,
        status=status,
        uploaded_by_user_id=uploader_id,
        scene_group_id=target.group_id if target else None,
        scene_term_id=target.term_id if target else None,
        created_at=_BASE_TIME + timedelta(minutes=minutes),
    )
    db_session.add(row)
    await db_session.flush()
    for key in (row.large_key, row.thumb_key):
        fake_storage.objects[key] = StoredObject(
            b"webp", "image/webp", status == ModerationStatus.APPROVED
        )
    return row


async def test_uploadSceneBackground_groupAndTerm_noCollision_approvedPublicWithModerationOn(
    db_session: AsyncSession,
    fake_storage: FakeStorage,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "moderation_image_enabled", True)
    party_id, uploader, group_target, term_target = await _scene_owner(db_session, "Krąg Tła")

    on_group = await media.upload_media(
        db_session, fake_storage, party_id, uploader, MediaKind.SCENE_BACKGROUND, _image(1),
        target=group_target,
    )  # fmt: skip
    on_term = await media.upload_media(
        db_session, fake_storage, party_id, uploader, MediaKind.SCENE_BACKGROUND, _image(2),
        target=term_target,
    )  # fmt: skip

    assert on_group.status == ModerationStatus.APPROVED
    assert on_group.url.startswith("https://cdn.test/")
    rows = {row.id: row for row in await _rows(db_session, party_id)}
    assert set(rows) == {on_group.id, on_term.id}
    assert (rows[on_group.id].scene_group_id, rows[on_group.id].scene_term_id) == (
        group_target.group_id,
        None,
    )
    assert (rows[on_term.id].scene_group_id, rows[on_term.id].scene_term_id) == (
        None,
        term_target.term_id,
    )
    assert all(stored.public for stored in fake_storage.objects.values())
    assert len(fake_storage.objects) == 4


async def test_uploadScene_replace_retiresPreviousRowOfSameTargetOnly_stagesFiles(
    db_session: AsyncSession, fake_storage: FakeStorage
) -> None:
    party_id, uploader, group_target, term_target = await _scene_owner(db_session, "Krąg Zamiany")
    kind = MediaKind.SCENE_AVATAR
    first = await media.upload_media(
        db_session, fake_storage, party_id, uploader, kind, _image(1), target=group_target
    )
    on_term = await media.upload_media(
        db_session, fake_storage, party_id, uploader, kind, _image(2), target=term_target
    )

    second = await media.upload_media(
        db_session, fake_storage, party_id, uploader, kind, _image(3), target=group_target
    )

    assert {row.id for row in await _rows(db_session, party_id)} == {second.id, on_term.id}
    base = f"media/{party_id}/{first.id}"
    assert await _deleted_keys(db_session) == [f"{base}/w1600.webp", f"{base}/w400.webp"]


async def test_takedownAndSweep_retireOnlyRowsOfTheSameTarget(
    db_session: AsyncSession, fake_storage: FakeStorage
) -> None:
    party_id, uploader, group_target, term_target = await _scene_owner(
        db_session, "Krąg Sprzątania"
    )
    kind = MediaKind.SCENE_BACKGROUND
    approved = ModerationStatus.APPROVED
    await _seed(
        db_session, fake_storage, party_id, uploader, kind, approved, group_target, minutes=1
    )
    term_old = await _seed(
        db_session, fake_storage, party_id, uploader, kind, approved, term_target, minutes=2
    )
    group_new = await _seed(
        db_session, fake_storage, party_id, uploader, kind, approved, group_target, minutes=3
    )
    term_older = await _seed(
        db_session, fake_storage, party_id, uploader, kind, approved, term_target, minutes=0
    )
    await db_session.commit()

    group_new.status = ModerationStatus.REJECTED
    await media.after_media_decide(db_session, group_new, approved, ModerationStatus.REJECTED)
    await db_session.commit()

    remaining = {row.id for row in await _rows(db_session, party_id)}
    assert remaining == {group_new.id, term_old.id, term_older.id}
    group_latest = await _seed(
        db_session, fake_storage, party_id, uploader, kind, approved, group_target, minutes=10
    )
    await db_session.commit()

    await media.sweep_superseded_media(db_session)

    assert {row.id for row in await _rows(db_session, party_id)} == {group_latest.id, term_old.id}


async def test_copyMediaAndLoadOwnerMedia_ignoreSceneKinds(
    db_session: AsyncSession, fake_storage: FakeStorage
) -> None:
    party_id, uploader, target, _ = await _scene_owner(db_session, "Krąg Pomijania")
    other_party_id = await _new_party(db_session)
    await db_session.commit()
    approved = ModerationStatus.APPROVED
    avatar = await _seed(
        db_session, fake_storage, party_id, uploader, MediaKind.AVATAR, approved, None, minutes=1
    )
    for kind in (MediaKind.SCENE_BACKGROUND, MediaKind.SCENE_AVATAR):
        await _seed(db_session, fake_storage, party_id, uploader, kind, approved, target, minutes=2)
    await db_session.commit()

    listed = await media.load_owner_media(db_session, fake_storage, party_id)
    await media.copy_media(db_session, fake_storage, party_id, other_party_id, uploader)

    assert [entry.id for entry in listed] == [avatar.id]
    assert [row.kind for row in await _rows(db_session, other_party_id)] == [MediaKind.AVATAR]


async def test_uploadScene_duplicateSha_409PerTarget_sameImageOtherTargetAccepted(
    db_session: AsyncSession, fake_storage: FakeStorage
) -> None:
    party_id, uploader, group_target, term_target = await _scene_owner(
        db_session, "Krąg Duplikatów"
    )
    kind = MediaKind.SCENE_BACKGROUND
    kept = await media.upload_media(
        db_session, fake_storage, party_id, uploader, kind, _image(1), target=group_target
    )

    with pytest.raises(BusinessConflictException, match="tło sceny"):
        await media.upload_media(
            db_session, fake_storage, party_id, uploader, kind, _image(1), target=group_target
        )
    on_term = await media.upload_media(
        db_session, fake_storage, party_id, uploader, kind, _image(1), target=term_target
    )

    assert {row.id for row in await _rows(db_session, party_id)} == {kept.id, on_term.id}


@pytest.mark.parametrize(
    ("kind", "with_target"),
    [
        (MediaKind.SCENE_BACKGROUND, False),
        (MediaKind.SCENE_AVATAR, False),
        (MediaKind.AVATAR, True),
    ],
)
async def test_uploadMedia_kindTargetMismatch_returns400_beforeAnyPut(
    db_session: AsyncSession,
    fake_storage: FakeStorage,
    monkeypatch: pytest.MonkeyPatch,
    kind: MediaKind,
    with_target: bool,
) -> None:
    rolled_back: list[bool] = []

    async def recording_rollback() -> None:
        rolled_back.append(True)

    monkeypatch.setattr(db_session, "rollback", recording_rollback)
    target = SceneTarget(group_id=uuid.uuid4()) if with_target else None

    with pytest.raises(ValueError, match=UNSUPPORTED_KIND):
        await media.upload_media(
            db_session, fake_storage, uuid.uuid4(), uuid.uuid4(), kind, _image(1), target=target
        )

    assert fake_storage.objects == {}
    assert rolled_back == []


async def test_profileAndOrganizationRoutes_sceneKind_returns400_fileNeverRead(
    client: AsyncClient, fake_storage: FakeStorage, monkeypatch: pytest.MonkeyPatch
) -> None:
    token, _ = await register(client, "sm.routes@example.com")
    organization = await client.post(
        "/api/organizations/mine", json={"name": "Fundacja Scen"}, headers=auth(token)
    )
    assert organization.status_code == 201, organization.text
    reads: list[int] = []
    read = UploadFile.read

    async def recording_read(self: UploadFile, size: int = -1) -> bytes:
        reads.append(size)
        return await read(self, size)

    monkeypatch.setattr(UploadFile, "read", recording_read)
    files = {"file": ("photo.png", _image(1), "image/png")}

    profile = await client.post(
        "/api/people/me/media",
        params={"kind": "SCENE_BACKGROUND"},
        files=files,
        headers=auth(token),
    )
    org = await client.post(
        f"/api/organizations/{organization.json()['id']}/media",
        params={"kind": "SCENE_AVATAR"},
        files=files,
        headers=auth(token),
    )

    assert (profile.status_code, profile.json()["message"]) == (400, UNSUPPORTED_KIND)
    assert (org.status_code, org.json()["message"]) == (400, UNSUPPORTED_KIND)
    assert reads == []
    assert fake_storage.objects == {}


async def test_copyAndLoadSceneMedia_freshApprovedPublicCopies_newestPerKindInOneStatement(
    db_session: AsyncSession,
    engine: AsyncEngine,
    fake_storage: FakeStorage,
) -> None:
    party_id, uploader, group_target, term_target = await _scene_owner(db_session, "Krąg Kopii")
    approved = ModerationStatus.APPROVED
    background = await _seed(
        db_session, fake_storage, party_id, uploader, MediaKind.SCENE_BACKGROUND, approved,
        group_target, minutes=1,
    )  # fmt: skip
    avatar = await _seed(
        db_session, fake_storage, party_id, uploader, MediaKind.SCENE_AVATAR, approved,
        group_target, minutes=2,
    )  # fmt: skip
    newest_avatar = await _seed(
        db_session, fake_storage, party_id, uploader, MediaKind.SCENE_AVATAR,
        ModerationStatus.REJECTED, group_target, minutes=3,
    )  # fmt: skip
    await db_session.commit()

    copied = await copy_scene_media(
        db_session, fake_storage, group_target, term_target, party_id, uploader
    )
    await db_session.commit()
    with count_queries(engine) as statements:
        on_group = await load_scene_media(db_session, fake_storage, group_target)
    on_term = await load_scene_media(db_session, fake_storage, term_target)
    without_storage = await load_scene_media(db_session, None, group_target)

    assert len(statements) == 1
    assert {kind: entry.id for kind, entry in on_group.items()} == {
        MediaKind.SCENE_BACKGROUND: background.id,
        MediaKind.SCENE_AVATAR: newest_avatar.id,
    }
    assert set(on_term) == {MediaKind.SCENE_BACKGROUND, MediaKind.SCENE_AVATAR}
    assert all(entry.status == approved for entry in on_term.values())
    copies = {entry.id for entry in on_term.values()}
    assert copies.isdisjoint({background.id, avatar.id})
    expected_keys = sorted(
        f"media/{party_id}/{media_id}/{rendition}"
        for media_id in copies
        for rendition in ("w1600.webp", "w400.webp")
    )
    assert sorted(copied) == expected_keys
    assert all(fake_storage.objects[key].public for key in copied)
    assert without_storage == {}
    assert (
        await copy_scene_media(db_session, None, group_target, term_target, party_id, uploader)
        == []
    )

    await delete_scene_media(db_session, term_target, (MediaKind.SCENE_AVATAR,))
    await db_session.commit()
    assert set(await load_scene_media(db_session, fake_storage, term_target)) == {
        MediaKind.SCENE_BACKGROUND
    }


async def test_copySceneMedia_sourceRejectedByAdminBeforeCopy_notCopied(
    db_session: AsyncSession, fake_storage: FakeStorage
) -> None:
    party_id, uploader, group_target, term_target = await _scene_owner(db_session, "Krąg Odrzuceń")
    background = await _seed(
        db_session, fake_storage, party_id, uploader, MediaKind.SCENE_BACKGROUND,
        ModerationStatus.APPROVED, group_target, minutes=1,
    )  # fmt: skip
    await db_session.commit()

    await moderation_service.decide(
        db_session,
        Principal(username="nobody", authorities=frozenset()),
        subject_type=ModerationSubjectType.MEDIA,
        subject_id=background.id,
        outcome=ModerationStatus.REJECTED,
        note=None,
        storage=fake_storage,
    )
    copied = await copy_scene_media(
        db_session, fake_storage, group_target, term_target, party_id, uploader
    )
    await db_session.commit()

    assert copied == []
    assert await load_scene_media(db_session, fake_storage, term_target) == {}


async def _committed_scene_owner(engine: AsyncEngine, name: str) -> _SceneOwner:
    async with AsyncSession(engine, expire_on_commit=False) as session:
        return await _scene_owner(session, name)


async def _purge_scene_owner(engine: AsyncEngine, owner: _SceneOwner) -> None:
    async with AsyncSession(engine) as session:
        await session.execute(delete(Media).where(Media.owner_party_id == owner.party_id))
        await session.execute(delete(Term).where(Term.id == owner.term.term_id))
        await session.execute(delete(Group).where(Group.id == owner.group.group_id))
        await session.execute(delete(User).where(User.id == owner.uploader))
        await session.execute(delete(Party).where(Party.id == owner.party_id))
        await session.commit()


async def test_copySceneMedia_concurrentRejection_waitsForItAndSkipsTheRejectedSource(
    engine: AsyncEngine, fake_storage: FakeStorage
) -> None:
    """Real connections: an admin transaction holds the source row locked
    `FOR UPDATE` with REJECTED written but not committed. The copy's `FOR
    SHARE` read waits for it and, once it commits, re-checks the row and
    copies nothing (a plain read would copy the old APPROVED version)."""
    owner = await _committed_scene_owner(engine, "Krąg Wyścigu")
    try:
        async with AsyncSession(engine, expire_on_commit=False) as seed:
            background = await _seed(
                seed, fake_storage, owner.party_id, owner.uploader, MediaKind.SCENE_BACKGROUND,
                ModerationStatus.APPROVED, owner.group, minutes=1,
            )  # fmt: skip
            await seed.commit()

        async with AsyncSession(engine) as admin, AsyncSession(engine) as copier:
            await admin.execute(select(Media.id).where(Media.id == background.id).with_for_update())
            await admin.execute(
                update(Media)
                .where(Media.id == background.id)
                .values(status=ModerationStatus.REJECTED)
            )
            copy = asyncio.create_task(
                copy_scene_media(
                    copier, fake_storage, owner.group, owner.term, owner.party_id, owner.uploader
                )
            )
            await asyncio.sleep(0.5)
            assert not copy.done()
            await admin.commit()

            copied = await asyncio.wait_for(copy, timeout=10)
            await copier.rollback()

        assert copied == []
    finally:
        await _purge_scene_owner(engine, owner)


async def test_lockOwner_heldLock_partyReferencingInsertDoesNotWait_secondLockDoes(
    engine: AsyncEngine,
) -> None:
    """`lock_owner` is `FOR NO KEY UPDATE`: an insert referencing the party
    (its FK check takes `FOR KEY SHARE`) goes through, while a second media
    writer of the same owner waits."""
    owner = await _committed_scene_owner(engine, "Krąg Blokady")
    try:
        async with (
            AsyncSession(engine) as holder,
            AsyncSession(engine) as inserter,
            AsyncSession(engine) as writer,
        ):
            await media.lock_owner(holder, owner.party_id)

            inserter.add(Group(party_id=owner.party_id, name="Krąg Obok"))
            await asyncio.wait_for(inserter.flush(), timeout=5)
            await inserter.rollback()

            second = asyncio.create_task(media.lock_owner(writer, owner.party_id))
            await asyncio.sleep(0.5)
            assert not second.done()
            await holder.rollback()
            await asyncio.wait_for(second, timeout=10)
            await writer.rollback()
    finally:
        await _purge_scene_owner(engine, owner)
