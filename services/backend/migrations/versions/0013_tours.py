"""Add ordered tour drafts and immutable published tour snapshots."""

from alembic import op
import sqlalchemy as sa

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "tours",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("name", sa.String(180), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("duration_minutes", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("status IN ('draft','published','archived')", name="valid_tour_status"),
        sa.CheckConstraint("duration_minutes BETWEEN 5 AND 1440", name="valid_tour_duration"),
        sa.CheckConstraint("revision >= 1", name="valid_tour_revision"),
    )
    op.create_index("ix_tours_status", "tours", ["status"])
    op.create_table(
        "tour_stops",
        sa.Column("tour_id", sa.String(32), sa.ForeignKey("tours.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("position", sa.Integer(), primary_key=True),
        sa.Column("poi_id", sa.String(32), sa.ForeignKey("pois.id"), nullable=False),
        sa.UniqueConstraint("tour_id", "poi_id", name="unique_tour_poi"),
        sa.CheckConstraint("position BETWEEN 0 AND 29", name="valid_tour_position"),
    )
    op.create_index("ix_tour_stops_poi_id", "tour_stops", ["poi_id"])
    op.create_table(
        "tour_releases",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("tour_id", sa.String(32), sa.ForeignKey("tours.id"), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("snapshot", sa.JSON(), nullable=False),
        sa.Column("is_current", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("tour_id", "revision", name="unique_tour_release_revision"),
    )
    op.create_index("ix_tour_releases_tour_id", "tour_releases", ["tour_id"])
    op.create_index("ix_tour_releases_is_current", "tour_releases", ["is_current"])
    if op.get_bind().dialect.name == "postgresql":
        for table in ("tours", "tour_stops", "tour_releases"):
            op.execute(f'ALTER TABLE "{table}" ENABLE ROW LEVEL SECURITY')


def downgrade():
    raise RuntimeError("Keep schema 0013 for application rollback; preserve tour drafts and release history.")
