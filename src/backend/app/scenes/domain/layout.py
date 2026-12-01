"""Pure validation of scene template fields. Each rule raises `ValueError`
with its Polish message, which `value_error_handler` returns as the 400's
top-level `message`. The layout is a 160 × 200 point stage; valid
coordinates are rounded to 0.1, not rejected."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

# Mirrors `SceneCategory`'s declaration order (the display order).
CATEGORY_ORDER = ("BASIC", "SPORT", "PARTY", "SCHOOL", "PUBLIC", "HOLIDAYS", "TRIP")
CATEGORY_LABELS = {
    "BASIC": "Podstawowe",
    "SPORT": "Sport",
    "PARTY": "Przyjęcia",
    "SCHOOL": "Szkoła",
    "PUBLIC": "Miejsca publiczne",
    "HOLIDAYS": "Święta",
    "TRIP": "Wyjazdy i plener",
}

MAX_TOTAL = 100
X_RANGE = (4.0, 156.0)
Y_RANGE = (4.0, 196.0)
SEAT_SIZE_RANGE = (2.0, 8.0)
ZOOM_RANGE = (1.0, 2.5)
OFFSET_RANGE = (-1.0, 1.0)
NAME_MAX = 80
ORGANIZER_ROLE_MAX = 40
SORT_ORDER_MAX = 999
DIM_RANGE = (0, 60)
# The dim a NULL `custom_background_dim` stands for.
DEFAULT_DIM = 30

TOTAL_MESSAGE = "Liczba osób musi być od 1 do 100."
REST_MESSAGE = "Reszta musi być od 0 do liczby osób minus 1."
SEATS_MESSAGE = "Liczba miejsc musi być równa liczbie osób minus reszta."
SEAT_SIZE_MESSAGE = "Rozmiar awatarów musi być od 2,0 do 8,0."
POINTS_MESSAGE = "Punkty muszą leżeć na scenie (x od 4 do 156, y od 4 do 196)."
FIT_MESSAGE = "Kadrowanie tła jest poza zakresem (powiększenie 1–2,5, przesunięcie od −1 do 1)."
NAME_MESSAGE = "Nazwa sceny musi mieć od 1 do 80 znaków."
ORGANIZER_ROLE_MESSAGE = "Rola organizatora może mieć najwyżej 40 znaków."
SORT_ORDER_MESSAGE = "Kolejność musi być liczbą od 0 do 999."
CATEGORY_MESSAGE = "Nieznana kategoria sceny."
DIM_MESSAGE = "Przyciemnienie musi być od 0 do 60%."


def _within(value: float, bounds: tuple[float, float]) -> bool:
    # Written so that NaN is outside every range.
    return bounds[0] <= value <= bounds[1]


def _point(point: Sequence[float]) -> list[float]:
    x, y = point
    if not (_within(x, X_RANGE) and _within(y, Y_RANGE)):
        raise ValueError(POINTS_MESSAGE)
    return [round(x, 1), round(y, 1)]


def validate_layout(layout: Mapping[str, Any]) -> dict[str, Any]:
    """The checked layout with every point rounded to 0.1."""
    total, rest, seats = layout["total"], layout["rest"], layout["seats"]
    if not 1 <= total <= MAX_TOTAL:
        raise ValueError(TOTAL_MESSAGE)
    if not 0 <= rest <= total - 1:
        raise ValueError(REST_MESSAGE)
    if len(seats) != total - rest:
        raise ValueError(SEATS_MESSAGE)
    if not _within(layout["seat_size"], SEAT_SIZE_RANGE):
        raise ValueError(SEAT_SIZE_MESSAGE)
    return {
        "total": total,
        "rest": rest,
        "seat_size": float(layout["seat_size"]),
        "organizer": _point(layout["organizer"]),
        "rest_point": _point(layout["rest_point"]),
        "seats": [_point(seat) for seat in seats],
    }


def validate_fit(fit: Mapping[str, float] | None) -> dict[str, float] | None:
    """`None` stands for `{zoom 1, x 0, y 0}`."""
    if fit is None:
        return None
    zoom, x, y = fit["zoom"], fit["x"], fit["y"]
    if not (_within(zoom, ZOOM_RANGE) and _within(x, OFFSET_RANGE) and _within(y, OFFSET_RANGE)):
        raise ValueError(FIT_MESSAGE)
    return {"zoom": float(zoom), "x": float(x), "y": float(y)}


def validate_dim(value: object) -> int:
    """The background dim in percent; a `bool` is not an integer here."""
    if type(value) is not int or not DIM_RANGE[0] <= value <= DIM_RANGE[1]:
        raise ValueError(DIM_MESSAGE)
    return value


def validate_name(name: str) -> str:
    trimmed = name.strip()
    if not 1 <= len(trimmed) <= NAME_MAX:
        raise ValueError(NAME_MESSAGE)
    return trimmed


def validate_organizer_role(role: str | None) -> str | None:
    """A blank role is stored as NULL."""
    trimmed = (role or "").strip()
    if len(trimmed) > ORGANIZER_ROLE_MAX:
        raise ValueError(ORGANIZER_ROLE_MESSAGE)
    return trimmed or None


def validate_sort_order(sort_order: int) -> int:
    if not 0 <= sort_order <= SORT_ORDER_MAX:
        raise ValueError(SORT_ORDER_MESSAGE)
    return sort_order


def validate_category(category: str) -> str:
    if category not in CATEGORY_ORDER:
        raise ValueError(CATEGORY_MESSAGE)
    return category
