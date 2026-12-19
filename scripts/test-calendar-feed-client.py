# /// script
# requires-python = ">=3.10"
# dependencies = ["khal==0.13.0", "vdirsyncer==0.20.0"]
# ///
"""Import and refresh synthetic Atlas shifts using disposable local calendar clients."""
import json
import os
import ssl
import subprocess
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SLOT = "ca1e0000-0000-4000-8000-000000000022"
RESPITE = dict(id=SLOT, kind="respite", sequence=0, revised_at="2027-03-01T10:00:00Z",
               starts_at="2027-03-14T01:30:00-08:00", ends_at="2027-03-14T03:30:00-07:00")
WARMLINE = dict(RESPITE, id="ca1e0000-0000-4000-8000-000000000023", kind="warmline",
                starts_at="2027-03-14T11:00:00-07:00", ends_at="2027-03-14T12:00:00-07:00")


def verify(root):
    env = {"HOME": str(root), "PATH": os.environ["PATH"], "TZ": "America/Los_Angeles",
           "LANG": "en_US.UTF-8", "NO_PROXY": "127.0.0.1"}

    def run(*command, data=None):
        result = subprocess.run(command, input=data, capture_output=True, env=env, cwd=ROOT, timeout=30)
        if result.returncode:
            raise RuntimeError(f"{command[0]} failed: {result.stderr.decode()}")
        return result.stdout

    def render(events):
        return run("node", "--experimental-strip-types", "--input-type=module", "-e",
                   "import {readFileSync} from 'node:fs';"
                   "import {renderCalendar} from './supabase/functions/_shared/calendarFeed.ts';"
                   "process.stdout.write(renderCalendar(JSON.parse(readFileSync(0,'utf8'))));",
                   data=json.dumps(events).encode())

    original = render([RESPITE, WARMLINE])
    revised = render([dict(RESPITE, ends_at="2027-03-14T04:30:00-07:00", sequence=1,
                           revised_at="2027-03-02T10:00:00Z")])
    for folder in ["snapshot", "subscribed"]:
        (root / folder).mkdir()
    (root / "khal.conf").write_text(f"""[calendars]
[[snapshot]]
path = {root}/snapshot
[[subscribed]]
path = {root}/subscribed
readonly = True
[sqlite]
path = {root}/khal.db
[locale]
local_timezone = America/Los_Angeles
default_timezone = America/Los_Angeles
dateformat = %Y-%m-%d
longdateformat = %Y-%m-%d
timeformat = %H:%M
""")
    khal = ("khal", "-c", root / "khal.conf")

    def events(store):
        return json.loads(run(*khal, "list", "-a", store, "--json", "title", "--json", "uid",
                              "--json", "start-time", "--json", "end-time", "2027-03-14", "1d"))

    def display(rows):
        return [(r["title"], r["start-time"], r["end-time"]) for r in rows]

    snapshot = root / "download.ics"
    snapshot.write_bytes(original)
    run(*khal, "import", "--batch", "-a", "snapshot", snapshot)
    imported = events("snapshot")
    initial = [("Respite shift", "01:30", "03:30"), ("Warm-line shift", "11:00", "12:00")]
    assert display(imported) == initial, imported
    assert imported[0]["uid"] == f"{SLOT}@shifts.atlas", imported
    print("PASS khal snapshot: original identifier; Respite 01:30–03:30, Warm-line 11:00–12:00 (Los Angeles)")

    class Fixture(BaseHTTPRequestHandler):
        payload = original
        reads = 0

        def do_GET(self):
            if self.path != "/shifts.ics":
                self.send_error(404)
                return
            type(self).reads += 1
            self.send_response(200)
            self.send_header("Content-Type", "text/calendar; charset=utf-8")
            self.send_header("Content-Length", str(len(self.payload)))
            self.end_headers()
            self.wfile.write(self.payload)

        def log_message(self, *_):
            pass

    cert, key = root / "fixture.pem", root / "fixture.key"
    run("openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
        "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1",
        "-keyout", key, "-out", cert)
    transport = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    transport.load_cert_chain(cert, key)
    with HTTPServer(("127.0.0.1", 0), Fixture) as server:
        server.socket = transport.wrap_socket(server.socket, server_side=True)
        worker = threading.Thread(target=server.serve_forever)
        worker.start()
        try:
            (root / "sync.conf").write_text(f"""[general]
status_path = "{root}/sync-state"
[pair work]
a = "feed"
b = "local"
collections = null
[storage feed]
type = "http"
url = "https://127.0.0.1:{server.server_port}/shifts.ics"
verify = "{cert}"
[storage local]
type = "filesystem"
path = "{root}/subscribed"
fileext = ".ics"
""")
            syncer = ("vdirsyncer", "-c", root / "sync.conf")
            run(*syncer, "discover", "work")
            run(*syncer, "sync", "work")
            assert display(events("subscribed")) == initial
            prior_reads = Fixture.reads
            Fixture.payload = revised
            run(*syncer, "sync", "work")
            refreshed = events("subscribed")
            assert Fixture.reads > prior_reads and display(refreshed) == [("Respite shift", "01:30", "04:30")], refreshed
            assert events("snapshot") == imported
            print("PASS vdirsyncer refresh: one Respite 01:30–04:30, no Warm-line, snapshot unchanged")
        finally:
            server.shutdown()
            worker.join()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="atlas-calendar-client-") as directory:
        verify(Path(directory))
