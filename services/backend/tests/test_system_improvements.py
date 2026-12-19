import json
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace

from fastapi import HTTPException
from sqlalchemy import event, func, select

from app.models import JourneyEvent, RateLimit
from app.rate_limits import consume
from conftest import login
from test_tours import complete_tour, place


def test_sql_search_paging_and_public_summary(env):
    client, factory, _ = env
    login(client, "admin")
    for name in ["Đền Đồng Khởi", "Điểm khác", "100% nguyên bản"]:
        place(client, name)
    response = client.get("/api/v1/admin/pois", params={"q": "den dong", "page_size": 1}).json()
    assert response["total"] == 1 and response["items"][0]["name"] == "Đền Đồng Khởi"
    assert client.get("/api/v1/admin/pois", params={"q": "%"}).json()["total"] == 1
    assert client.get("/api/v1/admin/pois", params={"page": 2, "page_size": 2}).json()["total"] == 3
    client.post("/api/v1/auth/logout")
    result = client.get("/api/v1/catalog", params={"q": "den dong"}).json()
    item = result["items"][0]
    assert result["total"] == 1 and item["content_loaded"] is False
    assert item["translations"]["vi"]["tts_ready"] is True
    assert item["translations"]["vi"]["text"] == ""
    assert not {"note", "narration_meta", "narration_review", "view_count"} & item.keys()
    detail = client.get(f"/api/v1/pois/{item['id']}?track_view=false").json()
    assert detail["translations"]["vi"]["text"]


def test_public_list_keeps_every_language_for_map_language_switching(env):
    # The visitor map card switches narration language per place from the list.
    client, _, _ = env
    login(client, "admin")
    place(client, "Nhà hát", translations={"vi": {"title": "Nhà hát", "text": "Câu chuyện."},
                                          "en": {"title": "Opera House", "text": "Story."}})
    client.post("/api/v1/auth/logout")
    translations = client.get("/api/v1/pois?locale=vi").json()["items"][0]["translations"]
    assert translations["vi"]["text"] == "Câu chuyện." and translations["en"]["text"] == "Story."
    # The catalog is the lightweight list: no narration text at all.
    catalog = client.get("/api/v1/catalog").json()["items"][0]["translations"]
    assert catalog["en"] == {"title": "Opera House", "text": "", "tts_ready": True}


def test_admin_list_query_count_is_bounded(env):
    client, factory, _ = env
    login(client, "admin")
    for i in range(12):
        place(client, f"Điểm {i}")
    with factory() as db:
        engine = db.get_bind()
    counts = []
    def query(*args):
        counts.append(1)
    event.listen(engine, "after_cursor_execute", query)
    try:
        assert client.get("/api/v1/admin/pois?page_size=12").status_code == 200
    finally:
        event.remove(engine, "after_cursor_execute", query)
    assert len(counts) <= 9


def test_rate_limit_shared_atomic_and_expiring(env, monkeypatch):
    _, factory, _ = env
    request = SimpleNamespace(client=SimpleNamespace(host="192.0.2.22"))
    monkeypatch.setattr("app.rate_limits.time.time", lambda: 1000)
    def attempt(_):
        with factory() as db:
            try:
                consume(request, db)
                return True
            except HTTPException as exc:
                assert exc.status_code == 429
                return False
    with ThreadPoolExecutor(max_workers=4) as executor:
        assert sum(executor.map(attempt, range(15))) == 10
    with factory() as db:
        assert db.scalar(select(RateLimit.attempts)) == 10
    monkeypatch.setattr("app.rate_limits.time.time", lambda: 1301)
    assert attempt(0)


def test_journey_retries_and_completion_validation(env):
    client, factory, _ = env
    tour, first, second = complete_tour(client)
    release = client.get(f"/api/v1/tours/{tour['id']}").json()["release_id"]
    data = {"release_id": release, "run_id": "a" * 32, "kind": "tour_started"}
    # Staff previews are excluded.
    assert client.post("/api/v1/journeys", json=data).status_code == 204
    with factory() as db:
        assert db.scalar(select(func.count()).select_from(JourneyEvent)) == 0
    client.post("/api/v1/auth/logout")
    for _ in range(2):
        assert client.post("/api/v1/journeys", json=data).status_code == 204
    assert client.post("/api/v1/journeys", json=data | {"kind": "tour_completed"}).status_code == 409
    assert client.post("/api/v1/journeys", json=data | {
        "kind": "stop_completed", "poi_id": "unknown"}).status_code == 422
    for poi in [first, first, second]:
        assert client.post("/api/v1/journeys", json=data | {
            "kind": "stop_completed", "poi_id": poi["id"]}).status_code == 204
    for _ in range(2):
        assert client.post("/api/v1/journeys", json=data | {"kind": "tour_completed"}).status_code == 204
    login(client, "admin")
    stats = client.get("/api/v1/admin/journeys").json()
    assert (stats["started"], stats["completed"], stats["stops_completed"]) == (1, 1, 2)
    assert stats["completion_rate"] == 1
    assert [(row["tour_id"], row["name"], row["started"]) for row in stats["tours"]] == [
        (tour["id"], "Dạo bước Sài Gòn", 1)]


def test_operations_authorization_and_logs_redacted(env, caplog):
    client, _, _ = env
    assert client.get("/api/v1/admin/operations").status_code == 401
    login(client, "editor")
    assert client.get("/api/v1/admin/operations").status_code == 403
    login(client, "admin")
    with caplog.at_level("INFO", logger="quan1.requests"):
        response = client.get("/api/v1/admin/operations?secret=do-not-log")
    assert response.json()["schema_ready"]
    record = json.loads(caplog.records[-1].message)
    assert record["request_id"] == response.headers["X-Request-ID"]
    assert record["db_queries"] > 0 and "do-not-log" not in caplog.text
