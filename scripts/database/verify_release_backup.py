"""Test the exact private backup and upgrade it only on an isolated loopback cluster."""
import json
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess
import sys
import tempfile

from restore_drill import (
    APP_SMOKE, HIDDEN, ROOT, SAFE_ENV, backend_python, fingerprint, pg_env,
    postgres_bin, sha256, tool,
)


def verify(folder, bin_dir=""):
    folder = Path(folder).resolve(strict=True)
    if folder.parent != (ROOT / ".runtime/backups").resolve():
        raise ValueError("Expected a private backup directory")
    target = folder / "inventory.json"
    inventory = json.loads(target.read_text(encoding="utf-8"))
    archive = folder / "public.dump"
    if sha256(archive) != inventory["archive_sha256"]:
        raise ValueError("Database checksum mismatch")
    for obj in inventory["objects"].values():
        path = (folder / obj["path"]).resolve(strict=True)
        if path.parent != folder or path.stat().st_size != obj["size"] or sha256(path) != obj["sha256"]:
            raise ValueError("Object checksum mismatch")
    binary = postgres_bin(bin_dir)
    if os.name == "nt":
        # Load PostGIS dependencies from this cluster's matching distribution.
        os.environ["PATH"] = str(binary.resolve()) + os.pathsep + os.environ["PATH"]
    os.environ.update(SAFE_ENV)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    with tempfile.TemporaryDirectory(prefix="backup-drill-", dir=ROOT / ".runtime") as work:
        password = secrets.token_hex(24)
        pwfile = Path(work) / "pw"
        pwfile.write_text(password + "\n", encoding="utf-8")
        data = Path(work) / "pg"
        ctl = [tool(binary, "pg_ctl"), "-D", str(data)]
        quiet = {**HIDDEN, "check": True}
        subprocess.run([tool(binary, "initdb"), "-D", str(data), "-U", "postgres",
                        "--auth=scram-sha-256", "--pwfile", str(pwfile), "--encoding=UTF8", "--no-locale"], **quiet)
        url = f"postgresql+psycopg://postgres:{password}@127.0.0.1:{port}/postgres"
        env = pg_env(url)
        env["PGSSLMODE"] = "disable"
        # A Windows server inherits open pipe handles and can block communicate().
        subprocess.run([*ctl, "-l", str(Path(work) / "db.log"), "-o", f"-h 127.0.0.1 -p {port}", "-w", "start"],
                       **{**quiet, "stderr": subprocess.DEVNULL})
        try:
            # initdb already creates public. A schema-filtered dump also expects
            # PostGIS to exist, and only exports custom spatial_ref_sys rows.
            toc = subprocess.run([tool(binary, "pg_restore"), "--list", str(archive)],
                                 capture_output=True, check=True).stdout
            plan = Path(work) / "restore.list"
            plan.write_bytes(b"\n".join(line for line in toc.splitlines() if b" SCHEMA - public " not in line) + b"\n")
            if "spatial_ref_sys" in inventory["tables"]:
                subprocess.run([tool(binary, "psql"), "-X", "-d", "postgres", "-v", "ON_ERROR_STOP=1",
                                "-c", "CREATE EXTENSION postgis"], env=env, **quiet)
            subprocess.run([tool(binary, "pg_restore"), "--no-owner", "--no-acl", "--single-transaction",
                            "--exit-on-error", "--use-list", str(plan), "-d", "postgres", str(archive)], env=env, **quiet)
            before = fingerprint(url)
            expected = inventory["tables"].copy()
            if "spatial_ref_sys" in expected:
                print("PostGIS reference rows (source, local):", expected.pop("spatial_ref_sys"),
                      before["tables"]["spatial_ref_sys"]["rows"])
            if (before["revision"] != inventory["revision"] or
                    {k: v["rows"] for k, v in before["tables"].items() if k != "spatial_ref_sys"} != expected):
                raise ValueError("Restore did not reproduce the exported snapshot")
            print("Restored", len(before["tables"]), "tables at", before["revision"], flush=True)
            for attempt in range(2):
                subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"],
                               cwd=ROOT / "services/backend", env={**env, **SAFE_ENV, "DATABASE_URL": url}, **quiet)
            after = fingerprint(url)
            checks = backend_python(APP_SMOKE, url, "Restored API failed")
            if (after["revision"] != checks["expected_revision"] or after["unvalidated_constraints"]
                    or any(c["status"] != 200 for c in checks["checks"].values())
                    or any(after["tables"][k]["rows"] != v for k, v in expected.items())):
                raise ValueError("Upgrade verification failed")
            evidence = {"reference": "backup-" + sha256(target), "before": before["revision"],
                        "after": after["revision"], "tables": len(after["tables"]),
                        "verified_objects": len(inventory["objects"]), "api": checks["checks"]}
            print(json.dumps(evidence))
            return evidence
        finally:
            subprocess.run([*ctl, "-m", "fast", "-w", "stop"], **quiet)


if __name__ == "__main__":
    try:
        result = verify(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "")
        if len(sys.argv) > 3:
            if not re.fullmatch("[0-9a-f]{40}", sys.argv[3]):
                raise ValueError("Expected a full release SHA")
            data = json.loads((Path(sys.argv[1]) / "inventory.json").read_text(encoding="utf8"))
            print("VERIFIED_BACKUP", json.dumps({
                "reference": result["reference"], "release": sys.argv[3],
                "timestamp": data["timestamp"], "database_identity": data["database_identity"],
                "restore_verified": True, "media_verified": True,
            }, separators=(",", ":")))
    except Exception as exc:
        sys.exit(f"Rehearsal failed ({type(exc).__name__}). No cloud migration was attempted.")
