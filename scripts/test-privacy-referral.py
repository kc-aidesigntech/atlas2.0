#!/usr/bin/env python3
"""Exercise the actual referral migration with synthetic identities on a private Unix socket."""
import concurrent.futures
import hashlib
import json
import os
from pathlib import Path
import shlex
import subprocess
import tempfile
import uuid

ROOT = Path(__file__).resolve().parents[1]
ONE = "20000000-0000-4000-8000-000000000001"
TWO = "20000000-0000-4000-8000-000000000002"


def quote(value):
    return "'" + value.replace("'", "''") + "'"


def scenarios(sql):
    def run(query, role="postgres", account="", keys="", admin=False, email="", denied=False):
        prefix = (f"set role {role}; set fixture.uid={quote(account)}; set fixture.keys={quote(keys)}; "
                  f"set fixture.admin={quote('yes' if admin else 'no')}; set fixture.email={quote(email)}; ")
        return sql(prefix + query, denied)

    def card(name, inquiry=False):
        return {"id": f"pickup-{'inquiry' if inquiry else 'referral'}-{uuid.uuid4()}", "fullName": name,
                "status": "available", "zCodeTags": [], "coverageName": "uninsured", "insuranceNumber": "",
                "backgroundNotes": "Synthetic example only", "referrerMessage": "Public partner inquiry in free text",
                "claimedAtIso": None, "claimedByNavigatorName": None}

    def send(record, kind="referral", **kwargs):
        return run(f"select atlas.fn_submit_public_referral({quote(kind)}, {quote(json.dumps(record))}::jsonb)",
                   **{"role": "anon", **kwargs})

    a = card("Synthetic referral")
    receipt = quote(a["id"])
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        assert list(pool.map(lambda _: send(a), range(10))) == ["t"] * 10
    assert run(f"select count(*) from atlas.public_referral_intake_events where external_record_id={receipt}") == "1"
    assert run(f"select count(*) from atlas.leads where intake_record_id={receipt}") == "1"
    assert send({**a, "fullName": "Synthetic changed"}, denied=True) == "22023"
    assert send(a, role="authenticated", account=ONE, denied=True) == "22023"
    inquiry = card("Synthetic inquiry", True)
    assert send(inquiry, "partner_inquiry") == "t"
    assert run(f"select count(*) from atlas.leads where intake_record_id={quote(inquiry['id'])}") == "0"
    print("PASS concurrent retries, payload/identity conflict, explicit inquiry classification")

    rejected = card("Synthetic failure")
    run("alter table atlas.leads add constraint synthetic_failure check (display_name <> 'Synthetic failure')")
    assert send(rejected, denied=True) == "23514"
    assert run(f"select count(*) from atlas.public_referral_intake_events where external_record_id={quote(rejected['id'])}") == "0"
    run("alter table atlas.leads drop constraint synthetic_failure")
    assert send(rejected) == "t"
    assert run("select count(*) from atlas.leads where intake_record_id='pickup-referral-old'") == "1"
    print("PASS failed lead rolls back intake; retry and old event-only backfill")

    lead = quote(run(f"select id from atlas.leads where intake_record_id={receipt}"))
    staff = {"role": "authenticated", "account": ONE, "keys": "leads.engage,pickup.claim,referral.submit"}
    other = {**staff, "account": TWO}
    for query in ["select * from atlas.leads", "select * from atlas.public_referral_intake_events",
                  "select * from atlas.fn_referral_pickup_cards()", "select * from atlas.fn_lead_pickup_cards()",
                  "select atlas.fn_intake_lead('{}')", "select atlas.fn_confirm_legacy_referral('test','test')"]:
        assert run(query, role="anon", denied=True) == "42501"
    assert run("select * from atlas.public_referral_intake_events", **staff, denied=True) == "42501"
    assert run("select count(*) from atlas.fn_lead_pickup_cards()", role="authenticated", account=ONE) == "0"
    assert run("select count(*) from atlas.fn_lead_pickup_cards()", **{**staff, "account": str(uuid.uuid4()),
               "email": "one@example.invalid"}) == "0"
    assert run("select count(*) from atlas.leads", **staff) == "0"
    assert json.loads(run(f"select to_json(c) from atlas.fn_lead_pickup_cards() c where id={lead}", **staff)).keys() == {
        "id", "display_name", "stage", "updated_at"}
    assert json.loads(run(f"select to_json(c) from atlas.fn_referral_pickup_cards() c where record_id={receipt}", **staff)).keys() == {
        "record_id", "display_name", "organization", "submitted_at", "status"}
    own = card("Synthetic submitted")
    assert send(own, **staff) == "t"
    list_own = f"select count(*) from atlas.fn_referral_pickup_cards() where record_id={quote(own['id'])}"
    assert run(list_own, **{**staff, "keys": "referral.submit"}) == "1"
    assert run(list_own, **{**other, "keys": "referral.submit"}) == "0"
    print("PASS anonymous/raw reads denied, unbound identity denied, minimal cards, own receipt scope")

    command = f"select atlas.fn_set_referral_pickup_status({receipt},'claimed')"
    assert run(command, **staff) == "t"
    assert run(command, **staff) == "t"
    assert run(f"select notes from atlas.leads where id={lead}", **staff).startswith("Synthetic example")
    assert run(f"select count(*) from atlas.leads where id={lead}", **other) == "0"
    assert run(f"select count(*) from atlas.fn_my_wallet_leads() where id={lead}", **staff) == "1"
    assert run(f"select count(*) from atlas.fn_my_wallet_leads() where id={lead}", **other) == "0"
    assert run(f"select count(*) from atlas.fn_my_wallet_leads() where id={lead}", **{**staff, "keys": ""}) == "0"
    assert run(command, **other, denied=True) == "42501"
    assert run(f"select atlas.fn_claim_lead({lead})", **other, denied=True) == "42501"
    assert run(f"select atlas.fn_upsert_lead(jsonb_build_object('id',{lead},'notes','not owned'))", **other, denied=True) == "42501"
    assert run(f"select atlas.fn_admit_lead({lead})", **other, denied=True) == "42501"
    assert send(a) == "t"  # A delayed anonymous acknowledgement must not reopen an owned lead.
    person = run(f"select atlas.fn_admit_lead({lead})", **staff)
    assert run(f"select atlas.fn_admit_lead({lead})", **staff) == person
    assert run("select count(*) from atlas.enrollments") == "1"
    print("PASS stable owner, same-name non-owner denied, permission revocation, admission and late retry")

    old = {"id": "pickup-referral-old", "status": "available", "fullName": "Synthetic Legacy", "zCodeTags": []}
    digest = hashlib.sha256(json.dumps(old, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    confirm = f"select atlas.fn_confirm_legacy_referral('pickup-referral-old',{quote(digest)})"
    assert run(confirm, **staff, denied=True) == "42501"
    assert run(confirm, **staff, admin=True) == "t"
    assert run(confirm.replace(digest, "0" * 64), **staff, admin=True) == "f"
    run("delete from atlas.leads where intake_record_id='pickup-referral-old'")
    assert run(confirm, **staff, admin=True) == "f"
    print("PASS exact legacy proof requires coordinator, matching payload and durable lead")
    restored = {**old, "id": "pickup-referral-recovered"}
    def restore(record, **kwargs):
        return run(f"select atlas_referral_private.restore_verified_device_referral({quote(json.dumps(record))}::jsonb)", **kwargs)
    assert restore(restored, **staff, admin=True, denied=True) == "42501"
    restore(restored)
    restore(restored)
    assert run("select count(*) from atlas.leads where intake_record_id='pickup-referral-recovered'") == "1"
    assert run("select submitted_by_account_id is null and referrer_person_id is null from atlas.public_referral_intake_events "
               "where external_record_id='pickup-referral-recovered'") == "t"
    assert restore({**restored, "fullName": "Different"}, denied=True) == "22023"
    assert restore({**restored, "status": "claimed"}, denied=True) == "22023"
    print("PASS verified device-only repair is owner-only, idempotent and never adopts the recovery account")


def main():
    env = {k: v for k, v in os.environ.items() if not k.startswith("PG")}
    env["PGOPTIONS"] = "-c client_min_messages=warning -c statement_timeout=20s"
    if os.getenv("PG_BINDIR"):
        env["PATH"] = os.environ["PG_BINDIR"] + os.pathsep + env["PATH"]
    with tempfile.TemporaryDirectory(prefix="atlas-ref-") as directory:
        data = Path(directory) / "db"
        def cmd(*args, **kwargs):
            return subprocess.run(args, env=env, text=True, **kwargs)
        cmd("initdb", "-D", data, "-U", "postgres", "--no-sync", "--encoding=UTF8", "--locale=C",
            "--auth-local=trust", "--auth-host=reject", check=True, stdout=subprocess.DEVNULL)
        cmd("pg_ctl", "-D", data, "-l", Path(directory) / "log", "-o",
            f"-c listen_addresses='' -k {shlex.quote(directory)}", "-w", "start", check=True, stdout=subprocess.DEVNULL)
        try:
            psql = ["psql", "-XwqAt", "-h", directory, "-d", "postgres", "-U", "postgres", "-v", "ON_ERROR_STOP=1",
                    "-v", "VERBOSITY=verbose"]
            migration, = (ROOT / "supabase/migrations").glob("*_privacy_referral_intake.sql")
            for path in [ROOT / "verification/privacy_referral_fixture.sql", migration]:
                cmd(*psql, "-1", "-f", path, check=True, stdout=subprocess.DEVNULL)
            def sql(query, denied=False):
                result = cmd(*psql, "-c", query, capture_output=True)
                if denied:
                    assert result.returncode and "ERROR:" in result.stderr, result
                    return result.stderr.split("ERROR:", 1)[1].split()[0].rstrip(":")
                assert result.returncode == 0, result.stderr
                return result.stdout.strip()
            scenarios(sql)
        finally:
            cmd("pg_ctl", "-D", data, "-m", "immediate", "-w", "stop", check=True, stdout=subprocess.DEVNULL)


if __name__ == "__main__":
    main()
