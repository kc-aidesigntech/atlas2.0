#!/usr/bin/env python3
"""Rehearse database and separate file recovery, then regression-test the commissioning catalog checks."""
import hashlib
import os
import re
import shlex
import shutil
import stat
import subprocess
import sys
import tempfile
import time
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
PREFLIGHT = ROOT / "verification/prod_commission_verify.sql"
SAMPLES = (
    (1, "sample_owner", "first synthetic note", "asset-01.bin", b"\x00atlas-sample-one\xff\n"),
    (2, "sample_peer", "second synthetic note", "asset-02.bin", b"\x01atlas-sample-two\xfe\n"),
)


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def digest(contents):
    return hashlib.sha256(contents).hexdigest()


class PrivateCluster:
    def __init__(self, directory):
        self.directory = directory
        self.data = directory / "pgdata"
        self.log = directory / "server.log"
        self.env = {k: v for k, v in os.environ.items() if not k.startswith("PG")}
        self.env["LC_ALL"] = "C"
        self.binaries = {}
        bindir = os.getenv("PG_BINDIR")
        for name in ("initdb", "postgres", "pg_ctl", "psql", "pg_dump", "pg_restore"):
            path = Path(bindir) / name if bindir else None
            binary = str(path) if path and path.is_file() else shutil.which(name)
            require(binary, f"Install the PostgreSQL server and clients; set PG_BINDIR if {name} is off PATH.")
            self.binaries[name] = binary
        self.connection = ("-w", "-h", str(directory), "-p", "5432", "-U", "postgres")

    def run(self, tool, *args, source=None):
        result = subprocess.run([self.binaries[tool], *args], env=self.env, input=source, text=True,
                                capture_output=True, timeout=60, check=False)
        if result.returncode:
            raise RuntimeError(f"{tool} exited {result.returncode}: {result.stderr.strip()}")
        return result.stdout.strip()

    def __enter__(self):
        self.run("initdb", "-D", self.data, "-U", "postgres", "--no-sync", "--encoding=UTF8",
                 "--locale=C", "--auth-local=trust", "--auth-host=reject")
        opts = f"-c listen_addresses='' -k {shlex.quote(str(self.directory))} -p 5432"
        try:
            self.run("pg_ctl", "-D", self.data, "-l", self.log, "-o", opts, "-t", "20", "-w", "start")
        except RuntimeError as error:
            detail = self.log.read_text() if self.log.exists() else ""
            raise RuntimeError(f"Could not start disposable PostgreSQL: {error}\n{detail}") from error
        return self

    def __exit__(self, *exc):
        self.run("pg_ctl", "-D", self.data, "-m", "fast", "-t", "20", "-w", "stop")

    def sql(self, source, db="postgres"):
        return self.run("psql", *self.connection, "-d", db, "-XqAt", "-F", "\t",
                        "-v", "ON_ERROR_STOP=1", "-f", "-", source=source)


