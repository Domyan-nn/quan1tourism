import importlib.util
import json
from datetime import UTC, date, datetime
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import MetaData, create_engine, text

from app.db import Base
from app.models import now


def importer():
    path = Path(__file__).parents[3] / "scripts" / "database" / "setup_postgresql.py"
    spec = importlib.util.spec_from_file_location("tour_sqlite_import", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def upgrade(engine, monkeypatch):
    monkeypatch.setattr("app.db.engine", engine)
    config = Config(str(Path(__file__).parents[1] / "alembic.ini"))
    config.set_main_option("script_location", str(Path(__file__).parents[1] / "migrations"))
    command.upgrade(config, "head")


def test_sqlite_import_covers_every_application_table():
    module = importer()
    assert set(module.IMPORT_TABLES) == set(Base.metadata.tables)


def test_sqlite_import_stops_before_copying_unhandled_tables(tmp_path):
    source_path = tmp_path / "future.db"
    source = create_engine(f"sqlite:///{source_path.as_posix()}")
    target = create_engine("sqlite://")
    with source.begin() as connection:
        connection.execute(text("CREATE TABLE future_content (id TEXT PRIMARY KEY)"))
        connection.execute(text("INSERT INTO future_content VALUES ('preserve')"))
    try:
        with pytest.raises(RuntimeError, match="unhandled application tables: future_content"):
            importer().copy_sqlite(target, source_path)
    finally:
        source.dispose()
        target.dispose()


def test_postgres_sqlite_import_preserves_tours_jobs_stats_and_refuses_overwrite(
    request, tmp_path, monkeypatch,
):
    if not request.config.getoption("--postgres"):
        pytest.skip("SQLite import destination requires disposable PostgreSQL")
    target = request.getfixturevalue("postgres_engine")
    source_path = tmp_path / "source.db"
    source = create_engine(f"sqlite:///{source_path.as_posix()}")
    upgrade(source, monkeypatch)
    upgrade(target, monkeypatch)
    source_meta, target_meta = MetaData(), MetaData()
    source_meta.reflect(source)
    target_meta.reflect(target)
    stamp = now()
    rows = {
        "users": dict(id="owner", email="owner@test.local", name="Người quản trị", password_hash="synthetic",
                      role="admin"),
        "categories": dict(id="category", name="Culture", name_vi="Văn hóa", color="green"),
        "pois": dict(id="poi", name="Sài Gòn", address="Quận 1", category_id="category", latitude=10.7,
                     longitude=106.7, status="published", revision=5, updated_at=stamp, image_id=None,
                     cover=0, note="Ghi chú riêng", is_demo=False),
        "media_assets": dict(id="image", poi_id="poi", kind="image", locale=None, filename="image.png",
                             mime="image/png", size=100, checksum="synthetic", text_hash=None, duration=None,
                             is_public=True, created_at=stamp),
        "poi_translations": dict(poi_id="poi", locale="vi", title="Sài Gòn", text="Xin chào Việt Nam."),
        "sessions": dict(token_hash="session", user_id="owner", expires_at=stamp),
        "content_releases": dict(id="release", poi_id="poi", revision=5, snapshot={"name": "Bản đã duyệt"},
                                 is_current=True, created_at=stamp),
        "audit_logs": dict(id=9, poi_id="poi", actor="Owner", action="publish", detail="Nguồn", created_at=stamp),
        "poi_identities": dict(key="identity", poi_id="poi"),
        "ai_jobs": dict(id="job", requested_by="owner", status="running", payload={"source": "Đã duyệt"},
                        result=None, error="", attempts=1, lease_hash="lease", lease_until=stamp,
                        created_at=stamp, updated_at=stamp),
        "ai_workers": dict(id="local", seen_at=stamp, model="test-model", ready=False, protocol=3,
                           token_hash="synthetic"),
        "poi_engagements": dict(session_hash="visit", poi_id="poi", kind="listen", recorded_at=stamp),
        "site_visit_sessions": dict(session_hash="visit", recorded_at=stamp),
        "site_visit_daily": dict(day=stamp.date(), visit_count=7),
        "site_presence_sessions": dict(session_hash="visit", last_seen_at=stamp),
        "tours": dict(id="tour", name="Dạo bước Sài Gòn", description="Bản nháp đang sửa", duration_minutes=45,
                      status="draft", revision=4, updated_at=stamp),
        "tour_stops": dict(tour_id="tour", position=0, poi_id="poi"),
        "tour_releases": dict(id="tour-release", tour_id="tour", revision=3,
                              snapshot={"name": "Tên công khai", "stops": [{"poi_release_id": "release"}]},
                              is_current=True, created_at=stamp),
        "journey_events": dict(id="journey", run_id="a" * 32, session_hash="visit", tour_id="tour",
                               release_id="tour-release", kind="tour_started", poi_id="", recorded_at=stamp),
        "rate_limits": dict(key="b" * 64, window_start=1000, attempts=2),
    }
    try:
        with source.begin() as connection:
            for name, values in rows.items():
                connection.execute(source_meta.tables[name].insert().values(**values))
            connection.execute(source_meta.tables["pois"].update().values(image_id="image"))
            before = {name: [dict(row) for row in connection.execute(table.select()).mappings()]
                      for name, table in source_meta.tables.items() if name != "alembic_version"}
        # Raw inserts left the projections blank; the importer rebuilds them.
        assert before["pois"][0]["search_text"] == "" == before["content_releases"][0]["search_text"]
        before["pois"][0]["search_text"] = "sai gon quan 1"
        before["content_releases"][0]["search_text"] = "ban da duyet"

        def encode(value):
            if isinstance(value, datetime):
                return value.replace(tzinfo=UTC).isoformat() if value.tzinfo is None else value.astimezone(UTC).isoformat()
            if isinstance(value, date):
                return value.isoformat()
            raise TypeError(type(value).__name__)

        def canonical(records):
            return sorted(json.dumps(dict(row), sort_keys=True, default=encode) for row in records)

        module = importer()
        module.copy_sqlite(target, source_path)
        with target.connect() as connection:
            after = {name: connection.execute(target_meta.tables[name].select()).mappings().all() for name in before}
            assert {name: canonical(values) for name, values in after.items()} == {
                name: canonical(values) for name, values in before.items()
            }
        # A second import must not reset changed tours or duplicate historical data.
        with source.begin() as connection:
            connection.execute(source_meta.tables["tours"].update().values(name="Không ghi đè"))
        module.copy_sqlite(target, source_path)
        with target.begin() as connection:
            assert connection.execute(target_meta.tables["tours"].select()).mappings().one()["name"] == "Dạo bước Sài Gòn"
            inserted = connection.execute(target_meta.tables["audit_logs"].insert().values(
                poi_id="poi", actor="Owner", action="after_import", detail="", created_at=stamp,
            ).returning(target_meta.tables["audit_logs"].c.id)).scalar_one()
            assert inserted == 10
    finally:
        source.dispose()
