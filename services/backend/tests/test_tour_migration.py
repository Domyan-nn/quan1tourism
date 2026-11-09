from pathlib import Path

from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import MetaData, create_engine, inspect

from app.db import Base
from app.models import now


def test_tour_migration_preserves_0012_data_and_matches_models(tmp_path, monkeypatch):
    engine = create_engine(f"sqlite:///{(tmp_path / 'before-tours.db').as_posix()}")
    monkeypatch.setattr("app.db.engine", engine)
    config = Config(str(Path(__file__).parents[1] / "alembic.ini"))
    config.set_main_option("script_location", str(Path(__file__).parents[1] / "migrations"))
    command.upgrade(config, "0012")
    legacy = MetaData()
    legacy.reflect(engine)
    stamp = now()
    with engine.begin() as connection:
        connection.execute(legacy.tables["users"].insert().values(
            id="owner", email="owner@test.local", name="Chủ nội dung", password_hash="synthetic", role="admin"))
        connection.execute(legacy.tables["sessions"].insert().values(
            token_hash="synthetic", user_id="owner", expires_at=stamp))
        connection.execute(legacy.tables["site_presence_sessions"].insert().values(
            session_hash="presence", last_seen_at=stamp))
        connection.execute(legacy.tables["site_visit_sessions"].insert().values(
            session_hash="visit", recorded_at=stamp))
        connection.execute(legacy.tables["site_visit_daily"].insert().values(
            day=stamp.date(), visit_count=12))
        before = {name: connection.execute(table.select()).mappings().all()
                  for name, table in legacy.tables.items() if name != "alembic_version"}
    command.upgrade(config, "head")
    command.upgrade(config, "head")
    with engine.connect() as connection:
        assert connection.exec_driver_sql("SELECT version_num FROM alembic_version").scalar() == "0013"
        assert compare_metadata(MigrationContext.configure(connection), Base.metadata) == []
        assert connection.exec_driver_sql("PRAGMA foreign_key_check").all() == []
        for name, rows in before.items():
            assert connection.execute(legacy.tables[name].select()).mappings().all() == rows
        assert connection.exec_driver_sql("SELECT count(*) FROM tours").scalar() == 0
    assert {"tours", "tour_stops", "tour_releases"}.issubset(inspect(engine).get_table_names())
    engine.dispose()
