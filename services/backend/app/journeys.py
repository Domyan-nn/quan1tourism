"""Explicit visitor actions, idempotent across retries and offline replay."""

from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

from .auth import digest, optional_user, require
from .db import get_db
from .models import JourneyEvent, Tour, TourRelease, User, now
from .public_schemas import JourneyInput
from .rate_limits import consume

router = APIRouter(prefix="/api/v1", tags=["journeys"])


@router.post("/journeys", status_code=204)
def record_journey(data: JourneyInput, request: Request, db: Session = Depends(get_db)):
    user = optional_user(request, db)
    if user and user.role != "visitor":
        return
    consume(request, db, "journey", limit=300, seconds=60)
    release = db.get(TourRelease, data.release_id)
    if not release:
        raise HTTPException(404, "Không tìm thấy bản phát hành tuyến tham quan.")
    stop_ids = {stop["poi"]["id"] for stop in release.snapshot.get("stops", [])}
    if ((data.kind in {"stop_completed", "playback_error"} and data.poi_id not in stop_ids)
            or (data.kind in {"tour_started", "tour_completed"} and data.poi_id)):
        raise HTTPException(422, "Điểm dừng không thuộc bản phát hành này.")
    session_hash = digest(request.state.visit_session)
    scope = (JourneyEvent.session_hash == session_hash, JourneyEvent.run_id == data.run_id,
             JourneyEvent.release_id == data.release_id)
    if data.kind != "tour_started" and not db.scalar(select(JourneyEvent.id).where(
            *scope, JourneyEvent.kind == "tour_started")):
        raise HTTPException(409, "Cần gửi sự kiện bắt đầu trước các bước tiếp theo.")
    if data.kind == "tour_completed":
        completed = set(db.scalars(select(JourneyEvent.poi_id).where(*scope, JourneyEvent.kind == "stop_completed")))
        if not stop_ids or not stop_ids <= completed:
            raise HTTPException(409, "Chưa hoàn thành tất cả điểm dừng.")
    # The logical step is the idempotency key. A new run is a distinct visit.
    event_id = digest(":".join([session_hash, data.run_id, data.release_id, data.kind, data.poi_id]))
    insert = sqlite_insert if db.bind.dialect.name == "sqlite" else pg_insert
    db.execute(insert(JourneyEvent).values(id=event_id, session_hash=session_hash, run_id=data.run_id,
        tour_id=release.tour_id, release_id=release.id, kind=data.kind, poi_id=data.poi_id, recorded_at=now())
        .on_conflict_do_nothing())
    db.commit()


@router.get("/admin/journeys")
def journey_statistics(db: Session = Depends(get_db), user: User = Depends(require("admin"))):
    # Cohort by start time: late offline completion belongs to its recorded start.
    since = now() - timedelta(days=30)
    runs = select(JourneyEvent.session_hash, JourneyEvent.run_id, JourneyEvent.release_id).where(
        JourneyEvent.kind == "tour_started", JourneyEvent.recorded_at >= since).subquery()
    rows = db.execute(select(JourneyEvent.tour_id, JourneyEvent.kind, func.count()).join(runs,
        (JourneyEvent.session_hash == runs.c.session_hash) & (JourneyEvent.run_id == runs.c.run_id)
        & (JourneyEvent.release_id == runs.c.release_id))
        .group_by(JourneyEvent.tour_id, JourneyEvent.kind)).all()
    per_tour, totals = {}, {}
    for tour_id, kind, count in rows:
        per_tour.setdefault(tour_id, {})[kind] = count
        totals[kind] = totals.get(kind, 0) + count
    names = dict(db.execute(select(Tour.id, Tour.name).where(Tour.id.in_(per_tour))).all()) if per_tour else {}

    def summary(counts):
        started, completed = counts.get("tour_started", 0), counts.get("tour_completed", 0)
        return {"started": started, "completed": completed,
                "completion_rate": round(completed / started, 4) if started else None,
                "stops_completed": counts.get("stop_completed", 0),
                "stops_with_playback_error": counts.get("playback_error", 0)}

    tours = sorted(({"tour_id": tour_id, "name": names.get(tour_id, ""), **summary(counts)}
                    for tour_id, counts in per_tour.items()), key=lambda row: (-row["started"], row["name"]))
    return {"window_days": 30, **summary(totals), "tours": tours,
            "measurement": "explicit_actions_by_received_start_time"}
