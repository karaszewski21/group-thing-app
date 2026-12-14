"""What the aggregates may say about search phrases and traffic sources.

A search event keeps its phrase only when `phrase_storable` allows it, and
a phrase reaches `analytics_daily` only folded by SQL `fold_pl()`, typed in
at least `MIN_DISTINCT_FOR_PHRASE` distinct visits on the day, without a run
of three digits or an `@` (numbers, e-mail addresses), at most
`MAX_PHRASE_LENGTH` characters long, and only among the day's
`TOP_PHRASES_PER_DAY` most searched per metric. Sources keep full daily
sums; a read folds a source with fewer than `MIN_VISITS_FOR_SOURCE` visits
in the period into `OTHER_SOURCE`."""

from __future__ import annotations

import re
from typing import Any

from sqlalchemy import ColumnElement, and_, case, func, not_

MIN_DISTINCT_FOR_PHRASE = 3
MIN_VISITS_FOR_SOURCE = 3
MAX_PHRASE_LENGTH = 60
TOP_PHRASES_PER_DAY = 50
DIGIT_RUN_PATTERN = "[0-9]{3}"
DIRECT_SOURCE = "bezposrednio"
"""The source of a landing without a referrer or `utm_source`."""
OTHER_SOURCE = "inne"


def folded_phrase(phrase: ColumnElement[Any]) -> ColumnElement[str]:
    return func.fold_pl(phrase)


def phrase_allowed(folded: ColumnElement[str]) -> ColumnElement[bool]:
    """A folded phrase that may be stored: non-empty, ≤ 60 characters,
    without a digit run or `@`."""
    return and_(
        folded != "",
        func.char_length(folded) <= MAX_PHRASE_LENGTH,
        not_(folded.regexp_match(DIGIT_RUN_PATTERN)),
        not_(folded.contains("@", autoescape=True)),
    )


def phrase_storable(phrase: str) -> bool:
    """`phrase_allowed` in Python, for a search phrase before it is written
    to `analytics_events`; whitespace is collapsed as `fold_pl()` does."""
    collapsed = " ".join(phrase.split())
    return (
        collapsed != ""
        and len(collapsed) <= MAX_PHRASE_LENGTH
        and re.search(DIGIT_RUN_PATTERN, collapsed) is None
        and "@" not in collapsed
    )


def shown_source(source: ColumnElement[str], visits: ColumnElement[Any]) -> ColumnElement[str]:
    """The source as a read shows it for the period's `visits`."""
    return case((visits < MIN_VISITS_FOR_SOURCE, OTHER_SOURCE), else_=source)
