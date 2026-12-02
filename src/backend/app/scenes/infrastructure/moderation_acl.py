"""Anti-corruption layer over `app.moderation`: the contact-details rule and
the text classifier on a user scene's name and organizer role."""

from __future__ import annotations

from app.moderation.rules import ensure_no_contact_info
from app.moderation.text_guard import TextField, check_text


async def check_scene_texts(
    name: str, role: str | None, current: tuple[str, str | None] | None = None
) -> None:
    """Contact details, then the classifier, name before role. `current` is
    the stored `(name, role)` on an edit, so unchanged texts are not checked
    again; the role is checked only when set."""
    current_name, current_role = current if current is not None else (None, None)
    ensure_no_contact_info(
        name if name != current_name else None, role if role != current_role else None
    )
    await check_text(TextField.SCENE_NAME, name, current_name)
    if role is not None:
        await check_text(TextField.SCENE_ORGANIZER_ROLE, role, current_role)
