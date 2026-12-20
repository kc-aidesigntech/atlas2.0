"""Verify the processor permission migration in a disposable PostgreSQL database."""
import os
import runpy
import shutil
import subprocess
import tempfile
import time
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PrivateCluster = runpy.run_path(str(ROOT / "scripts/test-commission-evidence.py"))["PrivateCluster"]
MIGRATIONS = ROOT / "supabase/migrations"
OWNER = "01100000-0000-4000-8000-000000000001"
OTHER = "01100000-0000-4000-8000-000000000002"
UNBOUND = "01100000-0000-4000-8000-000000000003"
LEAD = "01200000-0000-4000-8000-000000000001"
ENROLLMENT = "01300000-0000-4000-8000-000000000001"
ENROLLEE = "01400000-0000-4000-8000-000000000001"


def verify(db):
    db.sql(f"""
      create role anon; create role authenticated;
      create schema atlas; create schema auth; grant usage on schema atlas to anon,authenticated;
      create function auth.uid() returns uuid language sql as $$
        select nullif(current_setting('fixture.uid',true),'')::uuid $$;
      create table atlas.people(id uuid primary key, external_ref text, status text);
      insert into atlas.people values ('{OWNER}','{OWNER}','active'), ('{OTHER}','{OTHER}','active');
      create function atlas.fn_current_person_id() returns uuid language sql as $$
        select coalesce(nullif(current_setting('fixture.person',true),'')::uuid,auth.uid()) $$;
      create function atlas.fn_is_system_admin() returns boolean language sql as $$
        select coalesce(current_setting('fixture.admin',true),'off')='on' $$;
      create table atlas.permissions(id uuid default gen_random_uuid(), permission_key text unique, description text);
      create table atlas.role_permissions(role_id uuid, permission_id uuid);
      create table atlas.people_role_assignments(person_id uuid, role_id uuid, starts_on date, ends_on date);
      create table atlas.user_permission_exceptions(person_id uuid,permission_id uuid,effect text,starts_at timestamptz,ends_at timestamptz);
      create table atlas.leads(id uuid,person_id uuid,owner_person_id uuid,stage text,intake_record_id text);
      create table atlas.public_referral_intake_events(external_record_id text,event_type text,source text,payload jsonb);
      create table atlas.enrollees(id uuid,person_id uuid);
      create table atlas.enrollments(id uuid,enrollee_id uuid,status text,created_at timestamptz);
      create table atlas.enrollee_z_codes(enrollment_id uuid,source text);
      create table atlas.navigator_assignments(enrollment_id uuid,navigator_person_id uuid,ends_on date);
      create table atlas.supervisor_navigator_assignments(supervisor_person_id uuid,navigator_person_id uuid,ends_on date);
      insert into atlas.enrollees values ('{ENROLLEE}','{ENROLLEE}');
      insert into atlas.enrollments values ('{ENROLLMENT}','{ENROLLEE}','active',now());
      insert into atlas.leads values ('{LEAD}','{ENROLLEE}','{OWNER}','referred','fixture-receipt');
      insert into atlas.navigator_assignments values ('{ENROLLMENT}','{OWNER}',null);
      insert into atlas.public_referral_intake_events values ('fixture-receipt','referral','public_landing',
        '{{"fullName":"not for the processor","email":"unused@example.invalid","zCodeTags":[],"backgroundNotes":"fixture",
          "referrerMessage":"submitted by fixture | situation categories: Food, Housing | new partner contact: withheld | insurance number: withheld"}}');
      insert into atlas.permissions(permission_key) values ('pickup.claim');
    """)
    canonical = (MIGRATIONS / "20261104190100_tier_admin_fastpath.sql").read_text()
    for name, end in [("fn_has_permission", "\n$$;"), ("fn_can_access_enrollment_as_staff", "\n$function$;")]:
        begin = canonical.index(f"create or replace function atlas.{name}(")
        db.sql(canonical[begin:canonical.index(end, begin) + len(end)])
    migration, = MIGRATIONS.glob("*_processor_permissions.sql")
    db.sql(migration.read_text())
    db.sql(migration.read_text())

    def as_caller(query, actor=OWNER, person="", admin=False):
        return db.sql(f"set role authenticated;set fixture.uid='{actor}';set fixture.person='{person}';"
                      f"set fixture.admin='{'on' if admin else 'off'}';{query}")

    def permission(key):
        return f"select atlas.fn_can_use_processor('{key}')"

    def exception(actor, key, effect):
        db.sql(f"""insert into atlas.user_permission_exceptions
          select '{actor}',id,'{effect}',now(),null from atlas.permissions where permission_key='{key}'""")

    assert db.sql("select count(*) from atlas.role_permissions") == "0"
    assert db.sql("select count(*) from atlas.permissions where permission_key in ('alayacare.read','scribe.process')") == "2"
    assert db.sql("select has_function_privilege('anon','atlas.fn_admitted_referral_inference(uuid)','execute')") == "f"
    assert db.sql("select has_function_privilege('anon','atlas.fn_can_use_processor(text)','execute')") == "f"
    assert as_caller(permission("scribe.process")) == "f"
    exception(OWNER, "scribe.process", "allow")
    assert as_caller(permission("scribe.process")) == "t"
    assert as_caller(permission("scribe.process"), OTHER) == "f"
    assert as_caller(permission("scribe.process"), UNBOUND, OWNER, True) == "f"
    assert as_caller(permission("alayacare.read"), OWNER, admin=True) == "t"
    assert as_caller(permission("unknown"), OWNER, admin=True) == "f"
    exception(OWNER, "scribe.process", "deny")
    assert as_caller(permission("scribe.process")) == "f"
    db.sql(f"update atlas.people set status='inactive' where id='{OWNER}'")
    assert as_caller(permission("alayacare.read"), OWNER, admin=True) == "f"
    db.sql(f"update atlas.people set status='active' where id='{OWNER}'")

    source = f"select background_notes || '/' || array_to_string(situation_categories,',') from atlas.fn_admitted_referral_inference('{LEAD}')"
    assert as_caller(source) == ""
    exception(OWNER, "pickup.claim", "allow")
    exception(OTHER, "pickup.claim", "allow")
    assert as_caller(source) == "fixture/Food,Housing"
    assert as_caller(source, OTHER) == ""
    assert as_caller(source, UNBOUND, OWNER, True) == ""
    db.sql("update atlas.leads set stage='contacted'")
    assert as_caller(source) == ""
    db.sql("update atlas.leads set stage='referred';update atlas.navigator_assignments set ends_on=current_date-1")
    assert as_caller(source) == ""
    db.sql("update atlas.navigator_assignments set ends_on=null;update atlas.public_referral_intake_events "
           "set payload=jsonb_set(payload,'{zCodeTags}','[\"Transportation\"]'::jsonb)")
    assert as_caller(source) == "fixture/Transportation"
    db.sql(f"insert into atlas.enrollee_z_codes values ('{ENROLLMENT}','atlas_referral_local')")
    assert as_caller(source) == ""