def recovery(cluster, directory):
    started = time.monotonic()
    cluster.sql("""
      create role sample_staff nologin;
      create role sample_owner nologin in role sample_staff;
      create role sample_peer nologin in role sample_staff;
      create role sample_visitor nologin;
      create database sample_source;
    """)
    cluster.sql("""
      create schema sample;
      create table sample.entries (
        id integer primary key, holder name not null, note text not null,
        file_key text not null unique, byte_count integer not null, digest text not null
      );
      alter table sample.entries enable row level security;
      grant usage on schema sample to sample_staff, sample_visitor;
      grant select on sample.entries to sample_staff, sample_visitor;
      grant update(note) on sample.entries to sample_staff;
      create policy sample_own on sample.entries to sample_staff
        using (holder=current_user) with check (holder=current_user);
    """, "sample_source")
    live = directory / "source-files"
    backup = directory / "backups"
    live.mkdir(mode=0o700)
    backup.mkdir(mode=0o700)
    expected = []
    for row_id, holder, note, key, contents in SAMPLES:
        (live / key).write_bytes(contents)
        (live / key).chmod(0o600)
        expected.append([str(row_id), holder, note, key, str(len(contents)), digest(contents)])
    # COPY receives only the fixed synthetic rows above.
    cluster.sql("copy sample.entries from stdin;\n" + "\n".join("\t".join(row) for row in expected) + "\n\\.\n",
                "sample_source")
    rows = "select id,holder,note,file_key,byte_count,digest from sample.entries order by id;"
    wanted = "\n".join("\t".join(row) for row in expected)
    require(cluster.sql(rows, "sample_source") == wanted, "Source sample records differ from the fixture")
    dump = backup / "records.dump"
    cluster.run("pg_dump", *cluster.connection, "-d", "sample_source", "-Fc", "-f", dump)
    shutil.copytree(live, backup / "private-files")

    cluster.sql("drop database sample_source;\ncreate database sample_restored;")
    shutil.rmtree(live)
    restored = directory / "restored-files"
    cluster.run("pg_restore", *cluster.connection, "-d", "sample_restored", "--single-transaction",
                "--exit-on-error", dump)
    result = cluster.sql(rows, "sample_restored")
    require(result == wanted, "Restored database records, digests or file pointers differ")
    require(not restored.exists() and not live.exists(), "A file survived without the separate file restore")
    print("PASS database-only restore: 2 complete records; 2 pointers, no file bytes", flush=True)

    shutil.copytree(backup / "private-files", restored)
    actual_keys = {p.name for p in restored.iterdir()}
    require(actual_keys == {row[3] for row in expected}, "Missing or unexpected file in restored copy")
    require(stat.S_IMODE(restored.stat().st_mode) == 0o700, "Restored directory is not owner-only")
    for line in result.splitlines():
        _, _, _, key, size, checksum = line.split("\t")
        file = restored / key
        contents = file.read_bytes()
        require(len(contents) == int(size) and digest(contents) == checksum, "Restored file integrity mismatch")
        require(stat.S_IMODE(file.stat().st_mode) == 0o600, "Restored file is not owner-only")
    print("PASS separate file restore: 2/2 sizes and SHA-256 digests match; directory 0700, files 0600", flush=True)

    for role, expected_ids in (("sample_owner", "1"), ("sample_peer", "2"), ("sample_visitor", "")):
        visible = cluster.sql(f"set role {role}; select id from sample.entries order by id;", "sample_restored")
        require(visible == expected_ids, f"Restored row visibility changed for {role}")
    changes = cluster.sql("""begin; set local role sample_owner;
        update sample.entries set note='synthetic edit' where id=2 returning id;
        update sample.entries set note='synthetic edit' where id=1 returning id;
        rollback;""", "sample_restored")
    require(changes == "1", "Restored grants or row write scope changed")
    print(f"PASS restored access: two owners see only their own row; visitor sees none; only own update succeeds "
          f"({time.monotonic() - started:.2f}s sample elapsed)", flush=True)


