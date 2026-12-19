import importlib.util
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest


def load(name):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).parents[3] / "scripts" / "release" / (name + ".py"))
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


control = load("release_control")
preflight = load("release_preflight")


@pytest.fixture()
def trusted(monkeypatch):
    monkeypatch.setenv("GITHUB_REPOSITORY", "owner/repo")
    monkeypatch.setenv("DEFAULT_BRANCH", "main")
    return {"status": "completed", "conclusion": "success", "head_repository": {"full_name": "owner/repo"},
            "path": ".github/workflows/checks.yml", "head_branch": "main", "head_sha": "a" * 40, "event": "push"}


@pytest.mark.parametrize("field,value", [("conclusion", "failure"), ("conclusion", "cancelled"),
                         ("head_branch", "feature"), ("event", "pull_request"),
                         ("path", ".github/workflows/fake.yml"), ("head_repository", {"full_name": "fork/repo"})])
def test_failed_pr_fork_or_wrong_workflow_cannot_release(monkeypatch, trusted, field, value):
    monkeypatch.setattr(control, "api", lambda *args: trusted | {field: value})
    with pytest.raises(RuntimeError):
        control.gate_ci("123")


def test_production_requires_successful_staging_of_the_same_ci(monkeypatch, trusted):
    staging = trusted | {"path": ".github/workflows/staging.yml", "event": "workflow_run"}
    monkeypatch.setattr(control, "api", lambda _, path: staging if path.endswith("/456") else trusted)
    receipt = {"staging_run_id": "456", "ci_run_id": "123", "release": "a" * 40, "environment": "staging"}
    assert control.gate_staging("456", receipt)["sha"] == "a" * 40
    with pytest.raises(RuntimeError):
        control.gate_staging("456", receipt | {"release": "b" * 40})


def test_disposable_staging_records_only_matching_manifest(monkeypatch, tmp_path):
    import hashlib

    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("RELEASE_SHA", "a" * 40)
    monkeypatch.setenv("GITHUB_RUN_ID", "456")
    monkeypatch.setenv("CI_RUN_ID", "123")
    manifest = Path(".runtime/release/manifest.json")
    manifest.parent.mkdir(parents=True)
    manifest.write_text(json.dumps({"release": "a" * 40, "schema_revision": "0014"}))
    control.staging_receipt()
    data = json.loads(Path(".runtime/receipt.json").read_text())
    assert data["bundle_sha256"] == hashlib.sha256(manifest.read_bytes()).hexdigest()
    assert (data["staging_run_id"], data["ci_run_id"], data["target"]) == ("456", "123", "disposable-postgresql")
    monkeypatch.setenv("RELEASE_SHA", "b" * 40)
    with pytest.raises(RuntimeError):
        control.staging_receipt()


def test_newer_default_branch_blocks_superseded_release(monkeypatch, trusted):
    monkeypatch.setenv("RELEASE_SHA", trusted["head_sha"])
    monkeypatch.setattr(control, "api", lambda *_: {"sha": trusted["head_sha"]})
    control.check_head()
    monkeypatch.setenv("RELEASE_SHA", "b" * 40)
    with pytest.raises(RuntimeError):
        control.check_head()


