"""Back up the approved Supabase application schema and private media. No writes to cloud."""
import hashlib
import json
import os
from datetime import datetime, timezone
from pathlib import Path
import re
import subprocess
import sys
import uuid

import psycopg
from sqlalchemy.engine import make_url

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "services/backend"))
sys.path.insert(0, str(ROOT / "scripts/release"))
os.environ["QUAN1_IGNORE_LOCAL_ENV"] = "1"

from app.config import database_url  # noqa: E402
from app.media_storage import SupabaseStorage, object_reference  # noqa: E402
from release_preflight import database_identity  # noqa: E402
from restore_drill import postgres_bin, pg_env, tool, sha256  # noqa: E402


def backup():
    url = database_url(os.environ["DATABASE_URL"], production=True)
    identity = database_identity(url)
    address = make_url(url)
    project = os.environ["SUPABASE_PROJECT_REF"]
    bucket = os.environ["SUPABASE_STORAGE_BUCKET"]
    if (not re.fullmatch("[a-z0-9]{20}", project) or address.username != "postgres." + project
            or address.port not in (None, 5432) or not (address.host or "").endswith(".pooler.supabase.com")
            or os.environ["SUPABASE_URL"].rstrip("/") != f"https://{project}.supabase.co"
            or bucket != "place-images"):
        raise ValueError("Wrong target")
    binary = postgres_bin()
    storage = SupabaseStorage()
    stamp = datetime.now(timezone.utc)
    folder = ROOT / ".runtime/backups" / (stamp.strftime("release-%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:8])
    folder.mkdir(parents=True, exist_ok=False)
    archive = folder / "public.dump"
    with psycopg.connect(address.set(drivername="postgresql").render_as_string(hide_password=False),
                         connect_timeout=15) as conn:
        conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        snapshot, revision = conn.execute("SELECT pg_export_snapshot(), version_num FROM alembic_version").fetchone()
        assets = conn.execute("SELECT filename, size, checksum FROM media_assets").fetchall()
        objects = conn.execute("SELECT name, (metadata->>'size')::bigint FROM storage.objects "
                               "WHERE bucket_id=%s ORDER BY name", (bucket,)).fetchall()
        counts = {name: conn.execute(psycopg.sql.SQL("SELECT count(*) FROM public.{}").format(
            psycopg.sql.Identifier(name))).fetchone()[0] for (name,) in conn.execute(
                "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename").fetchall()}
        public = conn.execute("SELECT count(*) FROM content_releases WHERE is_current").fetchone()[0]
        subprocess.run([tool(binary, "pg_dump"), "--schema=public", "--format=custom", "--no-owner",
                        "--no-acl", "--snapshot", snapshot, "--file", str(archive)],
                       env=pg_env(url), capture_output=True, check=True, timeout=300)
    listing = subprocess.run([tool(binary, "pg_restore"), "--list", str(archive)], capture_output=True,
                             check=True, timeout=60).stdout
    if listing.count(b" TABLE DATA ") != len(counts):
        raise ValueError("Incomplete archive")
    inventory = {}
    for index, (name, size) in enumerate(objects):
        ref = object_reference(bucket, name)
        data = storage.download(bucket, name)
        if len(data) != size:
            raise ValueError("Media size mismatch")
        dest = folder / f"object-{index}.bin"
        with dest.open("xb") as handle:
            handle.write(data)
        if sha256(dest) != hashlib.sha256(data).hexdigest():
            raise ValueError("Media backup verification failed")
        inventory[ref] = {"path": dest.name, "size": size, "sha256": sha256(dest)}
    legacy = {}
    for reference, size, checksum in assets:
        if not reference.startswith("supabase://"):
            matches = [key for key, item in inventory.items()
                       if (item["size"], item["sha256"]) == (size, checksum)]
            if len(matches) != 1:
                raise ValueError("Unverified historical media")
            # Record recovery mapping privately. Never rewrite historical rows.
            legacy[reference] = matches[0]
        item = inventory[legacy.get(reference, reference)]
        if item["sha256"] != checksum or item["size"] != size:
            raise ValueError("Media integrity failure")
    manifest = {"timestamp": int(stamp.timestamp()), "database_identity": identity,
                "revision": revision, "tables": counts, "archive_sha256": sha256(archive),
                "objects": inventory, "legacy": legacy}
    target = folder / "inventory.json"
    target.write_text(json.dumps(manifest, indent=2), encoding="utf8")
    print("Private backup:", folder.relative_to(ROOT), "revision", revision, "tables", len(counts),
          "current releases", public, "media", len(inventory), "verified references", len(assets))
    print("Reference:", "backup-" + sha256(target))


if __name__ == "__main__":
    try:
        backup()
    except Exception as exc:
        sys.exit(f"Backup failed ({type(exc).__name__}); no migrations attempted. Check the private inventory.")
