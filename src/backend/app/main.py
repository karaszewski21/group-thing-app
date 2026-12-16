"""FastAPI application entrypoint.

Instantiates the app, wires CORS, registers every exception handler, and
includes every router from Groups 4-9 plus this group's own
`system.router` — in that order, since `system.router`'s unmatched-path
404 catch-all (`/{full_path:path}`) must be registered LAST: FastAPI's router
matches in registration order, so every more-specific route needs to be
tried first.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import time
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app.analytics.application import rollup as analytics_rollup
from app.analytics.router import admin_router as analytics_admin_router
from app.analytics.router import ingest_router as analytics_ingest_router
from app.analytics.router import organizer_router as analytics_organizer_router
from app.auth.router import router as auth_router
from app.category.router import router as category_router
from app.config import settings
from app.core import clock
from app.core.access_log import install_access_log_filter
from app.core.auth_deps import register_auth_exception_handlers
from app.core.errors import register_exception_handlers
from app.db import TRANSACTION_CONFLICTS, async_session_factory
from app.email import sending as email_sending
from app.email.router import router as email_router
from app.email.senders import build_sender, set_sender
from app.embeddings import service as embeddings_service
from app.events.router import router as events_router
from app.families.router import router as families_router
from app.groups.application.attendance_points import close_due_attendance
from app.groups.application.term_end_scan import scan_for_term_ended
from app.groups.router import router as groups_router
from app.inventory.router import router as inventory_router
from app.locations.router import router as locations_router
from app.media.service import sweep_superseded_media
from app.messaging.admin_router import router as messaging_admin_router
from app.messaging.router import router as messaging_router
from app.moderation import text_guard
from app.moderation.router import router as moderation_router
from app.notifications import outbox_listener as notifications_outbox_listener
from app.notifications.router import router as notifications_router
from app.oauth2.metadata_router import router as oauth2_metadata_router
from app.oauth2.router import router as oauth2_router
from app.organizations.router import router as organizations_router
from app.outbox import scheduler as outbox_scheduler
from app.pages.router import router as pages_router
from app.plans.router import router as plans_router
from app.plugin.router import router as plugin_router
from app.points.router import router as points_router
from app.product import embeddings as product_embeddings
from app.product.router import router as product_router
from app.scenes.router import admin_router as scenes_admin_router
from app.scenes.router import admin_user_router as scenes_admin_user_router
from app.scenes.router import public_router as scenes_public_router
from app.scenes.router import user_router as scenes_user_router
from app.search.router import router as search_router
from app.settings.router import public_router as settings_public_router
from app.settings.router import router as settings_router
from app.storage import outbox_listener as storage_outbox_listener
from app.system.router import router as system_router
from app.users.admin_router import admin_router as users_admin_router
from app.users.router import router as users_router
from app.wants.application import bells_due as wants_bells_due
from app.wants.application import embeddings as wants_embeddings
from app.wants.router import router as wants_router

logger = logging.getLogger(__name__)

# Uvicorn configures only its own loggers, so without a handler here the
# `app.*` INFO lines (e.g. the moderation flags at startup) are dropped.
_app_log_handler = logging.StreamHandler()
_app_log_handler.setFormatter(logging.Formatter("%(levelname)s:     %(name)s - %(message)s"))
logging.getLogger("app").addHandler(_app_log_handler)
logging.getLogger("app").setLevel(logging.INFO)

_outbox_task: asyncio.Task[None] | None = None
_term_end_scheduler: AsyncIOScheduler | None = None

# How often the term-end scan job runs — a plain constant, not a
# configurable-interval settings system, per
# `standards/global/minimal-implementation.md`.
_TERM_END_SCAN_INTERVAL_MINUTES = 1
_MEDIA_SWEEP_INTERVAL_MINUTES = 15
_ATTENDANCE_CLOSE_INTERVAL_MINUTES = 15
_EMBEDDING_RECONCILE_INTERVAL_MINUTES = 1
_EMBEDDING_RECONCILE_LIMIT = 300
_EMAIL_SEND_INTERVAL_SECONDS = 60
_ANALYTICS_ROLLUP_INTERVAL_MINUTES = 15
# How long shutdown waits for an in-flight send run, which stops before its
# next send; below Docker's 10 s default stop timeout (compose sets 25 s).
_EMAIL_SEND_SHUTDOWN_WAIT_SECONDS = 8.0
_email_send_in_flight: asyncio.Task[Any] | None = None


async def _run_term_end_scan() -> None:
    async with async_session_factory() as db:
        await scan_for_term_ended(db)


async def _run_attendance_close() -> None:
    """Per-term failures are handled inside the job; this catches the
    candidate read, logged once and never re-raised."""
    try:
        async with async_session_factory() as db:
            await close_due_attendance(db)
    except Exception:
        logger.exception("attendance close run failed")


async def _run_media_sweep() -> None:
    async with async_session_factory() as db:
        await sweep_superseded_media(db)


async def _reconcile_side(
    side: str, reconcile: Callable[..., Awaitable[embeddings_service.ReconcileResult]]
) -> tuple[int, int]:
    """One side's `(filled, misses)` in its own session; a failure is logged
    here and counts as `(0, 0)`, so it never stops the other side."""
    try:
        async with async_session_factory() as db:
            result = await reconcile(db, limit=_EMBEDDING_RECONCILE_LIMIT)
    except DBAPIError as exc:
        sqlstate = getattr(exc.orig, "sqlstate", None)
        if sqlstate in TRANSACTION_CONFLICTS:
            logger.warning(
                "embedding reconcile (%s) lost a race (%s); retrying next tick", side, sqlstate
            )
        else:
            logger.exception("embedding reconcile (%s) failed", side)
        return 0, 0
    except Exception:
        logger.exception("embedding reconcile (%s) failed", side)
        return 0, 0
    return result.filled, result.misses


async def _run_embedding_reconcile() -> None:
    """Fills missing and stale-model vectors of products, then wants, each in
    its own session and with its own error handling. Scheduled with the flag
    off too, so it returns at once while no embedder is set. A lost race
    (deadlock or serialization failure) is one WARNING and the next tick
    repeats the work; any other failure is logged once with its traceback
    and never re-raised."""
    if not embeddings_service.is_enabled():
        return
    started = time.monotonic()
    products, product_misses = await _reconcile_side(
        "products", product_embeddings.reconcile_embeddings
    )
    wants, want_misses = await _reconcile_side("wants", wants_embeddings.reconcile_embeddings)
    misses = product_misses + want_misses
    logger.log(
        logging.INFO if products or wants or misses else logging.DEBUG,
        "embedding reconcile: products=%d wants=%d misses=%d duration_ms=%d",
        products,
        wants,
        misses,
        (time.monotonic() - started) * 1000,
    )


async def _run_email_send() -> None:
    """One send batch in its own session; the batch commits and logs its own
    summary. A lost race (deadlock or serialization failure) is one WARNING
    and the next tick repeats the work; any other failure is logged once with
    its traceback and never re-raised, so the job keeps running."""
    global _email_send_in_flight
    _email_send_in_flight = asyncio.current_task()
    try:
        async with async_session_factory() as db:
            await email_sending.run_send_batch(db)
    except DBAPIError as exc:
        sqlstate = getattr(exc.orig, "sqlstate", None)
        if sqlstate in TRANSACTION_CONFLICTS:
            logger.warning("email send lost a race (%s); retrying next tick", sqlstate)
        else:
            logger.exception("email send run failed")
    except Exception:
        logger.exception("email send run failed")
    finally:
        _email_send_in_flight = None


async def _run_analytics_rollup() -> None:
    """One rollup and purge run in its own session (only the purge of raw
    events past their 60 days while `ANALYTICS_ENABLED` is false); the run
    commits each day and purge batch itself. One INFO summary line when days were rolled up or
    events purged (the cohorts alone, recomputed every run, log at DEBUG). A lost
    race (deadlock or serialization failure) is one WARNING and the next run
    repeats the work; any other failure is logged once with its traceback
    and never re-raised, so the job keeps running."""
    started = time.monotonic()
    try:
        async with async_session_factory() as db:
            result = await analytics_rollup.run_rollup(
                db, today=clock.local_now().date(), roll_up=settings.analytics_enabled
            )
    except DBAPIError as exc:
        sqlstate = getattr(exc.orig, "sqlstate", None)
        if sqlstate in TRANSACTION_CONFLICTS:
            logger.warning("analytics rollup lost a race (%s); retrying next run", sqlstate)
        else:
            logger.exception("analytics rollup run failed")
        return
    except Exception:
        logger.exception("analytics rollup run failed")
        return
    logger.log(
        logging.INFO if result.days or result.purged else logging.DEBUG,
        "analytics rollup: days=%d cohorts=%d purged=%d ms=%d",
        result.days,
        result.cohorts,
        result.purged,
        (time.monotonic() - started) * 1000,
    )


async def _finish_email_send(timeout: float) -> None:
    """Waits up to `timeout` for a running send batch, never cancelling it;
    the scheduler's shutdown then cancels whatever is still running."""
    task = _email_send_in_flight
    if task is not None and not task.done():
        await asyncio.wait({task}, timeout=timeout)


