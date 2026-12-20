#!/usr/bin/env python3
"""Rehearse enrollee case-record access in a disposable, socket-only PostgreSQL cluster."""
import os
import re
import shlex
import shutil
import subprocess
import tempfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "supabase/migrations"
VERIFY = ROOT / "verification"


def migration(name):
    (path,) = MIGRATIONS.glob(f"[0-9]*_{name}.sql")
    return path


def definition(name, pattern):
    (source,) = re.findall(pattern, migration(name).read_text(), re.M | re.S)
    return source


def table(name, relation):
    return definition(name, rf"^create table if not exists atlas\.{relation} \(.*?^\);")


def function(name, signature):
    return definition(name, rf"^create (?:or replace )?function atlas\.{re.escape(signature)}\s*\n.*?^\$\$;")


def binary(name):
    bindir = os.getenv("PG_BINDIR")
    local = Path(bindir) / name if bindir else None
    result = str(local) if local and local.is_file() else shutil.which(name)
    if not result:
        raise SystemExit("Install PostgreSQL 15+ server and psql; set PG_BINDIR if the server is off PATH.")
    return result


def main():
    env = {key: value for key, value in os.environ.items() if not key.startswith("PG")}
    env["PGOPTIONS"] = "-c client_min_messages=warning -c statement_timeout=60s"
    env.setdefault("LC_ALL", "en_US.UTF-8")

    def run(*args, **kwargs):
        return subprocess.run(args, check=True, text=True, env=env, **kwargs)

    with tempfile.TemporaryDirectory(prefix="atlas-case-") as temp:
        db, log = Path(temp) / "data", Path(temp) / "postgres.log"
        run(binary("initdb"), "-D", db, "-U", "postgres", "--no-sync", "--encoding=UTF8", "--locale=C",
            "--auth-local=trust", "--auth-host=reject", stdout=subprocess.DEVNULL)
        try:
            run(binary("pg_ctl"), "-D", db, "-l", log, "-o", f"-c listen_addresses='' -k {shlex.quote(temp)} -p 5432",
                "-w", "start", stdout=subprocess.DEVNULL)
        except subprocess.CalledProcessError:
            print(log.read_text() if log.exists() else "PostgreSQL did not start.")
            raise

        def sql(*args, source=None):
            run(binary("psql"), "-X", "-w", "-qAt", "-h", temp, "-p", "5432", "-U", "postgres", "-d", "postgres",
                "-v", "ON_ERROR_STOP=1", "-1", *args, input=source)

        try:
            sql("-c", "select version()")
            sql("-f", VERIFY / "calendar_local_base.sql")
            setup = ["create table atlas.counties(id uuid primary key); create table atlas.partner_stations(id uuid primary key);"]
            setup += [table("make_app_alive", name) for name in ("enrollees", "enrollments", "navigator_assignments")]
            setup += [table("supervisor_navigator_competency", "supervisor_navigator_assignments"),
                      table("atlas_app_runtime_cutover", "app_config_documents")]
            setup += [table("authorization_foundation", name) for name in ("permissions", "role_permissions", "user_permission_exceptions")]
            setup += [function("tier_followups", "fn_normalize_role_key(raw_role_key text)")]
            setup += [function("personal_calendar", signature) for signature in (
                "fn_person_for_identity(account_id uuid, account_email text)", "fn_current_person_id()",
                "fn_is_system_admin(person_id uuid, role_claim text)", "fn_is_system_admin()")]
            setup += [function("tier_admin_fastpath", "fn_has_permission(target_permission_key text)"),
                      """create function atlas.fn_can_access_enrollment_as_staff(target_enrollment_id uuid)
returns boolean language sql stable security definer set search_path = atlas, public as $$
  select atlas.fn_is_system_admin() or exists (
    select 1 from atlas.navigator_assignments na
    where na.enrollment_id = target_enrollment_id and na.ends_on is null
      and (na.navigator_person_id = atlas.fn_current_person_id()
        or exists (select 1 from atlas.supervisor_navigator_assignments sna
          where sna.navigator_person_id = na.navigator_person_id and sna.ends_on is null
            and sna.supervisor_person_id = atlas.fn_current_person_id()))
  )
$$;""",
                      "grant execute on function atlas.fn_can_access_enrollment_as_staff(uuid) to authenticated;",
                      "create function atlas.fn_can_access_partner_scope(target_partner_id uuid) returns boolean language sql stable as $$ select atlas.fn_is_system_admin() $$;",
                      "grant execute on function atlas.fn_can_access_partner_scope(uuid) to authenticated;",
                      "insert into atlas.roles(role_key,role_name) select k,k from unnest(array['t1','t2','t2b','t3','t3a','t4','t4plus','enrollee']) k on conflict (role_key) do nothing;",
                      migration("phase1_continuity_policy_hardening").read_text().split("alter table atlas.public_referral_intake_events")[0],
                      "grant select,insert,update,delete on atlas.app_config_documents to authenticated;"]
            sql("-f", "-", source="\n".join(setup))
            sql("-f", migration("tier_permissions"))
            sql("-v", "seed_legacy=1", "-f", VERIFY / "privacy_case_records.sql")
            sql("-f", migration("privacy_case_records"))
            sql("-f", VERIFY / "privacy_case_records.sql")
            sql("-f", "-", source="""
do $$
declare
  detail text;
begin
  select string_agg(format('%s %s %s', table_name, grantee, privilege_type), ', ')
    into detail
  from information_schema.role_table_grants
  where table_schema='atlas' and table_name in (
    'enrollee_case_intakes','enrollee_route_assignments','enrollee_timeline_configs',
    'enrollee_route_log_events','enrollee_regulation_review_settings'
  ) and grantee in ('anon','PUBLIC');
  if detail is not null then
    raise exception 'Unexpected table grant: %', detail;
  end if;
  if exists (
    select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='atlas' and c.relname in (
      'enrollee_case_intakes','enrollee_route_assignments','enrollee_timeline_configs',
      'enrollee_route_log_events','enrollee_regulation_review_settings'
    ) and not c.relrowsecurity
  ) then
    raise exception 'Case record tables must keep row security enabled';
  end if;
end $$;
""")
            print("PASS: scoped case records, quarantined mixed documents and synthetic allow/deny checks")
        finally:
            run(binary("pg_ctl"), "-D", db, "-m", "immediate", "-w", "stop", stdout=subprocess.DEVNULL)


if __name__ == "__main__":
    main()
