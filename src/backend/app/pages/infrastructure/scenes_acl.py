"""Anti-corruption layer over `app.scenes`: the ONLY `app.pages` module that
imports the scenes context. It exposes the tile avatar's response type and
its builder, fed the `scene_<field>` columns the groups repository already
selects, and the count of a party's own scenes for the plan usage. It must not
import `..schemas`."""

from __future__ import annotations

from app.scenes.queries import scene_avatar
from app.scenes.schemas import SceneAvatarResponse
from app.scenes.service import count_own_scenes

__all__ = ["SceneAvatarResponse", "count_own_scenes", "scene_avatar"]
