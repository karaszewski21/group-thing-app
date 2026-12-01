"""Anti-corruption layer over `app.media`: the ONLY `app.groups` module that
imports the media context. A group's and a term's scene images are media
rows owned by the group's party, so every scene write takes that party's
media lock (`lock_owner`) first."""

from __future__ import annotations

from app.media import (
    SceneTarget,
    copy_scene_media,
    delete_scene_media,
    load_scene_media,
    lock_owner,
)
from app.media.models import MediaKind
from app.media.schemas import OwnerMediaResponse
from app.media.service import upload_media

__all__ = [
    "SCENE_AVATAR",
    "SCENE_BACKGROUND",
    "OwnerMediaResponse",
    "SceneTarget",
    "copy_scene_media",
    "delete_scene_media",
    "load_scene_media",
    "lock_owner",
    "upload_media",
]

SCENE_BACKGROUND = MediaKind.SCENE_BACKGROUND
SCENE_AVATAR = MediaKind.SCENE_AVATAR
