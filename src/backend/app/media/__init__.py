"""`app.media` bounded context: the moderated images of a public page
(avatar, cover, gallery), owned by a party — a person's profile or an
Organization — and the scene images of a group or a term, owned by the
group's party. The owner's own context checks ownership and passes the party
id; this module never decides who may edit."""

from .service import (
    PROFILE_MEDIA_KINDS,
    SCENE_MEDIA_KINDS,
    UNSUPPORTED_KIND_MESSAGE,
    SceneTarget,
    copy_scene_media,
    delete_scene_media,
    load_scene_media,
    lock_owner,
)

__all__ = [
    "PROFILE_MEDIA_KINDS",
    "SCENE_MEDIA_KINDS",
    "UNSUPPORTED_KIND_MESSAGE",
    "SceneTarget",
    "copy_scene_media",
    "delete_scene_media",
    "load_scene_media",
    "lock_owner",
]