def catalog(cluster):
    verify = PREFLIGHT.read_text()
    fixture = (ROOT / "verification/commission_catalog_fixture.sql").read_text()
    clean, regressions = fixture.split("-- Add test regressions.", 1)
    cluster.sql(clean)
    baseline = cluster.sql(verify)

    def line(output, *fields):
        key = "\t".join(fields) + "\t"
        (match,) = [row for row in output.splitlines() if row.startswith(key)]
        return match

    roles = ("anon", "authenticated")
    tables = ("navigator_ipscc_encounter_submissions", "navigator_ips_self_assessments", "supervisor_ips_assessments",
              "navigator_create_sessions", "navigator_create_reflections", "profile_images", "account_profile_images",
              "enrollee_case_intakes", "enrollee_route_assignments", "enrollee_timeline_configs",
              "enrollee_route_log_events", "enrollee_regulation_review_settings")
    for role in roles:
        for schema, table in [("atlas", table) for table in tables] + [("storage", "objects")]:
            require("\tok: no known broad direct path" in line(baseline, schema, table, role), f"False positive: {table}")
    require("ok: private bucket flag" in line(baseline, "profile-images"), "Private bucket not recognized")
    require("FAIL: server TLS disabled" in baseline, "Local socket cluster incorrectly marked TLS-ready")
    config_read = "set role authenticated; select config_key from atlas.app_config_documents order by 1;"
    require(cluster.sql(config_read) == "", "Baseline synthetic config unexpectedly visible")
    print("PASS catalog controls: scoped policies, private bucket and intentionally unencrypted local cluster", flush=True)

    cluster.sql(regressions)
    drift = cluster.sql(verify)
    def flagged(schema, table, role, reason):
        result = line(drift, schema, table, role)
        require("\tFAIL:" in result and reason in result, f"Missed drift on {schema}.{table}/{role}: {result}")
    flagged("atlas", "navigator_ipscc_encounter_submissions", "authenticated", "INSERT/new: unconditional")
    for role in roles:
        flagged("atlas", "navigator_ips_self_assessments", role, "DELETE/existing: unconditional")
        flagged("storage", "objects", role, "media bucket/prefix without caller scope")
    flagged("atlas", "navigator_create_sessions", "authenticated", "UPDATE/new: unconditional")
    flagged("atlas", "navigator_create_reflections", "authenticated", "TRUNCATE")
    flagged("atlas", "app_config_documents / global route logs", "authenticated", "sensitive config key without caller scope")
    require("INSERT/new" in line(drift, "atlas", "app_config_documents / other account", "authenticated"),
            "The historical surface/version/key-prefix rule was not recognized")
    require("ok: sample key denied" in line(drift, "atlas", "app_config_documents / global navigator snapshot",
                                            "authenticated"), "Restrictive quarantine failed to override legacy read/write")
    require(cluster.sql(config_read) == "route_logs", "Effective synthetic config read disagrees with catalog")
    flagged("atlas", "supervisor_ips_assessments", "authenticated", "missing relation")
    require("FAIL: public bucket" in line(drift, "profile-images"), "Public bucket not flagged")
    require("1\tf" in drift.splitlines(), "Renamed fixed pilot login escaped the count")
    require("REVIEW: parameters can be included" in line(drift, "this database / authenticated",
                                                        "log_parameter_max_length_on_error"), "Missed log override")
    cluster.sql("delete from storage.buckets where id='profile-images';")
    require("FAIL: required bucket missing" in cluster.sql(verify), "Missing bucket incorrectly passed")
    print("PASS regression fixtures: inherited column grant, PUBLIC delete, implicit check, TRUNCATE, mixed config, "
          "public/missing media, missing table, renamed pilot, role log override", flush=True)


def main():
    if sys.argv[1:] == ["--export-metadata"]:
        # The four files contain only the canonical catalog/settings queries, not account-count queries.
        parts = re.split(r"^-- ([I-L])\) ", PREFLIGHT.read_text(), flags=re.MULTILINE)
        require(parts[1::2] == list("IJKL"), "Preflight metadata section boundaries changed")
        destination = Path(tempfile.mkdtemp(prefix="atlas-catalog-"))
        for label, body in zip(parts[1::2], parts[2::2]):
            (destination / f"{label}.sql").write_text(f"-- {label}) {body}")
        print(destination)
        return
    require(not sys.argv[1:], "Pass no arguments for the local rehearsal or --export-metadata for four read-only queries.")
    if os.getuid() == 0:
        sys.exit("Run the disposable PostgreSQL cluster as an ordinary user.")
    os.umask(0o077)
    with tempfile.TemporaryDirectory(prefix="atlas-evidence-") as tmp:
        directory = Path(tmp)
        with PrivateCluster(directory) as cluster:
            print("Local synthetic rehearsal; PostgreSQL", cluster.sql("show server_version;"), flush=True)
            recovery(cluster, directory)
            catalog(cluster)
    print("PASS disposable cluster, database dump and both file copies removed", flush=True)


if __name__ == "__main__":
    main()
