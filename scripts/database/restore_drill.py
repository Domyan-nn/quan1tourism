"""Rehearse restoring a PostgreSQL application backup into a new, empty database.

The drill never restores over an existing database. It creates its own uniquely
named database, restores the archive with --exit-on-error, verifies schema,
row counts, checksums and API reads against the copy, then drops only the
database it created. Evidence lists counts, checksums and timings only, never
row contents or credentials.

Modes:
  --disposable    Start a temporary loopback PostgreSQL cluster, load synthetic
                  demo data, back it up with the same pg_dump flags as
                  migrate_cloud.py and restore it. Safe for development and CI.
  --archive PATH  Restore an existing custom-format archive (for example from
                  migrate_cloud.py) into a new database on the server whose URL
                  is in the environment variable named by --target-url-env.
                  The original database is never contacted.

See docs/operations/ROLLBACK-RUNBOOK.md, "Diễn tập restore vào môi trường riêng".
"""

import argparse
import hashlib
import json
import os
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "services" / "backend"
EVIDENCE = ROOT / ".runtime" / "restore-drill"
SUFFIX = ".exe" if os.name == "nt" else ""
# Every subprocess runs the backend against the drill database only.
SAFE_ENV = {"QUAN1_IGNORE_LOCAL_ENV": "1", "APP_ENV": "test", "MEDIA_STORAGE_DRIVER": "local",
            "AI_MODE": "worker", "COOKIE_SECURE": "false"}
HIDDEN = {"stdout": subprocess.DEVNULL, "stderr": subprocess.PIPE,
          "creationflags": subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0}


class DrillError(RuntimeError):
    pass


def postgres_bin(explicit=""):
    candidates = [Path(explicit)] if explicit else []
    if found := shutil.which("pg_restore"):
        candidates.append(Path(found).parent)
    candidates.append(Path("C:/Program Files/PostgreSQL/18/bin"))
    for directory in candidates:
        if (directory / ("pg_restore" + SUFFIX)).is_file():
            return directory
    raise DrillError("PostgreSQL client tools (pg_dump/pg_restore) were not found. Pass --bin.")


def tool(binary, name):
    return str(binary / (name + SUFFIX))


def pg_env(url, database=None):
    from sqlalchemy.engine import make_url

    parsed = make_url(url)
    env = {**os.environ, "PGHOST": parsed.host or "127.0.0.1", "PGPORT": str(parsed.port or 5432),
           "PGUSER": parsed.username or "", "PGDATABASE": database or parsed.database or "postgres",
           "PGCONNECT_TIMEOUT": "15"}
    if parsed.password:
        env["PGPASSWORD"] = parsed.password
    if sslmode := parsed.query.get("sslmode"):
        env["PGSSLMODE"] = sslmode
    return env


def run(command, env, failure):
    result = subprocess.run(command, env=env, **HIDDEN)
    if result.returncode:
        # pg_* errors can include object names but never the password; keep the tail only.
        detail = result.stderr.decode("utf-8", "replace").strip().splitlines()[-3:]
        raise DrillError(failure + (": " + " | ".join(detail) if detail else ""))
    return result


def database_url(url, database):
    from sqlalchemy.engine import make_url

    return make_url(url).set(drivername="postgresql+psycopg", database=database).render_as_string(hide_password=False)


def admin_connection(url):
    import psycopg
    from sqlalchemy.engine import make_url

    parsed = make_url(url)
    return psycopg.connect(host=parsed.host or "127.0.0.1", port=parsed.port or 5432, user=parsed.username,
                           password=parsed.password, dbname="postgres", autocommit=True, connect_timeout=15,
                           sslmode=parsed.query.get("sslmode", "prefer"))


def create_database(url, name):
    from psycopg import sql

    with admin_connection(url) as connection:
        if connection.execute("SELECT 1 FROM pg_database WHERE datname = %s", (name,)).fetchone():
            raise DrillError(f"Database {name} already exists; the drill only restores into a new database.")
        connection.execute(sql.SQL("CREATE DATABASE {} ENCODING 'UTF8' TEMPLATE template0").format(sql.Identifier(name)))


