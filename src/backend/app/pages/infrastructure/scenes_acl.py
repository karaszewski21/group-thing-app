"""Anti-corruption layer over `app.scenes`: the ONLY `app.pages` module that
imports the scenes context. It exposes the tile avatar's response type and
its builder, fed the `scene_<field>` and `scene_own_<field>` columns the
groups repository already selects (own avatar → own background, then the
template's). It must not import `..schemas`."""

from __future__ import annotations

from app.scenes.queries import scene_avatar
from app.scenes.schemas import SceneAvatarResponse

__all__ = ["SceneAvatarResponse", "scene_avatar"]
