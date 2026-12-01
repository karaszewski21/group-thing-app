"""Pure scene-template validators (`app/scenes/domain/layout.py`): every rule
raises its Polish `ValueError`, valid coordinates are rounded to 0.1."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import pytest

from app.scenes.domain import layout
from app.scenes.models import SceneCategory

TOTAL = "Liczba osób musi być od 1 do 100."
REST = "Reszta musi być od 0 do liczby osób minus 1."
SEATS = "Liczba miejsc musi być równa liczbie osób minus reszta."
SEAT_SIZE = "Rozmiar awatarów musi być od 2,0 do 8,0."
POINTS = "Punkty muszą leżeć na scenie (x od 4 do 156, y od 4 do 196)."
FIT = "Kadrowanie tła jest poza zakresem (powiększenie 1–2,5, przesunięcie od −1 do 1)."


def _layout(**change: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "total": 3,
        "rest": 1,
        "seat_size": 4.0,
        "organizer": [80.0, 20.0],
        "rest_point": [140.0, 180.0],
        "seats": [[50.0, 100.0], [100.0, 100.0]],
    }
    return {**base, **change}


def _seats(n: int) -> list[list[float]]:
    return [[10.0 + i % 10, 10.0 + i // 10] for i in range(n)]


_CASES: list[tuple[str, Callable[[], object], str]] = [
    ("total0", lambda: layout.validate_layout(_layout(total=0, rest=0, seats=[])), TOTAL),
    (
        "total101",
        lambda: layout.validate_layout(_layout(total=101, rest=0, seats=_seats(101))),
        TOTAL,
    ),
    ("restNegative", lambda: layout.validate_layout(_layout(rest=-1)), REST),
    ("restEqualsTotal", lambda: layout.validate_layout(_layout(rest=3, seats=[])), REST),
    ("seatCountMismatch", lambda: layout.validate_layout(_layout(seats=_seats(3))), SEATS),
    ("seatSizeLow", lambda: layout.validate_layout(_layout(seat_size=1.9)), SEAT_SIZE),
    ("seatSizeHigh", lambda: layout.validate_layout(_layout(seat_size=8.1)), SEAT_SIZE),
    ("organizerX", lambda: layout.validate_layout(_layout(organizer=[3.9, 20.0])), POINTS),
    ("restPointY", lambda: layout.validate_layout(_layout(rest_point=[80.0, 196.1])), POINTS),
    ("seatX", lambda: layout.validate_layout(_layout(seats=[[50.0, 100.0], [156.5, 4.0]])), POINTS),
    ("fitZoom", lambda: layout.validate_fit({"zoom": 2.6, "x": 0.0, "y": 0.0}), FIT),
    ("fitX", lambda: layout.validate_fit({"zoom": 1.0, "x": -1.1, "y": 0.0}), FIT),
    ("nameBlank", lambda: layout.validate_name("   "), "Nazwa sceny musi mieć od 1 do 80 znaków."),
    (
        "nameLong",
        lambda: layout.validate_name("a" * 81),
        "Nazwa sceny musi mieć od 1 do 80 znaków.",
    ),
    (
        "roleLong",
        lambda: layout.validate_organizer_role("r" * 41),
        "Rola organizatora może mieć najwyżej 40 znaków.",
    ),
    (
        "sortOrder",
        lambda: layout.validate_sort_order(1000),
        "Kolejność musi być liczbą od 0 do 999.",
    ),
    ("category", lambda: layout.validate_category("BEACH"), "Nieznana kategoria sceny."),
]


@pytest.mark.parametrize(("_case", "call", "message"), _CASES, ids=[c[0] for c in _CASES])
def test_validate_invalidValue_raisesPolishValueError(
    _case: str, call: Callable[[], object], message: str
) -> None:
    with pytest.raises(ValueError) as caught:
        call()

    assert str(caught.value) == message


def test_validate_validValues_roundedAndNormalized() -> None:
    one = layout.validate_layout(
        _layout(total=1, rest=0, organizer=[4.04, 195.96], seats=[[155.96, 4.0]])
    )
    hundred = layout.validate_layout(_layout(total=100, rest=99, seats=_seats(1)))

    assert one["organizer"] == [4.0, 196.0]
    assert one["seats"] == [[156.0, 4.0]]
    assert len(hundred["seats"]) == 1
    assert layout.validate_fit(None) is None
    assert layout.validate_fit({"zoom": 2.5, "x": -1, "y": 1}) == {"zoom": 2.5, "x": -1.0, "y": 1.0}
    assert layout.validate_name("  Ognisko ") == "Ognisko"
    assert layout.validate_organizer_role("  ") is None
    assert layout.validate_sort_order(999) == 999
    assert tuple(member.value for member in SceneCategory) == layout.CATEGORY_ORDER
    assert list(layout.CATEGORY_LABELS) == list(layout.CATEGORY_ORDER)


DIM = "Przyciemnienie musi być od 0 do 60%."


@pytest.mark.parametrize("value", [61, -1, 30.0, "30", None, True])
def test_validateDim_outOfRangeOrNotInt_raisesPolishValueError(value: object) -> None:
    with pytest.raises(ValueError) as caught:
        layout.validate_dim(value)

    assert str(caught.value) == DIM


def test_validateDim_bounds_accepted() -> None:
    assert (layout.validate_dim(0), layout.validate_dim(60)) == (0, 60)
    assert layout.DEFAULT_DIM == 30
