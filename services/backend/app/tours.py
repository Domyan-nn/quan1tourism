"""Tour drafts and public releases pinned to reviewed place snapshots."""

import copy
import json
import math

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from .auth import require
from .content import audit, check_revision, iso, text_snapshot, touch
from .db import get_db
from .languages import get_language, languages
from .models import Poi, Release, Tour, TourRelease, TourStop, User

router = APIRouter(prefix="/api/v1", tags=["tours"])
staff = require("editor", "reviewer", "admin")
administrator = require("admin")


class TourInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=180)
    description: str = Field(default="", max_length=2000)
    duration_minutes: int = Field(default=60, ge=5, le=1440, strict=True)
    stops: list[str] = Field(default_factory=list, max_length=30)
    revision: int = Field(default=1, ge=1, strict=True)

    @field_validator("stops")
    @classmethod
    def distinct_stops(cls, values):
        if len(values) != len(set(values)) or any(not value or len(value) > 32 for value in values):
            raise ValueError("Choose distinct place identifiers")
        return values


class TourUpdate(TourInput):
    revision: int = Field(ge=1, strict=True)


class TourAction(BaseModel):
    model_config = ConfigDict(extra="forbid")
    revision: int = Field(ge=1, strict=True)


class TourPublication(TourAction):
    confirmed_review: bool = False


def get_tour(db: Session, tour_id: str, *, lock=False):
    query = select(Tour).where(Tour.id == tour_id)
    if lock:
        query = query.with_for_update()
    tour = db.scalar(query)
    if not tour:
        raise HTTPException(404, "Không tìm thấy tuyến tham quan.")
    return tour


def current_release(db, tour_id):
    return db.scalar(select(TourRelease).where(TourRelease.tour_id == tour_id, TourRelease.is_current.is_(True)))


def admin_data(tour, db):
    return {
        "id": tour.id, "name": tour.name, "description": tour.description,
        "duration_minutes": tour.duration_minutes, "status": tour.status,
        "revision": tour.revision, "updated_at": iso(tour.updated_at),
        "stops": [stop.poi_id for stop in tour.stop_rows],
        "has_published": current_release(db, tour.id) is not None,
    }


def record_audit(db, user, tour, action, release_id=None):
    detail = {"tour_id": tour.id, "name": tour.name, "revision": tour.revision}
    if release_id:
        detail["release_id"] = release_id
    audit(db, user, None, action, json.dumps(detail, ensure_ascii=False))


def set_input(tour, data, db):
    if data.stops:
        found = set(db.scalars(select(Poi.id).where(Poi.id.in_(data.stops))))
        if found != set(data.stops):
            raise HTTPException(422, "Một địa điểm đã chọn không còn tồn tại. Hãy mở lại danh sách.")
    tour.name = data.name
    tour.description = data.description
    tour.duration_minutes = data.duration_minutes
    tour.status = "draft"
    # Delete first so reordering never collides with the per-tour POI unique key.
    if tour.stop_rows:
        tour.stop_rows.clear()
        db.flush()
    tour.stop_rows = [TourStop(position=position, poi_id=poi_id) for position, poi_id in enumerate(data.stops)]


@router.get("/admin/tours")
def list_admin_tours(db: Session = Depends(get_db), user: User = Depends(staff)):
    return {"items": [admin_data(tour, db) for tour in db.scalars(
        select(Tour).order_by(Tour.updated_at.desc(), Tour.id)
    )]}


@router.get("/admin/tours/{tour_id}")
def admin_tour(tour_id: str, db: Session = Depends(get_db), user: User = Depends(staff)):
    return admin_data(get_tour(db, tour_id), db)


@router.post("/admin/tours", status_code=201)
def create_tour(data: TourInput, db: Session = Depends(get_db), user: User = Depends(administrator)):
    tour = Tour(revision=1)
    set_input(tour, data, db)
    db.add(tour)
    db.flush()
    record_audit(db, user, tour, "tour_create")
    db.commit()
    return admin_data(tour, db)


@router.put("/admin/tours/{tour_id}")
def update_tour(tour_id: str, data: TourUpdate,
                db: Session = Depends(get_db), user: User = Depends(administrator)):
    tour = get_tour(db, tour_id, lock=True)
    check_revision(tour, data.revision)
    touch(tour)
    set_input(tour, data, db)
    record_audit(db, user, tour, "tour_update")
    db.commit()
    return admin_data(tour, db)


def published_places(db, poi_ids):
    if not poi_ids:
        return {}
    return {release.poi_id: release for release in db.scalars(
        select(Release).join(Poi, Poi.id == Release.poi_id).where(
            Release.poi_id.in_(poi_ids), Release.is_current.is_(True), Poi.status != "archived",
        )
    )}