def _check_email_settings() -> None:
    """Refuses to start while `EMAIL_ENABLED=true` lacks a required setting,
    naming only the variables, then logs the e-mail flags. Never logs a value."""
    errors = settings.email_configuration_errors
    if errors:
        message = f"e-mail settings missing or invalid: {', '.join(errors)}"
        logger.error(message)
        raise RuntimeError(message)
    logger.info(
        "EMAIL_ENABLED=%s EMAIL_NOTIFICATIONS_ENABLED=%s EMAIL_BACKEND=%s",
        settings.email_enabled,
        settings.email_notifications_enabled,
        settings.email_backend,
    )
    if settings.email_enabled and settings.email_backend != "mailgun":
        logger.warning(
            "EMAIL_BACKEND=%s with EMAIL_ENABLED=true: mail is not delivered to real inboxes",
            settings.email_backend,
        )


_OLD_WANTS_SCHEMA = "schema is the old 0099; run the amended-0099 runbook (architecture.md)"


async def _check_wants_contract() -> None:
    """Refuses to start on a database still at the old 0099, which lacks the
    objects the matcher service reads."""
    async with async_session_factory() as db:
        present = await db.scalar(
            text("SELECT to_regclass('public.matchable_listings') IS NOT NULL")
        )
    if not present:
        logger.error(_OLD_WANTS_SCHEMA)
        raise RuntimeError(_OLD_WANTS_SCHEMA)


