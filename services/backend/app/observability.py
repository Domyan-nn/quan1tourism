"""Request timing without bodies, query strings, credentials or visitor identifiers."""

import json
import logging
import time
from contextvars import ContextVar

from fastapi import APIRouter, Depends
from sqlalchemy import event, func, select, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from .auth import require
from .content import iso
from .db import get_db
from .models import AiJob, AiWorker, User, now
from .release import SCHEMA_REVISION

request_metrics = ContextVar("request_metrics", default=None)
logger = logging.getLogger("quan1.requests")
router = APIRouter(prefix="/api/v1/admin", tags=["operations"])


@event.listens_for(Engine, "before_cursor_execute")
def before_query(conn, cursor, statement, parameters, context, executemany):
    context.quan1_started = time.perf_counter()


@event.listens_for(Engine, "after_cursor_execute")
def after_query(conn, cursor, statement, parameters, context, executemany):
    metrics = request_metrics.get()
    if metrics is not None:
        metrics["db_queries"] += 1
        metrics["db_ms"] += (time.perf_counter() - context.quan1_started) * 1000


def log_request(request, request_id, started, status, metrics):
    route = request.scope.get("route")
    record = {"event": "http_request", "request_id": request_id, "method": request.method,
        "route": getattr(route, "path", "unmatched"), "status": status,
        "duration_ms": round((time.perf_counter() - started) * 1000, 2),
        "db_queries": metrics["db_queries"], "db_ms": round(metrics["db_ms"], 2)}
    logger.log(logging.ERROR if status >= 500 else logging.INFO, json.dumps(record))


@router.get("/operations")
def operations(db: Session = Depends(get_db), user: User = Depends(require("admin"))):
    started = time.perf_counter()
    revision = db.scalar(text("SELECT version_num FROM alembic_version"))
    latency = round((time.perf_counter() - started) * 1000, 2)
    counts = dict(db.execute(select(AiJob.status, func.count()).group_by(AiJob.status)).all())
    oldest = db.scalar(select(func.min(AiJob.created_at)).where(AiJob.status == "queued"))
    measured = now()
    if oldest and oldest.tzinfo is None:
        oldest = oldest.replace(tzinfo=measured.tzinfo)
    return {"measured_at": measured.isoformat(), "schema_ready": revision == SCHEMA_REVISION,
        "schema_revision": revision, "db_probe_ms": latency, "ai_jobs": counts,
        "oldest_queued_seconds": round((measured - oldest).total_seconds()) if oldest else 0,
        "expired_leases": db.scalar(select(func.count()).select_from(AiJob).where(
            AiJob.status == "running", AiJob.lease_until < measured)),
        "worker_last_seen": iso(seen) if (seen := db.scalar(select(func.max(AiWorker.seen_at)))) else None}