def publication_snapshot(tour, db):
    if len(tour.stop_rows) < 2:
        raise HTTPException(422, "Chọn ít nhất hai địa điểm trước khi công bố tuyến tham quan.")
    available = published_places(db, [stop.poi_id for stop in tour.stop_rows])
    enabled = languages(db, enabled_only=True)
    enabled_codes = {language.code for language in enabled}
    required_codes = {language.code for language in enabled if language.required}
    stops = []
    for stop in tour.stop_rows:
        release = available.get(stop.poi_id)
        if not release:
            raise HTTPException(422, "Tất cả điểm dừng phải được công bố trước khi công bố tuyến tham quan.")
        poi = text_snapshot(release.snapshot, enabled_codes)
        lat, lon = poi.get("latitude"), poi.get("longitude")
        if not (isinstance(lat, (int, float)) and isinstance(lon, (int, float))
                and math.isfinite(lat) and math.isfinite(lon) and -90 <= lat <= 90 and -180 <= lon <= 180):
            raise HTTPException(422, "Mỗi điểm dừng phải có tọa độ đã được công bố.")
        if any(not poi.get("translations", {}).get(code, {}).get("tts_ready") for code in required_codes):
            raise HTTPException(422, "Mỗi điểm dừng phải có nội dung công khai ở các ngôn ngữ bắt buộc.")
        # Retain the publication boundary for later language-toggle filtering.
        poi["published_language_codes"] = list(poi.get("translations", {}))
        stops.append({"position": stop.position, "poi_release_id": release.id, "poi": poi})
    return {
        "id": tour.id, "name": tour.name, "description": tour.description,
        "duration_minutes": tour.duration_minutes, "stop_count": len(stops), "stops": stops,
    }


@router.post("/admin/tours/{tour_id}/publish")
def publish_tour(tour_id: str, data: TourPublication,
                 db: Session = Depends(get_db), user: User = Depends(administrator)):
    tour = get_tour(db, tour_id, lock=True)
    check_revision(tour, data.revision)
    if not data.confirmed_review:
        raise HTTPException(422, "Xác nhận đã kiểm tra thứ tự, vị trí và nội dung của tuyến tham quan.")
    if tour.status == "published":
        raise HTTPException(409, "Tuyến đã được công bố. Lưu bản nháp trước khi phát hành phiên bản mới.")
    snapshot = publication_snapshot(tour, db)
    touch(tour)
    tour.status = "published"
    for previous in db.scalars(select(TourRelease).where(
        TourRelease.tour_id == tour.id, TourRelease.is_current.is_(True)
    )):
        previous.is_current = False
    release = TourRelease(tour_id=tour.id, revision=tour.revision, snapshot=snapshot)
    db.add(release)
    db.flush()
    record_audit(db, user, tour, "tour_publish", release.id)
    db.commit()
    return admin_data(tour, db)


@router.post("/admin/tours/{tour_id}/archive")
def archive_tour(tour_id: str, data: TourAction,
                 db: Session = Depends(get_db), user: User = Depends(administrator)):
    tour = get_tour(db, tour_id, lock=True)
    check_revision(tour, data.revision)
    if tour.status == "archived":
        raise HTTPException(409, "Tuyến tham quan đã được ẩn.")
    touch(tour)
    tour.status = "archived"
    for release in db.scalars(select(TourRelease).where(
        TourRelease.tour_id == tour.id, TourRelease.is_current.is_(True)
    )):
        release.is_current = False
    record_audit(db, user, tour, "tour_archive")
    db.commit()
    return admin_data(tour, db)


def public_data(release, available, enabled_codes, *, detail=False):
    snapshot = release.snapshot
    stops = snapshot.get("stops", [])
    if not stops or any(stop["poi"]["id"] not in available for stop in stops):
        return None
    result = {key: snapshot[key] for key in ("id", "name", "description", "duration_minutes", "stop_count")}
    result.update(release_id=release.id, revision=release.revision, created_at=iso(release.created_at))
    if detail:
        result["stops"] = [
            {"position": stop["position"], "poi_release_id": stop["poi_release_id"],
             "poi": text_snapshot(copy.deepcopy(stop["poi"]), enabled_codes)} for stop in stops
        ]
    return result


@router.get("/tours")
def public_tours(locale: str = Query("vi", max_length=35), db: Session = Depends(get_db)):
    get_language(db, locale, enabled_only=True)
    enabled_codes = {language.code for language in languages(db, enabled_only=True)}
    releases = list(db.scalars(select(TourRelease).join(Tour, Tour.id == TourRelease.tour_id).where(
        TourRelease.is_current.is_(True), Tour.status != "archived",
    ).order_by(TourRelease.created_at.desc(), TourRelease.id)))
    poi_ids = {stop["poi"]["id"] for release in releases for stop in release.snapshot.get("stops", [])}
    available = published_places(db, poi_ids)
    return {"items": [item for release in releases if (
        item := public_data(release, available, enabled_codes)
    ) is not None]}


@router.get("/tours/{tour_id}")
def public_tour(tour_id: str, locale: str = Query("vi", max_length=35), db: Session = Depends(get_db)):
    get_language(db, locale, enabled_only=True)
    release = db.scalar(select(TourRelease).join(Tour, Tour.id == TourRelease.tour_id).where(
        TourRelease.tour_id == tour_id, TourRelease.is_current.is_(True), Tour.status != "archived",
    ))
    if release:
        available = published_places(db, {stop["poi"]["id"] for stop in release.snapshot.get("stops", [])})
        enabled_codes = {language.code for language in languages(db, enabled_only=True)}
        if result := public_data(release, available, enabled_codes, detail=True):
            return result
    raise HTTPException(404, "Tuyến tham quan chưa công khai hoặc có điểm dừng không còn khả dụng.")