def clear_default_schema(url, name):
    """A --schema=public archive recreates public; remove it from the new, empty drill database only."""
    import psycopg
    from sqlalchemy.engine import make_url

    if not name.startswith("quan1_restore_drill_"):
        raise DrillError("Refusing to modify a database the drill did not create.")
    parsed = make_url(url)
    with psycopg.connect(host=parsed.host or "127.0.0.1", port=parsed.port or 5432, user=parsed.username,
                         password=parsed.password, dbname=name, autocommit=True, connect_timeout=15,
                         sslmode=parsed.query.get("sslmode", "prefer")) as connection:
        if connection.execute("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace "
                              "WHERE n.nspname = 'public'").fetchone()[0]:
            raise DrillError("The new drill database is unexpectedly not empty.")
        connection.execute("DROP SCHEMA public")


def drop_database(url, name):
    from psycopg import sql

    if not name.startswith("quan1_restore_drill_"):
        raise DrillError("Refusing to drop a database the drill did not create.")
    with admin_connection(url) as connection:
        connection.execute(sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(sql.Identifier(name)))


def fingerprint(url):
    """Row counts and order-independent content checksums for every public table."""
    import psycopg
    from psycopg import sql
    from sqlalchemy.engine import make_url

    parsed = make_url(url)
    with psycopg.connect(host=parsed.host or "127.0.0.1", port=parsed.port or 5432, user=parsed.username,
                         password=parsed.password, dbname=parsed.database, connect_timeout=15,
                         sslmode=parsed.query.get("sslmode", "prefer")) as connection:
        tables = [row[0] for row in connection.execute(
            "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename")]
        result = {}
        for table in tables:
            identifier = sql.Identifier(table)
            count, digest = connection.execute(sql.SQL(
                "SELECT count(*), coalesce(md5(string_agg(md5(t::text), '' ORDER BY md5(t::text))), '') FROM {} t"
            ).format(identifier)).fetchone()
            result[table] = {"rows": count, "checksum": digest}
        revision = connection.execute("SELECT version_num FROM alembic_version").fetchone() \
            if "alembic_version" in tables else None
        rls = connection.execute(
            "SELECT count(*) FROM pg_tables WHERE schemaname = 'public' AND rowsecurity").fetchone()[0]
        invalid = connection.execute(
            "SELECT count(*) FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace "
            "WHERE n.nspname = 'public' AND NOT c.convalidated").fetchone()[0]
    return {"tables": result, "revision": revision[0] if revision else None,
            "rls_tables": rls, "unvalidated_constraints": invalid}


APP_SMOKE = r"""
import json, sys
from fastapi.testclient import TestClient
from app.main import app
from app.release import SCHEMA_REVISION
client = TestClient(app)
checks = {}
for path in ["/api/v1/health/ready", "/api/v1/languages", "/api/v1/pois?locale=vi", "/api/v1/catalog?page_size=5",
             "/api/v1/tours"]:
    response = client.get(path)
    body = response.json() if response.headers.get("content-type", "").startswith("application/json") else None
    items = body.get("items") if isinstance(body, dict) else body
    checks[path.split("?")[0]] = {"status": response.status_code, "items": len(items) if isinstance(items, list) else None}
print(json.dumps({"expected_revision": SCHEMA_REVISION, "checks": checks}))
"""

SEED = r"""
import json
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from app.main import app
from app.seed import DEMO_PASSWORD, seed
config = Config("alembic.ini")
config.set_main_option("script_location", "migrations")
command.upgrade(config, "head")
seed()
# Synthetic tour, journey and throttle rows so every table class is exercised.
headers = {"X-Requested-With": "Quan1Admin"}
client = TestClient(app)
assert client.post("/api/v1/admin/auth/login", headers=headers,
                   json={"email": "admin@quan1.local", "password": DEMO_PASSWORD}).status_code == 200
places = []
for item in client.get("/api/v1/admin/pois?page_size=50&sort=name").json()["items"]:
    fields = ("name", "address", "short_description", "category_id", "latitude", "longitude",
              "trigger_radius_m", "auto_narration_enabled", "source", "revision")
    payload = {key: item[key] for key in fields} | {"status": "published", "translations": {
        code: {"title": tr["title"], "text": tr["text"]} for code, tr in item["translations"].items() if tr["text"]}}
    # Demo places missing a required language stay drafts, as in real use.
    if client.put(f"/api/v1/admin/pois/{item['id']}", headers=headers, json=payload).status_code == 200:
        places.append(item["id"])
    if len(places) == 2:
        break
assert len(places) == 2
tour = client.post("/api/v1/admin/tours", headers=headers, json={"name": "Tuyến diễn tập khôi phục",
    "description": "Dữ liệu tổng hợp cho diễn tập.", "duration_minutes": 30, "stops": places}).json()
assert client.post(f"/api/v1/admin/tours/{tour['id']}/publish", headers=headers,
                   json={"revision": tour["revision"], "confirmed_review": True}).status_code == 200
client.post("/api/v1/auth/logout", headers=headers)
visitor = TestClient(app)
release_id = visitor.get(f"/api/v1/tours/{tour['id']}").json()["release_id"]
assert visitor.post("/api/v1/journeys", headers=headers, json={"run_id": "d" * 32,
    "release_id": release_id, "kind": "tour_started"}).status_code == 204
print(json.dumps({"seeded_places": len(places)}))
"""


