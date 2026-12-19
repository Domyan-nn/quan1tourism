"""Search projections, shared throttling and idempotent tour events.

Revision ID: 0014
Revises: 0013
"""

import unicodedata

from alembic import op
import sqlalchemy as sa

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def normalized(value):
    return "".join(c for c in unicodedata.normalize("NFD", value.lower().replace("đ", "d"))
                   if not unicodedata.combining(c))


def joined(parts):
    # Same projection as app.search at the time of this migration.
    return normalized(" ".join(part.strip() for part in parts if part and part.strip()))


def upgrade():
    op.add_column("pois", sa.Column("search_text", sa.Text(), nullable=False, server_default=""))
    op.add_column("content_releases", sa.Column("search_text", sa.Text(), nullable=False, server_default=""))
    db = op.get_bind()
    pois = sa.table("pois", sa.column("id"), sa.column("name"), sa.column("address"), sa.column("search_text"))
    for row in db.execute(sa.select(pois.c.id, pois.c.name, pois.c.address)).mappings():
        db.execute(pois.update().where(pois.c.id == row["id"]).values(
            search_text=joined([row["name"], row["address"]])))
    releases = sa.table("content_releases", sa.column("id"), sa.column("snapshot", sa.JSON()),
                        sa.column("search_text"))
    for row in db.execute(sa.select(releases.c.id, releases.c.snapshot)).mappings():
        snapshot = row["snapshot"]
        value = joined([snapshot.get("name"), snapshot.get("address"),
                        *(tr.get("title", "") for tr in (snapshot.get("translations") or {}).values())])
        db.execute(releases.update().where(releases.c.id == row["id"]).values(search_text=value))
    op.create_table("rate_limits", sa.Column("key", sa.String(64), primary_key=True),
                    sa.Column("window_start", sa.BigInteger(), nullable=False),
                    sa.Column("attempts", sa.Integer(), nullable=False))
    op.create_index("ix_rate_limits_window_start", "rate_limits", ["window_start"])
    op.create_table("journey_events", sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("run_id", sa.String(32), nullable=False), sa.Column("session_hash", sa.String(64), nullable=False),
        sa.Column("tour_id", sa.String(32), sa.ForeignKey("tours.id"), nullable=False),
        sa.Column("release_id", sa.String(32), sa.ForeignKey("tour_releases.id"), nullable=False),
        sa.Column("kind", sa.String(24), nullable=False), sa.Column("poi_id", sa.String(32), nullable=False),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("session_hash", "run_id", "release_id", "kind", "poi_id", name="unique_journey_step"),
        sa.CheckConstraint("kind IN ('tour_started','stop_completed','tour_completed','playback_error')",
                           name="valid_journey_kind"))
    for column in ("run_id", "tour_id", "release_id", "recorded_at"):
        op.create_index(f"ix_journey_events_{column}", "journey_events", [column])
    if db.dialect.name == "postgresql":
        for name in ("rate_limits", "journey_events"):
            op.execute(f'ALTER TABLE "{name}" ENABLE ROW LEVEL SECURITY')


def downgrade():
    raise RuntimeError("Keep schema and recorded events when rolling back the application.")