def test_render_free_service_needs_locked_python_and_matching_storage(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    url = "postgresql://postgres.abcdefghijklmnopqrst@region.pooler.supabase.com:5432/postgres"
    settings = {"RENDER_SERVICE_ID": "srv-test", "RELEASE_ENVIRONMENT": "production",
                "BACKEND_ORIGIN": "https://backend.test", "GITHUB_REPOSITORY": "owner/repo",
                "GITHUB_REF_NAME": "main", "EXPECTED_MEDIA_ROOT": "/tmp/media",
                "DATABASE_IDENTITY": preflight.database_identity(url)}
    for key, value in settings.items():
        monkeypatch.setenv(key, value)
    commands = {"buildCommand": "python -m pip install uv==0.13.4 && python -m uv sync --locked --no-dev",
                "startCommand": ".venv/bin/python -m uvicorn app.main:app --host 0.0.0.0 --port $PORT"}
    details = {"runtime": "node", "plan": "free", "url": settings["BACKEND_ORIGIN"],
               "healthCheckPath": "/api/v1/health/ready", "envSpecificDetails": commands}
    service = {"autoDeploy": "no", "rootDir": "services/backend", "serviceDetails": details,
               "suspended": "not_suspended", "branch": "main", "repo": "https://github.com/owner/repo"}
    values = {"DATABASE_URL": url, "MEDIA_STORAGE_DRIVER": "supabase", "SUPABASE_STORAGE_BUCKET": "place-images",
              "SUPABASE_URL": "https://abcdefghijklmnopqrst.supabase.co", "SUPABASE_SECRET_KEY": "x" * 24,
              "APP_ENV": "production", "COOKIE_SECURE": "true", "AI_MODE": "worker",
              "QUAN1_IGNORE_LOCAL_ENV": "1", "MEDIA_ROOT": "/tmp/media"}

    def api(_, path):
        if "env-vars" in path:
            return [{"envVar": {"key": key, "value": value}} for key, value in values.items()]
        if "deploys" in path:
            return [{"deploy": {"id": "dep-before", "status": "live", "commit": {"id": "b" * 40}}}]
        return service

    monkeypatch.setattr(control, "api", api)
    control.render_preflight()
    for obj, key, bad in [(details, "plan", "starter"), (service, "branch", "fork"),
                          (values, "DATABASE_URL", url + "?sslmode=disable"),
                          (values, "SUPABASE_SECRET_KEY", "short"),
                          (values, "SUPABASE_SECRET_KEY", "x" * 30 + " "),
                          (commands, "buildCommand", "alembic upgrade head"),
                          (values, "MEDIA_STORAGE_DRIVER", "local"),
                          (values, "SUPABASE_URL", "https://other.supabase.co")]:
        with monkeypatch.context() as ctx:
            ctx.setitem(obj, key, bad)
            with pytest.raises(RuntimeError):
                control.render_preflight()


@pytest.mark.parametrize("terminal", ["live", "build_failed", "pre_deploy_failed", "update_failed", "canceled", "deactivated", "wrong_commit"])
def test_render_waits_for_live_and_checks_commit(monkeypatch, tmp_path, terminal):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("RENDER_SERVICE_ID", "srv-test")
    calls = []
    responses = iter([{"id": "dep-test"}, {"status": "build_in_progress"},
                      {"status": "live" if terminal == "wrong_commit" else terminal,
                       "commit": {"id": "b" * 40 if terminal == "wrong_commit" else "a" * 40}}])
    def api(*args):
        calls.append(args)
        return next(responses)
    monkeypatch.setattr(control, "api", api)
    monkeypatch.setattr(control.time, "sleep", lambda _: None)
    if terminal == "live":
        control.render_deploy("a" * 40)
        assert json.loads(Path(".runtime/render-deploy.json").read_text())["status"] == "live"
    else:
        with pytest.raises(RuntimeError):
            control.render_deploy("a" * 40)
    assert calls[0][2]["commitId"] == "a" * 40
    assert len(calls) == 3  # Trigger HTTP success alone was insufficient.


def test_staging_cannot_accidentally_use_production_resources():
    env = {"RELEASE_ENVIRONMENT": "staging", "DATABASE_URL": "postgresql://ci@stage/db?sslmode=require",
           "MIGRATION_APPROVED": "true", "BACKUP_REFERENCE": "inventory-stage-1"}
    env["DATABASE_IDENTITY"] = preflight.database_identity(env["DATABASE_URL"])
    env["PRODUCTION_DATABASE_IDENTITY"] = preflight.database_identity("postgresql://ci@prod/db")
    for key in ("BACKEND_ORIGIN", "PUBLIC_ORIGIN", "RENDER_SERVICE_ID", "WORKER_NAME"):
        env["CLOUDFLARE_WORKER_NAME" if key == "WORKER_NAME" else key] = "https://stage.test" if key.endswith("ORIGIN") else "stage"
        env["PRODUCTION_" + key] = "https://prod.test" if key.endswith("ORIGIN") else "prod"
    preflight.validate(env)
    for key in ("DATABASE_IDENTITY", "BACKEND_ORIGIN", "PUBLIC_ORIGIN", "RENDER_SERVICE_ID", "WORKER_NAME"):
        bad = env.copy()
        if key == "DATABASE_IDENTITY":
            bad["PRODUCTION_DATABASE_IDENTITY"] = bad["DATABASE_IDENTITY"]
        else:
            bad["CLOUDFLARE_WORKER_NAME" if key == "WORKER_NAME" else key] = bad["PRODUCTION_" + key]
        with pytest.raises(ValueError):
            preflight.validate(bad)


@pytest.mark.parametrize("runtime,disabled", [("docker", "no"), ("docker", False), ("python", "no")])
def test_render_preflight_preserves_existing_runtime_and_requires_one_migration_owner(monkeypatch, tmp_path, runtime, disabled):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("RENDER_SERVICE_ID", "srv-test")
    monkeypatch.setenv("DATABASE_IDENTITY", preflight.database_identity("postgresql://ci@stage/db"))
    monkeypatch.setenv("EXPECTED_MEDIA_ROOT", "/var/data/media")
    specific = {} if runtime == "docker" else {
        "buildCommand": "uv sync --frozen --no-dev",
        "startCommand": "uv run --frozen --no-dev uvicorn app.main:app --host 0.0.0.0 --port $PORT",
    }
    details = {"env": runtime, "envSpecificDetails": specific, "preDeployCommand": ""}
    service = {"autoDeploy": disabled, "rootDir": "services/backend", "serviceDetails": details}
    deploys = [{"deploy": {"id": "dep-before", "status": "live", "commit": {"id": "b" * 40}}}]
    values = {"DATABASE_URL": "postgresql://ci@stage/db", "APP_ENV": "production", "COOKIE_SECURE": "true",
              "AI_MODE": "worker", "QUAN1_IGNORE_LOCAL_ENV": "1", "MEDIA_ROOT": "/var/data/media"}
    def api(_, path):
        if "env-vars" in path:
            return [{"envVar": {"key": key, "value": value}} for key, value in values.items()]
        return deploys if "deploys" in path else service
    monkeypatch.setattr(control, "api", api)
    control.render_preflight()
    assert json.loads(Path(".runtime/render-before.json").read_text())["runtime"] == runtime
    details["preDeployCommand"] = "alembic upgrade head"
    with pytest.raises(RuntimeError):
        control.render_preflight()
    details["preDeployCommand"] = ""
    service["autoDeploy"] = "yes"
    with pytest.raises(RuntimeError):
        control.render_preflight()
    service["autoDeploy"] = disabled
    values["DATABASE_URL"] = "postgresql://ci@production/db"
    with pytest.raises(RuntimeError, match="database differs"):
        control.render_preflight()


def test_render_poll_timeout_keeps_deploy_id_for_reconciliation(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("RENDER_SERVICE_ID", "srv-test")
    moments = iter([0, 0, 2])
    monkeypatch.setattr(control.time, "monotonic", lambda: next(moments))
    monkeypatch.setattr(control.time, "sleep", lambda _: None)
    monkeypatch.setattr(control, "api", lambda *args: {"id": "dep-active", "status": "build_in_progress"})
    with pytest.raises(RuntimeError, match="reconcile"):
        control.render_deploy("a" * 40, timeout=1)
    assert json.loads(Path(".runtime/render-deploy.json").read_text())["deploy_id"] == "dep-active"


def complete_settings():
    values = {key: 'reviewed-value' for key in (*preflight.VARIABLES, *preflight.SECRETS)}
    values.update(RELEASE_ENVIRONMENT='staging', DATABASE_URL='postgresql://ci:never-print-this@stage/db?sslmode=require',
                  MIGRATION_APPROVED='true', BACKUP_REFERENCE='verified-inventory')
    values['DATABASE_IDENTITY'] = preflight.database_identity(values['DATABASE_URL'])
    values['PRODUCTION_DATABASE_IDENTITY'] = preflight.database_identity('postgresql://ci@prod/db')
    for key in ('BACKEND_ORIGIN', 'PUBLIC_ORIGIN', 'RENDER_SERVICE_ID', 'WORKER_NAME'):
        values['CLOUDFLARE_WORKER_NAME' if key == 'WORKER_NAME' else key] = 'https://stage.test' if key.endswith('ORIGIN') else 'stage'
        values['PRODUCTION_' + key] = 'https://prod.test' if key.endswith('ORIGIN') else 'prod'
    return values


def test_empty_environment_reports_all_missing_names_before_dependency_install(tmp_path):
    environment = {key: value for key, value in os.environ.items() if key not in (*preflight.VARIABLES, *preflight.SECRETS)}
    environment['RELEASE_ENVIRONMENT'] = 'staging'
    script = Path(__file__).parents[3] / 'scripts/release/release_preflight.py'
    # -S disables site-packages: this must work before uv installs SQLAlchemy.
    result = subprocess.run([sys.executable, '-S', str(script), '--configuration-only'], cwd=tmp_path,
                            env=environment, capture_output=True, text=True, timeout=15)
    assert result.returncode == 1
    assert all(key in result.stderr for key in (*preflight.VARIABLES, *preflight.SECRETS))
    assert 'Settings > Environments > staging' in result.stderr
    assert 'Render Environment settings are separate' in result.stderr
    report = json.loads((tmp_path / '.runtime/preflight.json').read_text())
    assert report['status'] == 'failed' and report['code'] == 'settings_missing'
    assert set(report['keys']) == set((*preflight.VARIABLES, *preflight.SECRETS))
    assert not (tmp_path / '.runtime/render-deploy.json').exists()


def test_configuration_presence_does_not_replace_resource_isolation_checks():
    values = complete_settings()
    preflight.configuration_only(values)
    preflight.validate(values)
    values['RENDER_SERVICE_ID'] = values['PRODUCTION_RENDER_SERVICE_ID']
    preflight.configuration_only(values)
    with pytest.raises(preflight.PreflightError) as caught:
        preflight.validate(values)
    assert caught.value.keys == ('RENDER_SERVICE_ID',)


def test_preflight_diagnostics_and_job_summary_never_display_values(monkeypatch, tmp_path, capsys):
    monkeypatch.chdir(tmp_path)
    values = complete_settings()
    values['RENDER_API_KEY'] = 'render-secret-must-not-be-displayed'
    values['CLOUDFLARE_API_TOKEN'] = 'cloudflare-secret-must-not-be-displayed'
    values['RENDER_SERVICE_ID'] = ''
    for key, value in values.items():
        monkeypatch.setenv(key, value)
    summary = tmp_path / 'summary.md'
    monkeypatch.setenv('GITHUB_STEP_SUMMARY', str(summary))
    monkeypatch.setenv('GITHUB_ACTIONS', 'true')
    monkeypatch.setattr(sys, 'argv', ['release_preflight.py', '--configuration-only'])
    assert preflight.run() == 1
    output = (capsys.readouterr().err + summary.read_text(encoding='utf-8')
              + Path('.runtime/preflight.json').read_text(encoding='utf-8'))
    assert 'RENDER_SERVICE_ID' in output and '::error title=Deployment configuration::' in output
    assert all(secret not in output for secret in ('never-print-this', values['RENDER_API_KEY'], values['CLOUDFLARE_API_TOKEN']))


def test_invalid_dsn_is_classified_without_echoing_secret(monkeypatch, capsys):
    monkeypatch.setattr(sys, 'argv', ['release_preflight.py', '--database-identity'])
    monkeypatch.setenv('DATABASE_URL', 'invalid secret-password-value')
    assert preflight.run() == 1
    output = capsys.readouterr().err
    assert 'DATABASE_URL' in output and 'secret-password-value' not in output


@pytest.mark.parametrize('origin', ['https://PROD.test', 'https://prod.test:443/', 'https://prod.test.'])
def test_staging_rejects_equivalent_production_origins(origin):
    values = complete_settings()
    values['BACKEND_ORIGIN'] = origin
    with pytest.raises(preflight.PreflightError) as caught:
        preflight.validate(values)
    assert caught.value.code == 'resource_isolation'
    assert caught.value.keys == ('BACKEND_ORIGIN',)


def production_settings():
    import time
    values = complete_settings()
    values['RELEASE_ENVIRONMENT'] = 'production'
    values['PRODUCTION_DATABASE_IDENTITY'] = values['DATABASE_IDENTITY']
    for key in ('BACKEND_ORIGIN', 'PUBLIC_ORIGIN', 'RENDER_SERVICE_ID', 'WORKER_NAME'):
        values['PRODUCTION_' + key] = values['CLOUDFLARE_WORKER_NAME' if key == 'WORKER_NAME' else key]
    values['BACKEND_ORIGIN'] = 'https://STAGE.test:443/'
    values.update(RELEASE_SHA="a" * 40, BACKUP_REFERENCE="backup-" + "b" * 64)
    values["VERIFIED_BACKUP"] = json.dumps({
        "reference": values["BACKUP_REFERENCE"], "release": values["RELEASE_SHA"],
        "database_identity": values["DATABASE_IDENTITY"], "timestamp": int(time.time()),
        "restore_verified": True, "media_verified": True,
    })
    return values


def test_production_accepts_equivalent_reviewed_origin_spelling():
    values = production_settings()
    preflight.validate(values)


@pytest.mark.parametrize("field,value", [("reference", "xyz"), ("release", "c" * 40),
                         ("database_identity", "another"), ("timestamp", 1), ("timestamp", 9999999999),
                         ("restore_verified", False), ("media_verified", False)])
def test_reject_stale_incomplete_or_mismatched_backups(field, value):
    settings = production_settings()
    settings["VERIFIED_BACKUP"] = json.dumps(json.loads(settings["VERIFIED_BACKUP"]) | {field: value})
    with pytest.raises(preflight.PreflightError, match="Backup"):
        preflight.validate(settings)


@pytest.mark.parametrize("ref", ["xyz", "https://example.test/no-backup", "backup-" + "e" * 64])
def test_dispatch_cannot_select_an_unverified_backup(ref):
    with pytest.raises(preflight.PreflightError, match="Backup"):
        preflight.validate(production_settings() | {"BACKUP_REFERENCE": ref})


def test_migration_cli_rejects_implicit_environment_and_different_target(monkeypatch):
    migration = load("release_migrate")
    for key, value in production_settings().items():
        monkeypatch.setenv(key, value)
    monkeypatch.setattr(sys, "argv", ["release_migrate.py", "--output", "unused"])
    monkeypatch.setattr(migration, "migrate", lambda *_: pytest.fail("Must stop before connecting"))
    monkeypatch.delenv("RELEASE_ENVIRONMENT")
    with pytest.raises(RuntimeError, match="explicit production"):
        migration.main()
    monkeypatch.setenv("RELEASE_ENVIRONMENT", "production")
    monkeypatch.setenv("DATABASE_URL", "postgresql://other@other/db")
    with pytest.raises(RuntimeError, match="targets differ"):
        migration.main()


@pytest.mark.parametrize('override', ['host=production', 'hostaddr=127.0.0.1', 'port=6543',
                                     'dbname=production', 'user=production', 'service=production'])
def test_database_fingerprint_rejects_query_target_overrides(override):
    with pytest.raises(preflight.PreflightError) as caught:
        preflight.database_identity('postgresql://ci@stage/db?' + override)
    assert caught.value.code == 'database_target_ambiguous'
    assert caught.value.keys == ('DATABASE_URL',)
