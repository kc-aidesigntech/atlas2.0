#!/usr/bin/env python3
"""Replay the profile media migration using only synthetic rows on a disposable Unix socket."""
import os
import re
import shlex
import shutil
import subprocess
import tempfile
import argparse
from pathlib import Path
from profile_media_origin import run_storage_origin

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "supabase" / "migrations"
VERIFY = ROOT / "verification"


def migration(name):
    (path,) = [p for p in MIGRATIONS.glob(f"[0-9]*_{name}.sql") if p.stem.partition("_")[2] == name]
    return path


def install_identity(sql):
    for file, functions in (
        ("tier_followups", ("fn_normalize_role_key",)),
        ("personal_calendar", ("fn_person_for_identity", "fn_current_person_id", "fn_is_system_admin")),
        ("tier_admin_fastpath", ("fn_has_permission", "fn_can_access_enrollment_as_staff")),
    ):
        for name in functions:
            matches = re.findall(rf"^create (?:or replace )?function atlas\.{name}\(.*?^\$(?:function)?\$;",
                                 migration(file).read_text(), re.M | re.S)
            assert matches, name
            sql(source="\n".join(matches))


def install_historical_profiles(sql):
    for name in ("profile_images", "profile_image_upload_rls_authenticated", "profile_image_upload_rls_public_shell",
                 "profile_image_storage_public_read", "profile_images_public_policy_broaden_primary_update",
                 "profile_images_grants_for_shell_upload", "account_profile_image_storage_public_read"):
        sql(migration(name))


def main():
    env = {k: v for k, v in os.environ.items() if not k.startswith("PG")}
    bindir = os.environ.get("PG_BINDIR")

    def binary(name):
        private = Path(bindir) / name if bindir else None
        return str(private) if private and private.is_file() else shutil.which(name)

    if not all(binary(name) for name in ("initdb", "postgres", "pg_ctl", "psql")):
        raise SystemExit("Set PG_BINDIR to a PostgreSQL server bin directory; psql may also be on PATH.")
    with tempfile.TemporaryDirectory(prefix="atlas-media-") as directory:
        data = Path(directory) / "data"

        def run(*args, **kwargs):
            return subprocess.run(args, env=env, check=True, text=True, **kwargs)

        run(binary("initdb"), "-D", data, "-U", "postgres", "--no-sync", "--encoding=UTF8", "--locale=C",
            "--auth-local=trust", "--auth-host=reject", stdout=subprocess.DEVNULL)
        run(binary("pg_ctl"), "-D", data, "-l", Path(directory) / "server.log", "-w", "-o",
            f"-c listen_addresses='' -k {shlex.quote(directory)}", "start", stdout=subprocess.DEVNULL)
        env["PGOPTIONS"] = "-c client_min_messages=warning -c statement_timeout=30s"

        def sql(path=None, source=None):
            run(binary("psql"), "-XwqAt", "-h", directory, "-d", "postgres", "-U", "postgres", "-1",
                "-v", "ON_ERROR_STOP=1", "-f", path or "-", input=source, stdout=subprocess.DEVNULL)

        try:
            sql(VERIFY / "calendar_local_base.sql")
            sql(VERIFY / "profile-media-fixture.sql")
            install_identity(sql)
            install_historical_profiles(sql)
            sql(VERIFY / "profile-media-legacy.sql")
            sql(migration("privacy_profile_media"))
            sql(VERIFY / "profile-media-roles.sql")
            print("PASS: public baseline → private origin, unchanged objects, legacy settings and rollback-safe replacements")
            print("PASS: signed-out, guest, self, assigned staff, supervisor, unrelated staff, partner, owner, coordinator and revoked scopes")
        finally:
            run(binary("pg_ctl"), "-D", data, "-m", "immediate", "-w", "stop", stdout=subprocess.DEVNULL)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--storage-http", action="store_true", help="Run the real Storage origin on loopback using disposable Docker containers.")
    if parser.parse_args().storage_http:
        run_storage_origin(VERIFY, migration, install_identity, install_historical_profiles)
    else:
        main()
