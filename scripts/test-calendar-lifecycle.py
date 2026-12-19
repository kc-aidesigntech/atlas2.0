#!/usr/bin/env python3
"""Replay the calendar dependency slice in a private local PostgreSQL cluster."""
import os
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "supabase" / "migrations"
VERIFY = ROOT / "verification"
CALENDAR = ("calendar_legacy_roster", "calendar_availability", "calendar_week", "personal_calendar",
            "google_calendar_test", "calendar_attention", "calendar_roster_facets", "calendar_batch", "calendar_set_start")


def migration(name):
    (path,) = MIGRATIONS.glob(f"[0-9]*_{name}.sql")
    return path


def definitions(name, *functions):
    """Load selected existing helpers when the enclosing migration also rebuilds unrelated modules."""
    source = migration(name).read_text()
    result = []
    for function in functions:
        pattern = rf"^create or replace function atlas\.{function}\(.*?^\$\$;"
        (definition,) = re.findall(pattern, source, re.M | re.S)
        result.append(definition)
        result.extend(re.findall(rf"^(?:revoke all|grant execute) on function atlas\.{function}\([^\n;]*;", source, re.M))
    return "\n".join(result)


def concurrent_claims(psql, env, sql):
    scenario = VERIFY / "calendar_concurrent_claims.sql"
    sql("-v", "seed=1", "-f", scenario)
    actors = []

    def claim(name, slot, *commands):
        actor = subprocess.Popen([*psql, "-v", "VERBOSITY=verbose", "-v", f"slot={slot}", "-f", scenario, *commands],
                                 env={**env, "PGAPPNAME": name}, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL,
                                 stderr=subprocess.PIPE, text=True)
        actors.append(actor)
        return actor

    def observe(query):
        until = time.monotonic() + 10
        while time.monotonic() < until:
            if sql("-c", query).strip() == "t":
                return
            for actor in actors:
                if actor.poll() is not None:
                    raise RuntimeError(f"Claim ended before both sessions held competing transactions: {actor.stderr.read()}")
            time.sleep(0.025)
        raise RuntimeError("Timed out observing concurrent claim locks")

    try:
        first = claim("calendar_first", "accc0000-0000-4000-8000-000000000002", "-f", "-")
        observe("""select exists(select from pg_stat_activity where application_name='calendar_first'
            and state='idle in transaction' and query='set constraints all immediate;')""")
        second = claim("calendar_second", "accc0000-0000-4000-8000-000000000003", "-c", "commit")
        observe("""select exists(select from pg_stat_activity a, pg_stat_activity b
            where a.application_name='calendar_first' and b.application_name='calendar_second'
            and a.pid=any(pg_blocking_pids(b.pid)))""")
        _, error = first.communicate("commit;\n", timeout=10)
        if first.returncode:
            raise RuntimeError(f"First claim did not commit: {error}")
        _, error = second.communicate(timeout=10)
        if second.returncode != 3 or "23P01" not in error:
            raise RuntimeError(f"Expected overlapping claim to fail with 23P01; received {second.returncode}: {error}")
        sql("-v", "inspect=1", "-f", scenario)
        print("PASS concurrent claims (observed lock wait; one covered, one open; 23P01)", flush=True)
    finally:
        for actor in actors:
            if actor.poll() is None:
                actor.kill()
            actor.wait()


def main():
    # Each client connects to the private socket with no inherited PostgreSQL options.
    env = {k: v for k, v in os.environ.items() if not k.startswith("PG")}
    bindir = os.getenv("PG_BINDIR")

    def binary(name):
        path = (Path(bindir) / name if bindir else None)
        return str(path) if path and path.is_file() else shutil.which(name)

    if not all(binary(name) for name in ("initdb", "postgres", "pg_ctl", "psql")):
        sys.exit("Install PostgreSQL server and psql (15+); set PG_BINDIR if its bin directory is off PATH.")

    versions = [p.name.split("_", 1)[0] for p in MIGRATIONS.glob("[0-9]*_*.sql")]
    calendar_versions = [migration(name).name.split("_", 1)[0] for name in CALENDAR]
    if sorted(calendar_versions) != calendar_versions or not all(versions.count(v) == 1 for v in calendar_versions):
        sys.exit("Calendar migration versions must be unique in the active catalog and in dependency order.")
    print("Calendar catalog:", ", ".join(calendar_versions), flush=True)

    with tempfile.TemporaryDirectory(prefix="atlas-cal-") as directory:
        data = Path(directory) / "data"
        log = Path(directory) / "postgres.log"

        def run(*args, **kwargs):
            return subprocess.run(args, env=env, check=True, text=True, **kwargs)

        run(binary("initdb"), "-D", data, "-U", "postgres", "--no-sync", "--encoding=UTF8",
            "--locale=C", "--auth-local=trust", "--auth-host=reject", stdout=subprocess.DEVNULL)
        options = f"-c listen_addresses='' -k {shlex.quote(directory)} -p 5432"
        try:
            run(binary("pg_ctl"), "-D", data, "-l", log, "-o", options, "-w", "start", stdout=subprocess.DEVNULL)
        except subprocess.CalledProcessError:
            if log.exists():
                print(log.read_text(), file=sys.stderr)
            raise

        psql = [binary("psql"), "-X", "-w", "-qAt", "-h", directory, "-p", "5432", "-U", "postgres",
                "-d", "postgres", "-v", "ON_ERROR_STOP=1"]

        def sql(*args, source=None):
            return run(*psql, *args, input=source, stdout=subprocess.PIPE).stdout

        def install(name):
            path = migration(name)
            sql("-1", "-f", path)
            print("Applied", path.stem, flush=True)

        def suite(name, label=""):
            sql("-f", VERIFY / f"{name}.sql")
            print(f"PASS {name}{label}", flush=True)

        try:
            env["PGOPTIONS"] = "-c client_min_messages=warning -c statement_timeout=60s"
            print("PostgreSQL", sql("-c", "show server_version").strip(), flush=True)
            sql("-1", "-f", VERIFY / "calendar_local_base.sql")
            # The capacity schema predates the authorization policies that reference its tables.
            install("partner_service_capacity_surveys")
            install("authorization_foundation")
            sql("-1", "-f", "-", source=definitions("sql_simplification_phase1_canonical_views", "fn_current_person_id"))
            install("launch_identity_bridge_baseline")
            install("signup_default_partner_role")
            install("warmline_agent_capability")
            install("tier_roles")
            sql("-1", "-f", "-", source=definitions("tier_admin_fastpath", "fn_has_permission"))
            install("tier_permissions")
            install("tier_feature_tables")
            sql("-1", "-f", "-", source=definitions("tier_followups", "fn_normalize_role_key", "fn_tier_rank",
                "fn_caller_role_keys", "fn_is_system_admin", "fn_my_tier", "fn_tier_apply"))
            install("shift_planner")
            install("shift_reclaim")
            suite("calendar_legacy", " (pre-cutover merge)")
            for name in CALENDAR:
                install(name)
            for name in ("calendar_lifecycle", "calendar_legacy", "calendar_availability", "calendar_week", "calendar_feed",
                         "google_calendar_test", "calendar_attention", "calendar_roster_facets", "calendar_batch"):
                suite(name)
            concurrent_claims(psql, env, sql)
        finally:
            run(binary("pg_ctl"), "-D", data, "-m", "immediate", "-w", "stop", stdout=subprocess.DEVNULL)


if __name__ == "__main__":
    main()