def backend_python(code, url, failure):
    env = {**os.environ, **SAFE_ENV, "DATABASE_URL": url}
    for key in ("SUPABASE_URL", "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "STATIC_ROOT", "RENDER"):
        env.pop(key, None)
    with tempfile.TemporaryDirectory(prefix="drill-media-", dir=ROOT / ".runtime") as media:
        env["MEDIA_ROOT"] = media
        result = subprocess.run([sys.executable, "-c", code], cwd=BACKEND, env=env, capture_output=True,
                                creationflags=HIDDEN["creationflags"])
    if result.returncode:
        tail = result.stderr.decode("utf-8", "replace").strip().splitlines()[-3:]
        raise DrillError(failure + (": " + " | ".join(tail) if tail else ""))
    return json.loads(result.stdout.decode("utf-8").strip().splitlines()[-1])


def sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def restore(binary, archive, server_url, expected=None, keep=False):
    """Restore into a new database and verify it. Returns evidence without row data."""
    started = time.perf_counter()
    listing = subprocess.run([tool(binary, "pg_restore"), "--list", str(archive)], capture_output=True,
                             creationflags=HIDDEN["creationflags"])
    if listing.returncode:
        raise DrillError("Archive listing failed; the file is not a readable pg_dump custom archive.")
    toc = listing.stdout.decode("utf-8", "replace")
    data_entries = sum(" TABLE DATA " in line for line in toc.splitlines())
    if not data_entries:
        raise DrillError("Archive has no table data entries.")
    name = "quan1_restore_drill_" + datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S") + "_" + secrets.token_hex(2)
    create_database(server_url, name)
    try:
        # TOC lines look like "4; 2615 2200 SCHEMA - public owner".
        if any(line.split(";", 1)[-1].split()[2:5] == ["SCHEMA", "-", "public"] for line in toc.splitlines()):
            clear_default_schema(server_url, name)
        restore_started = time.perf_counter()
        run([tool(binary, "pg_restore"), "--exit-on-error", "--no-owner", "--no-acl", "--single-transaction",
             "--dbname", name, str(archive)], pg_env(server_url, name), "pg_restore failed")
        restore_seconds = time.perf_counter() - restore_started
        restored_url = database_url(server_url, name)
        verify_started = time.perf_counter()
        restored = fingerprint(restored_url)
        smoke = backend_python(APP_SMOKE, restored_url, "API smoke test on the restored copy failed")
        verify_seconds = time.perf_counter() - verify_started
    finally:
        if not keep:
            drop_database(server_url, name)
    problems = []
    if restored["revision"] != smoke["expected_revision"]:
        problems.append(f"schema revision {restored['revision']} differs from application {smoke['expected_revision']}")
    if restored["unvalidated_constraints"]:
        problems.append(f"{restored['unvalidated_constraints']} constraints are not validated")
    for path, check in smoke["checks"].items():
        if check["status"] != 200:
            problems.append(f"GET {path} returned {check['status']}")
    if expected is not None:
        for table, values in expected["tables"].items():
            if restored["tables"].get(table) != values:
                problems.append(f"table {table} differs after restore")
        missing = set(restored["tables"]) ^ set(expected["tables"])
        if missing:
            problems.append("table set differs: " + ", ".join(sorted(missing)))
    return {
        "archive": {"bytes": Path(archive).stat().st_size, "sha256": sha256(archive), "data_entries": data_entries},
        "database": name, "kept": keep,
        "restored": restored, "api": smoke["checks"],
        "compared_with_source": expected is not None,
        "timings_seconds": {"restore": round(restore_seconds, 2), "verify": round(verify_seconds, 2),
                            "total": round(time.perf_counter() - started, 2)},
        "problems": problems, "passed": not problems,
    }


def disposable(binary, keep):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    (ROOT / ".runtime").mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="restore-drill-", dir=ROOT / ".runtime") as directory:
        data = Path(directory) / "data"
        quiet = {**HIDDEN, "stderr": subprocess.DEVNULL, "check": True}
        subprocess.run([tool(binary, "initdb"), "-D", str(data), "-U", "drill", "--auth=trust",
                        "--encoding=UTF8", "--no-locale"], **quiet)
        ctl = [tool(binary, "pg_ctl"), "-D", str(data)]
        subprocess.run([*ctl, "-l", str(Path(directory) / "postgres.log"), "-o", f"-h 127.0.0.1 -p {port}",
                        "-w", "start"], **quiet)
        try:
            server = f"postgresql+psycopg://drill@127.0.0.1:{port}/postgres"
            subprocess.run([tool(binary, "createdb"), "-h", "127.0.0.1", "-p", str(port), "-U", "drill",
                            "quan1_drill_source"], **quiet)
            source = database_url(server, "quan1_drill_source")
            seeded = backend_python(SEED, source, "Synthetic source data could not be prepared")
            expected = fingerprint(source)
            archive = Path(directory) / "source.dump"
            # The same flags as scripts/database/migrate_cloud.py.
            run([tool(binary, "pg_dump"), "--schema=public", "--format=custom", "--no-owner", "--no-acl",
                 "--file", str(archive)], pg_env(server, "quan1_drill_source"), "pg_dump failed")
            evidence = restore(binary, archive, server, expected, keep)
            evidence["source"] = {"kind": "disposable synthetic cluster", **seeded,
                                  "tables": len(expected["tables"]),
                                  "rows": sum(item["rows"] for item in expected["tables"].values())}
            return evidence
        finally:
            subprocess.run([*ctl, "-m", "fast", "-w", "stop"], **{**HIDDEN, "stderr": subprocess.DEVNULL})


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--disposable", action="store_true")
    mode.add_argument("--archive", type=Path)
    parser.add_argument("--target-url-env", default="RESTORE_DRILL_SERVER_URL",
                        help="Environment variable holding the PostgreSQL server URL for --archive (never pass URLs as arguments)")
    parser.add_argument("--bin", default="", help="Directory containing pg_restore, pg_dump, initdb and pg_ctl")
    parser.add_argument("--keep", action="store_true", help="Keep the restored database for manual inspection")
    args = parser.parse_args()
    sys.path.insert(0, str(BACKEND))
    os.environ.update(SAFE_ENV)
    binary = postgres_bin(args.bin)
    if args.disposable:
        evidence = disposable(binary, args.keep)
    else:
        server = os.getenv(args.target_url_env, "")
        if not server.startswith(("postgresql://", "postgresql+psycopg://")):
            raise DrillError(f"Set {args.target_url_env} to the rehearsal PostgreSQL server first.")
        if not args.archive.is_file():
            raise DrillError("Archive not found.")
        evidence = restore(binary, args.archive, server, None, args.keep)
        evidence["source"] = {"kind": "archive", "name": args.archive.name}
    evidence["measured_at"] = datetime.now(timezone.utc).isoformat()
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    path = EVIDENCE / ("drill-" + datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S") + ".json")
    path.write_text(json.dumps(evidence, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tables = evidence["restored"]["tables"]
    print(("PASSED" if evidence["passed"] else "FAILED") + f": restored {len(tables)} tables, "
          f"{sum(item['rows'] for item in tables.values())} rows, revision {evidence['restored']['revision']}, "
          f"in {evidence['timings_seconds']['total']} s. Evidence: {path.relative_to(ROOT)}")
    for problem in evidence["problems"]:
        print(" - " + problem)
    return 0 if evidence["passed"] else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (DrillError, subprocess.CalledProcessError) as exc:
        print("Restore drill did not complete: " + (str(exc) if isinstance(exc, DrillError) else "PostgreSQL tool failed"),
              file=sys.stderr)
        sys.exit(1)
