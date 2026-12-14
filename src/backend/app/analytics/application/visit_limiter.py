"""In-memory cap on the page views one visit may record: at most
`PER_VISIT_EVENT_CAP` per `visit_id` in this process. The counters are all
cleared once an hour, and at most `MAX_TRACKED_VISITS` visit ids are held:
once full, an unseen visit's events are refused until the next clear.
Like `app.messaging.application.send_limiter`, it lives in this process only
(the module-level `limiter` below) and `acquire` has no await inside, so
concurrent requests in one worker cannot overshoot."""

from __future__ import annotations

import time
import uuid
from collections.abc import Callable

PER_VISIT_EVENT_CAP = 200
MAX_TRACKED_VISITS = 50_000
_CLEAR_EVERY_SECONDS = 60 * 60


class VisitLimiter:
    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._counts: dict[uuid.UUID, int] = {}
        self._started = clock()

    def acquire(self, visit_id: uuid.UUID) -> bool:
        """Counts one event of `visit_id`; False once the visit is over the
        cap, or for an unseen visit while `MAX_TRACKED_VISITS` are held."""
        now = self._clock()
        if now - self._started >= _CLEAR_EVERY_SECONDS:
            self._counts.clear()
            self._started = now
        count = self._counts.get(visit_id, 0)
        if count >= PER_VISIT_EVENT_CAP:
            return False
        if count == 0 and len(self._counts) >= MAX_TRACKED_VISITS:
            return False
        self._counts[visit_id] = count + 1
        return True

    def reset(self) -> None:
        self._counts.clear()
        self._started = self._clock()


limiter = VisitLimiter()
