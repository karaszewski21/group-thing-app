"""Response and request shapes of a party's media, shared by the
Organization and profile routes."""

from __future__ import annotations

import uuid

from pydantic import BaseModel, Field, StrictInt

from app.moderation.status import ModerationStatus

from .models import MediaKind


class MediaFrame(BaseModel):
    """Which part of a cover a banner shows, in percent: `x`/`y` is the point
    of the image pinned to the same point of the banner, so one frame fits
    banners of every shape; `zoom` enlarges the image around it."""

    x: StrictInt = Field(ge=0, le=100)
    y: StrictInt = Field(ge=0, le=100)
    zoom: StrictInt = Field(ge=100, le=300)


class PublicMediaResponse(BaseModel):
    url: str
    thumb_url: str


class PublicCoverResponse(PublicMediaResponse):
    """`frame` is null while the owner has not set it: centered."""

    frame: MediaFrame | None


class PublicMediaSet(BaseModel):
    """The approved images a public page shows."""

    logo: PublicMediaResponse | None = None
    avatar: PublicMediaResponse | None = None
    cover: PublicCoverResponse | None = None
    gallery: list[PublicMediaResponse] = []


class OwnerMediaResponse(BaseModel):
    """APPROVED rows carry public CDN URLs, the rest presigned ones."""

    id: uuid.UUID
    kind: MediaKind
    status: ModerationStatus
    url: str
    thumb_url: str
    sort_order: int
    frame: MediaFrame | None


class ReorderMediaRequest(BaseModel):
    media_ids: list[uuid.UUID]
