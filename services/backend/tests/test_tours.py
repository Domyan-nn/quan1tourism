import copy
import json

from sqlalchemy import select

from app.models import Audit, Language, Poi, Release, TourRelease
from conftest import login
from test_workflow import draft_payload


def place(client, name, *, published=True, coordinates=True, translations=None):
    payload = draft_payload() | {"name": name}
    if published:
        payload["status"] = "published"
    if coordinates:
        payload.update(latitude=10.775, longitude=106.7)
    if translations:
        payload["translations"].update(translations)
    response = client.post("/api/v1/admin/pois", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def tour_payload(*places):
    return {"name": "Dạo bước Sài Gòn", "description": "Hai câu chuyện trong một hành trình.",
            "duration_minutes": 45, "stops": [poi["id"] for poi in places]}


def create_tour(client, *places):
    response = client.post("/api/v1/admin/tours", json=tour_payload(*places))
    assert response.status_code == 201, response.text
    return response.json()


def publish_tour(client, tour, **overrides):
    return client.post(f"/api/v1/admin/tours/{tour['id']}/publish", json={
        "revision": tour["revision"], "confirmed_review": True, **overrides,
    })


def complete_tour(client):
    login(client, "admin")
    first = place(client, "Điểm đầu")
    second = place(client, "Điểm tiếp theo")
    tour = create_tour(client, first, second)
    published = publish_tour(client, tour)
    assert published.status_code == 200, published.text
    return published.json(), first, second


def test_tours_keep_drafts_private_and_writes_admin_only(env):
    client, _, _ = env
    assert client.get("/api/v1/admin/tours").status_code == 401
    assert client.post("/api/v1/admin/tours", json=tour_payload()).status_code == 401
    login(client, "admin")
    tour = create_tour(client)
    client.post("/api/v1/auth/logout")
    assert client.get("/api/v1/tours").json() == {"items": []}
    assert client.get(f"/api/v1/tours/{tour['id']}").status_code == 404
    assert client.get(f"/api/v1/admin/tours/{tour['id']}").status_code == 401
    for role in ("editor", "reviewer"):
        login(client, role)
        assert client.get("/api/v1/admin/tours").json()["items"][0]["id"] == tour["id"]
        assert client.post("/api/v1/admin/tours", json=tour_payload()).status_code == 403
        assert client.put(f"/api/v1/admin/tours/{tour['id']}", json=tour_payload() | {
            "revision": tour["revision"],
        }).status_code == 403
        assert publish_tour(client, tour).status_code == 403
        assert client.post(f"/api/v1/admin/tours/{tour['id']}/archive", json={
            "revision": tour["revision"],
        }).status_code == 403


def test_tour_publication_requires_review_two_public_geolocated_places(env):
    client, _, _ = env
    login(client, "admin")
    tour = create_tour(client)
    assert publish_tour(client, tour).status_code == 422
    first = place(client, "Điểm đã công bố")
    unpublished = place(client, "Điểm chưa công bố", published=False)
    tour = create_tour(client, first, unpublished)
    assert publish_tour(client, tour).status_code == 422
    no_coordinates = place(client, "Điểm chưa có tọa độ", coordinates=False)
    tour = create_tour(client, first, no_coordinates)
    assert publish_tour(client, tour).status_code == 422
    second = place(client, "Điểm có tọa độ")
    tour = create_tour(client, first, second)
    assert publish_tour(client, tour, confirmed_review=False).status_code == 422
    assert publish_tour(client, tour).status_code == 200


def test_required_language_must_be_public_in_each_stop_snapshot(env):
    client, factory, _ = env
    login(client, "admin")
    first = place(client, "Điểm một")
    second = place(client, "Điểm hai")
    tour = create_tour(client, first, second)
    with factory() as db:
        language = db.get(Language, "fr")
        language.enabled = True
        language.required = True
        db.commit()
    assert publish_tour(client, tour).status_code == 422


def test_published_tour_has_ordered_pinned_snapshots_without_counting_views(env):
    client, factory, _ = env
    tour, first, second = complete_tour(client)
    client.post("/api/v1/auth/logout")
    response = client.get(f"/api/v1/tours/{tour['id']}")
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert "quan1_visit=" in response.headers.get("set-cookie", "")
    detail = response.json()
    assert detail["revision"] == tour["revision"]
    assert [stop["position"] for stop in detail["stops"]] == [0, 1]
    assert [stop["poi"]["id"] for stop in detail["stops"]] == [first["id"], second["id"]]
    assert all(stop["poi_release_id"] for stop in detail["stops"])
    assert detail["stop_count"] == 2 and detail["duration_minutes"] == 45
    summary = client.get("/api/v1/tours").json()["items"][0]
    assert summary == {key: value for key, value in detail.items() if key != "stops"}
    with factory() as db:
        assert all(poi.view_count == 0 and poi.listen_count == 0 for poi in db.scalars(select(Poi)))


def test_draft_reordering_preserves_tour_release_until_republished(env):
    client, factory, _ = env
    tour, first, second = complete_tour(client)
    public_before = client.get(f"/api/v1/tours/{tour['id']}").json()
    response = client.put(f"/api/v1/admin/tours/{tour['id']}", json=tour_payload(second, first) | {
        "name": "Tên bản nháp", "revision": tour["revision"],
    })
    assert response.status_code == 200, response.text
    draft = response.json()
    assert draft["status"] == "draft" and draft["has_published"]
    assert draft["stops"] == [second["id"], first["id"]]
    assert client.get(f"/api/v1/tours/{tour['id']}").json() == public_before
    response = publish_tour(client, draft)
    assert response.status_code == 200
    public_after = client.get(f"/api/v1/tours/{tour['id']}").json()
    assert public_after["name"] == "Tên bản nháp"
    assert public_after["release_id"] != public_before["release_id"]
    assert public_after["stops"][0]["poi"]["id"] == second["id"]
    with factory() as db:
        releases = list(db.scalars(select(TourRelease).where(TourRelease.tour_id == tour["id"])))
        assert len(releases) == 2
        previous = next(release for release in releases if release.id == public_before["release_id"])
        assert previous.snapshot["name"] == public_before["name"] and not previous.is_current


def test_republishing_or_drafting_place_never_changes_pinned_tour_text(env):
    client, factory, _ = env
    tour, first, _ = complete_tour(client)
    public_before = client.get(f"/api/v1/tours/{tour['id']}").json()
    changed = draft_payload() | {"name": "Tên địa điểm mới", "latitude": 10.8, "longitude": 106.8,
                                 "revision": first["revision"]}
    changed["translations"]["vi"]["text"] = "Bài viết mới chưa thuộc phiên bản tour."
    response = client.put(f"/api/v1/admin/pois/{first['id']}", json=changed)
    assert response.status_code == 200
    assert client.get(f"/api/v1/tours/{tour['id']}").json() == public_before
    changed.update(revision=response.json()["revision"], status="published")
    response = client.put(f"/api/v1/admin/pois/{first['id']}", json=changed)
    assert response.status_code == 200, response.text
    assert client.get(f"/api/v1/tours/{tour['id']}").json() == public_before
    with factory() as db:
        snapshot = db.scalar(select(TourRelease)).snapshot
        assert snapshot["stops"][0]["poi"]["translations"]["vi"]["text"] != changed["translations"]["vi"]["text"]


def test_withdrawing_a_place_hides_its_tours_without_destroying_history(env):
    client, factory, _ = env
    tour, first, _ = complete_tour(client)
    with factory() as db:
        before = copy.deepcopy(db.scalar(select(TourRelease)).snapshot)
    response = client.put(f"/api/v1/admin/pois/{first['id']}", json=draft_payload() | {
        "name": first["name"], "revision": first["revision"], "status": "archived",
    })
    assert response.status_code == 200, response.text
    assert client.get("/api/v1/tours").json()["items"] == []
    assert client.get(f"/api/v1/tours/{tour['id']}").status_code == 404
    with factory() as db:
        assert db.scalar(select(TourRelease)).snapshot == before


def test_tour_output_removes_private_fields_and_filters_disabled_or_unpublished_languages(env):
    client, factory, _ = env
    login(client, "admin")
    # French is enabled and published; Arabic stays hidden when publishing POIs.
    with factory() as db:
        db.get(Language, "fr").enabled = True
        db.get(Language, "ar").enabled = False
        db.commit()
    extra = {"fr": {"title": "Histoire", "text": "Une histoire à Saigon."},
             "ar": {"title": "عنوان", "text": "نص غير منشور"}}
    first = place(client, "Địa điểm một", translations=extra)
    second = place(client, "Địa điểm hai", translations=extra)
    with factory() as db:
        for release in db.scalars(select(Release)):
            release.snapshot = release.snapshot | {"note": "PRIVATE FEEDBACK", "view_count": 99,
                "listen_count": 88, "narration_meta": {"internal": True}, "narration_review": {"private": True}}
        db.commit()
    tour = create_tour(client, first, second)
    assert publish_tour(client, tour).status_code == 200
    public = client.get(f"/api/v1/tours/{tour['id']}").json()
    assert "PRIVATE FEEDBACK" not in str(public)
    for stop in public["stops"]:
        assert "fr" in stop["poi"]["translations"] and "ar" not in stop["poi"]["translations"]
        assert not {"note", "view_count", "listen_count", "narration_meta", "narration_review",
                    "published_language_codes"}.intersection(stop["poi"])
    with factory() as db:
        db.get(Language, "fr").enabled = False
        db.get(Language, "ar").enabled = True
        db.commit()
    public = client.get(f"/api/v1/tours/{tour['id']}").json()
    assert all("fr" not in stop["poi"]["translations"] and "ar" not in stop["poi"]["translations"]
               for stop in public["stops"])


def test_revision_conflicts_archive_and_republish_preserve_audit(env):
    client, factory, _ = env
    tour, first, second = complete_tour(client)
    payload = tour_payload(first, second) | {"revision": tour["revision"]}
    response = client.put(f"/api/v1/admin/tours/{tour['id']}", json=payload)
    assert response.status_code == 200
    assert client.put(f"/api/v1/admin/tours/{tour['id']}", json=payload).status_code == 409
    assert publish_tour(client, tour).status_code == 409
    assert client.post(f"/api/v1/admin/tours/{tour['id']}/archive", json={
        "revision": tour["revision"],
    }).status_code == 409
    draft = response.json()
    response = client.post(f"/api/v1/admin/tours/{tour['id']}/archive", json={"revision": draft["revision"]})
    assert response.status_code == 200
    archived = response.json()
    assert archived["status"] == "archived" and not archived["has_published"]
    assert client.get(f"/api/v1/tours/{tour['id']}").status_code == 404
    response = publish_tour(client, archived)
    assert response.status_code == 200
    assert client.get(f"/api/v1/tours/{tour['id']}").status_code == 200
    with factory() as db:
        logs = list(db.scalars(select(Audit).where(Audit.action.like("tour_%"))))
        assert {log.action for log in logs} == {"tour_create", "tour_publish", "tour_update", "tour_archive"}
        assert all(json.loads(log.detail)["tour_id"] == tour["id"] for log in logs)
        assert len(list(db.scalars(select(TourRelease)))) == 2


def test_tour_input_rejects_duplicates_missing_places_bad_duration_and_extra_fields(env):
    client, _, _ = env
    login(client, "admin")
    first = place(client, "Điểm kiểm tra")
    for patch in ({"stops": [first["id"], first["id"]]}, {"stops": ["removed"]},
                  {"duration_minutes": 0}, {"duration_minutes": True}, {"name": "   "},
                  {"status": "published"}, {"stops": [str(index) for index in range(31)]}):
        response = client.post("/api/v1/admin/tours", json=tour_payload() | patch)
        assert response.status_code == 422, response.text
    tour = create_tour(client, first)
    assert client.put(f"/api/v1/admin/tours/{tour['id']}", json=tour_payload(first)).status_code == 422
    assert client.get("/api/v1/tours/not-found").status_code == 404
    assert client.get("/api/v1/admin/tours/not-found").status_code == 404


def test_postgres_concurrent_tour_publication_creates_one_release(env, request):
    import pytest
    from concurrent.futures import ThreadPoolExecutor
    from fastapi.testclient import TestClient
    from app.main import app
    from conftest import HEADERS

    if not request.config.getoption("--postgres"):
        pytest.skip("Row locking requires real PostgreSQL")
    client, factory, _ = env
    login(client, "admin")
    tour = create_tour(client, place(client, "Điểm một"), place(client, "Điểm hai"))
    cookies = dict(client.cookies)

    def send(_):
        with TestClient(app, headers=HEADERS, cookies=cookies) as session:
            return publish_tour(session, tour).status_code

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(send, range(4)))
    assert sorted(results) == [200, 409, 409, 409]
    with factory() as db:
        releases = list(db.scalars(select(TourRelease)))
        assert len(releases) == 1 and releases[0].is_current