_SIMILAR_SCHEMA = text(
    """
    SELECT to_regclass('public.product_embeddings') IS NOT NULL AS product_embeddings,
           to_regclass('public.want_embeddings') IS NOT NULL AS want_embeddings,
           EXISTS (
               SELECT 1 FROM pg_attribute
               WHERE attrelid = to_regclass('public.wants')
                 AND attname = 'similar_requested_at' AND NOT attisdropped
           ) AS "wants.similar_requested_at"
    """
)


async def _check_similar_schema() -> None:
    """Refuses to start on a database without migration 0101, whatever
    `EMBEDDINGS_ENABLED` says: the ORM maps `wants.similar_requested_at`, so
    every want read needs it."""
    async with async_session_factory() as db:
        present = (await db.execute(_SIMILAR_SCHEMA)).mappings().one()
    missing = [name for name, exists in present.items() if not exists]
    if missing:
        message = (
            f"schema lacks migration 0101 ({', '.join(missing)} missing); run alembic upgrade head"
        )
        logger.error(message)
        raise RuntimeError(message)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Starts the 60 s outbox poller as a background task alongside the app
    process, after wiring every vertical's outbox event handlers. Also
    starts the term-end scan, superseded-media sweep and embedding reconcile jobs, and the
    e-mail send job while `EMAIL_ENABLED=true` and the analytics job (the
    rollup while `ANALYTICS_ENABLED=true`, the 60-day purge always), on an
    `AsyncIOScheduler` (APScheduler, interval-based) — the same "started on
    startup, cancelled/shut down on shutdown" lifecycle shape as the outbox
    poller, using APScheduler's own `start`/`shutdown(wait=False)` API
    rather than a second sleep loop. On shutdown the scheduler is paused and
    an in-flight e-mail send batch is asked to stop before its next send and
    gets up to 8 s to write its outcomes before the jobs are cancelled."""
    global _outbox_task, _term_end_scheduler
    clock.check_timezone()
    install_access_log_filter()
    _check_email_settings()
    await _check_wants_contract()
    await _check_similar_schema()
    logger.info(
        "MODERATION_TEXT_ENABLED=%s MODERATION_IMAGE_ENABLED=%s EMBEDDINGS_ENABLED=%s "
        "ANALYTICS_ENABLED=%s",
        settings.moderation_text_enabled,
        settings.moderation_image_enabled,
        settings.embeddings_enabled,
        settings.analytics_enabled,
    )
    if settings.legacy_moderation_enabled is not None:
        logger.warning(
            "MODERATION_ENABLED is no longer read; use MODERATION_TEXT_ENABLED "
            "and MODERATION_IMAGE_ENABLED"
        )
    if settings.moderation_text_enabled:
        # Imported here so the `ml` dependency group is needed only when enabled;
        # a load error propagates and aborts startup.
        from app.moderation.onnx_models import OnnxTextClassifier

        text_guard.set_classifier(OnnxTextClassifier(Path(settings.moderation_models_dir) / "text"))
    if settings.embeddings_enabled:
        # Lazy for the same reason; a load or `model_id.txt` error aborts startup.
        from app.embeddings.onnx_embedder import OnnxEmbedder

        embeddings_service.set_embedder(OnnxEmbedder(Path(settings.embeddings_model_dir)))
    if settings.email_enabled:
        set_sender(build_sender(settings))

    notifications_outbox_listener.register()
    storage_outbox_listener.register()
    wants_bells_due.register()
    product_embeddings.register()
    wants_embeddings.register()
    _outbox_task = asyncio.create_task(outbox_scheduler.run_forever())

    # APScheduler's default 1s misfire grace drops every run that starts even
    # slightly late (the event loop is often busy for a few seconds), so the
    # job never ran. Run late jobs anyway, collapsing any backlog into one.
    _term_end_scheduler = AsyncIOScheduler(
        job_defaults={"misfire_grace_time": None, "coalesce": True}
    )
    _term_end_scheduler.add_job(
        _run_term_end_scan, "interval", minutes=_TERM_END_SCAN_INTERVAL_MINUTES
    )
    _term_end_scheduler.add_job(_run_media_sweep, "interval", minutes=_MEDIA_SWEEP_INTERVAL_MINUTES)
    _term_end_scheduler.add_job(
        _run_attendance_close, "interval", minutes=_ATTENDANCE_CLOSE_INTERVAL_MINUTES
    )
    _term_end_scheduler.add_job(
        _run_embedding_reconcile, "interval", minutes=_EMBEDDING_RECONCILE_INTERVAL_MINUTES
    )
    if settings.email_enabled:
        _term_end_scheduler.add_job(
            _run_email_send,
            "interval",
            seconds=_EMAIL_SEND_INTERVAL_SECONDS,
            max_instances=1,
        )
    _term_end_scheduler.add_job(
        _run_analytics_rollup,
        "interval",
        minutes=_ANALYTICS_ROLLUP_INTERVAL_MINUTES,
        max_instances=1,
    )
    _term_end_scheduler.start()

    yield

    _outbox_task.cancel()
    with contextlib.suppress(asyncio.CancelledError):
        await _outbox_task
    # Pausing stops new runs; an in-flight send batch stops before its next
    # send, requeues what it has not attempted and may finish first.
    email_sending.request_stop()
    _term_end_scheduler.pause()
    await _finish_email_send(_EMAIL_SEND_SHUTDOWN_WAIT_SECONDS)
    _term_end_scheduler.shutdown(wait=False)
    email_sending.allow_sends()
    text_guard.set_classifier(None)
    embeddings_service.set_embedder(None)
    set_sender(None)


app = FastAPI(lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_allowed_origins_list,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
    allow_credentials=True,
)
# `GET /api/categories` returns the whole tree (~580 KB of JSON).
app.add_middleware(GZipMiddleware, minimum_size=1000)

# Legacy flat-envelope handlers — global (Groups 3 and 4).
register_exception_handlers(app)
register_auth_exception_handlers(app)

# Routers — specific paths before the 404 catch-all (system_router last).
app.include_router(auth_router)
app.include_router(oauth2_router)
app.include_router(oauth2_metadata_router)
app.include_router(product_router)
app.include_router(category_router)
app.include_router(plugin_router)
app.include_router(users_router)
app.include_router(users_admin_router)
app.include_router(pages_router)
app.include_router(groups_router)
app.include_router(organizations_router)
app.include_router(locations_router)
app.include_router(events_router)
app.include_router(families_router)
app.include_router(inventory_router)
app.include_router(notifications_router)
app.include_router(messaging_router)
app.include_router(messaging_admin_router)
app.include_router(moderation_router)
app.include_router(search_router)
app.include_router(analytics_ingest_router)
app.include_router(analytics_admin_router)
app.include_router(analytics_organizer_router)
app.include_router(wants_router)
app.include_router(points_router)
app.include_router(email_router)
app.include_router(settings_router)
app.include_router(settings_public_router)
app.include_router(plans_router)
app.include_router(scenes_admin_router)
app.include_router(scenes_admin_user_router)
app.include_router(scenes_public_router)
app.include_router(scenes_user_router)
app.include_router(system_router)