class DockerCluster:
    def __init__(self):
        self.name = f"atlas-processor-db-{uuid.uuid4().hex[:12]}"

    def sql(self, source, db="postgres"):
        result = subprocess.run(
            ["docker", "exec", "-i", self.name, "psql", "-U", "postgres", "-d", db, "-XqAt", "-F", "\t",
             "-v", "ON_ERROR_STOP=1", "-f", "-"],
            input=source, text=True, capture_output=True, check=False,
        )
        if result.returncode:
            raise RuntimeError(result.stderr.strip() or result.stdout.strip())
        return result.stdout.strip()

    def __enter__(self):
        subprocess.run(["docker", "rm", "-f", self.name], capture_output=True, check=False)
        started = subprocess.run(
            ["docker", "run", "-d", "--name", self.name, "--network", "none",
             "-e", "POSTGRES_HOST_AUTH_METHOD=trust", "postgres:17-bookworm"],
            capture_output=True, text=True, check=False,
        )
        if started.returncode:
            raise RuntimeError(started.stderr.strip() or "Could not start disposable Docker PostgreSQL.")
        for _ in range(40):
            ready = subprocess.run(["docker", "exec", self.name, "pg_isready", "-U", "postgres"],
                                   capture_output=True, check=False)
            if ready.returncode == 0:
                return self
            time.sleep(0.5)
        logs = subprocess.run(["docker", "logs", self.name], capture_output=True, text=True, check=False)
        self.__exit__(None, None, None)
        raise RuntimeError(logs.stdout + logs.stderr)

    def __exit__(self, *exc):
        subprocess.run(["docker", "rm", "-f", self.name], capture_output=True, check=False)


if __name__ == "__main__":
    bindir = os.environ.get("PG_BINDIR")
    host_postgres = (Path(bindir) / "postgres").is_file() if bindir else bool(shutil.which("postgres"))
    if host_postgres:
        with tempfile.TemporaryDirectory(prefix="atlas-processors-") as work, PrivateCluster(Path(work)) as cluster:
            verify(cluster)
    elif shutil.which("docker"):
        # Host postgres is absent, so the same checks run in a network-isolated container.
        with DockerCluster() as cluster:
            verify(cluster)
    else:
        raise SystemExit("Install the PostgreSQL server, or Docker with a local postgres image, to run these checks.")
    print("Processor database checks passed: migration replay, bound identity, grants, deny, ownership, assignment, legacy input and retry.")
