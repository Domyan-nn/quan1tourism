from sqlalchemy import func, select

from app import seed as seed_module
from app.models import Audit, Poi, Release, Tour, TourRelease, TourStop


def test_demo_tours_are_drafts_without_approvals_or_public_releases(env, monkeypatch):
    client, factory, _ = env
    monkeypatch.setattr(seed_module, "SessionLocal", factory)
    seed_module.seed()

    with factory() as db:
        tours = {tour.id: tour for tour in db.scalars(select(Tour))}
        assert set(tours) == {"demo-tour-heritage", "demo-tour-riverside"}
        expected = {
            "demo-tour-heritage": (45, ["demo-01", "demo-02", "demo-03"]),
            "demo-tour-riverside": (60, ["demo-05", "demo-06", "demo-11"]),
        }
        for tour_id, (duration, stops) in expected.items():
            tour = tours[tour_id]
            assert tour.status == "draft" and tour.revision == 1
            assert "mẫu" in tour.name and "xác minh" in tour.description
            assert tour.duration_minutes == duration
            assert [stop.poi_id for stop in tour.stop_rows] == stops
            assert [stop.position for stop in tour.stop_rows] == [0, 1, 2]
        pois = list(db.scalars(select(Poi)))
        assert len(pois) == 12
        assert all(poi.status == "draft" and poi.is_demo for poi in pois)
        assert db.scalar(select(func.count()).select_from(Release)) == 0
        assert db.scalar(select(func.count()).select_from(TourRelease)) == 0

    assert client.get("/api/v1/tours").json() == {"items": []}
    assert client.get("/api/v1/tours/demo-tour-heritage").status_code == 404
    assert client.get("/api/v1/tours/demo-tour-riverside").status_code == 404


def test_demo_seed_preserves_edited_tour_and_stop_order_on_repeat(env, monkeypatch):
    _, factory, _ = env
    monkeypatch.setattr(seed_module, "SessionLocal", factory)
    seed_module.seed()
    with factory() as db:
        tour = db.get(Tour, "demo-tour-heritage")
        tour.name = "Tuyến đã được người dùng chỉnh sửa"
        tour.description = "Giữ nội dung biên tập riêng."
        tour.duration_minutes = 75
        tour.revision = 2
        tour.stop_rows.clear()
        db.flush()
        tour.stop_rows = [
            TourStop(position=0, poi_id="demo-03"),
            TourStop(position=1, poi_id="demo-01"),
        ]
        db.commit()
        initial_audits = db.scalar(select(func.count()).select_from(Audit))

    seed_module.seed()
    with factory() as db:
        tour = db.get(Tour, "demo-tour-heritage")
        assert tour.name == "Tuyến đã được người dùng chỉnh sửa"
        assert tour.description == "Giữ nội dung biên tập riêng."
        assert tour.duration_minutes == 75 and tour.revision == 2
        assert [stop.poi_id for stop in tour.stop_rows] == ["demo-03", "demo-01"]
        assert db.scalar(select(func.count()).select_from(Tour)) == 2
        assert db.scalar(select(func.count()).select_from(Poi)) == 12
        assert db.scalar(select(func.count()).select_from(Audit)) == initial_audits
        assert db.scalar(select(func.count()).select_from(TourRelease)) == 0
