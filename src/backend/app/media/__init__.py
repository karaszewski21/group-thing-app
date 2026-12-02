"""`app.media` bounded context: the moderated images of a public page
(avatar, cover, gallery), owned by a party — a person's profile or an
Organization. The owner's own context checks ownership and passes the party
id; this module never decides who may edit."""

from .service import lock_owner

__all__ = ["lock_owner"]
