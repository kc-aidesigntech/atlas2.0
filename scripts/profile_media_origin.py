"""Disposable Supabase Storage origin for the profile media regression suite."""
import base64
import hmac
import json
import secrets
import subprocess
import time
import urllib.error
import urllib.request
import uuid

STORAGE = "supabase/storage-api:v1.112.20"
DATABASE = "postgres:17.9-alpine"
PIXEL = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j/psAAAAASUVORK5CYII=")


def fixture_id(n):
    return f"00000000-0000-4000-8000-{n:012d}"


def fixture_token(secret, role, n=None):
    # These tokens are signed by the test issuer for this new container only.
    def encoded(value):
        return base64.urlsafe_b64encode(value).rstrip(b"=")
    claims = {"role": role, "exp": int(time.time()) + 600}
    if n:
        claims["sub"] = fixture_id(n)
    message = encoded(b'{"alg":"HS256","typ":"JWT"}') + b"." + encoded(json.dumps(claims).encode())
    return (message + b"." + encoded(hmac.digest(secret.encode(), message, "sha256"))).decode()


def run_storage_origin(verify, migration, install_identity, install_historical_profiles):
    name = "atlas-photo-" + uuid.uuid4().hex[:12]
    database, storage = name + "-db", name + "-storage"
    password, secret = secrets.token_hex(24), secrets.token_hex(32)
    tokens = {n: fixture_token(secret, "authenticated", n) for n in (1, 2, 3, 4, 5)}
    docker = lambda *args, **kw: subprocess.run(["docker", *args], text=True, capture_output=True, **kw)

    def sql(path=None, source=None):
        result = docker("exec", "-i", database, "psql", "-XwqAt", "-U", "postgres", "-d", "postgres", "-1",
                        "-v", "ON_ERROR_STOP=1", "-v", "live_storage=1", "-f", "-",
                        input=path.read_text() if path else source)
        if result.returncode:
            raise RuntimeError(result.stderr)

    def ready(check, label):
        until = time.monotonic() + 30
        while time.monotonic() < until:
            if check():
                return
            time.sleep(0.25)
        raise RuntimeError(label + " did not become ready")

    # The database stays off every published port; Storage binds only 127.0.0.1.
    # Internal networks on Docker Desktop cannot publish that loopback port.
    docker("network", "create", name, check=True)
    try:
        docker("run", "-d", "--name", database, "--network", name, "--network-alias", "db",
               "-e", "POSTGRES_PASSWORD=" + password, DATABASE, check=True)
        ready(lambda: docker("exec", database, "pg_isready", "-h", "127.0.0.1", "-U", "postgres").returncode == 0, "database")
        sql(verify / "calendar_local_base.sql")
        sql(verify / "profile-media-fixture.sql")
        install_identity(sql)
        env = {
            "DATABASE_URL": f"postgresql://postgres:{password}@db:5432/postgres",
            "AUTH_JWT_SECRET": secret, "ANON_KEY": fixture_token(secret, "anon"), "SERVICE_KEY": fixture_token(secret, "service_role"),
            "TENANT_ID": "atlas-fixture", "DB_SUPER_USER": "postgres", "DB_INSTALL_ROLES": "true",
            "STORAGE_BACKEND": "file", "STORAGE_FILE_BACKEND_PATH": "/tmp/fixture-media",
            "STORAGE_S3_BUCKET": "fixture-files", "SERVER_REGION": "local", "WEBHOOKS_ENABLED": "false",
            "OTEL_METRICS_ENABLED": "false",
        }
        docker("run", "-d", "--name", storage, "--network", name, "-p", "127.0.0.1::5000",
               *(arg for item in env.items() for arg in ("-e", "=".join(item))), STORAGE, check=True)
        published = ""

        def storage_port():
            nonlocal published
            mapped = docker("port", storage, "5000/tcp")
            published = mapped.stdout.strip().removeprefix("127.0.0.1:")
            return mapped.returncode == 0 and published.isdigit()

        try:
            ready(storage_port, "Storage port")
        except RuntimeError:
            error = docker("logs", "--tail", "40", storage)
            state = docker("inspect", "-f", "{{.State.Status}} {{.State.ExitCode}} {{.State.Error}}", storage)
            diagnostic = (state.stdout + error.stderr + error.stdout).replace(password, "[fixture]").replace(secret, "[fixture]")
            raise RuntimeError(diagnostic or "Storage did not publish a loopback port")
        origin = f"http://127.0.0.1:{int(published)}"
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

        def request(path, actor=None, body=None, json_body=None):
            headers = {"Authorization": "Bearer " + tokens[actor]} if actor else {}
            if json_body is not None:
                body = json.dumps(json_body).encode()
            if body is not None:
                headers["Content-Type"] = "application/json" if json_body is not None else "image/png"
            req = urllib.request.Request(origin + path, headers=headers, data=body)
            try:
                with opener.open(req, timeout=3) as response:
                    return response.status, response.read()
            except urllib.error.HTTPError as error:
                return error.code, error.read()
            except (urllib.error.URLError, ConnectionError):
                return 0, b""

        try:
            ready(lambda: request("/status")[0] == 200, "Storage")
        except RuntimeError as err:
            error = docker("logs", "--tail", "12", storage)
            diagnostic = (error.stderr + error.stdout).replace(password, "[fixture]").replace(secret, "[fixture]")
            raise RuntimeError(diagnostic) from err
        install_historical_profiles(sql)
        bucket = "/profile-images/"
        enrollee = "enrollees/" + fixture_id(51) + "/legacy.png"
        account = "accounts/" + fixture_id(5) + "/legacy.png"
        old = "/object/public" + bucket
        private = "/object" + bucket
        for key, writer in ((enrollee, 2), (account, 5)):
            assert request(private + key, writer, PIXEL)[0] == 200, "historical upload"
            assert request(old + key) == (200, PIXEL), "the old signed-out address really served the fixture"
        sql(source=f"""update atlas.enrollees set avatar_url='/storage/v1/object/public{bucket}{enrollee}' where id=fixture_id(51);
          insert into atlas.app_config_documents(config_key,payload) values('account_settings:'||fixture_id(5),
            jsonb_build_object('avatarUrl','/storage/v1/object/public{bucket}{account}'));""")
        sql(migration("privacy_profile_media"))
        for key, allowed, denied in ((enrollee, (1, 2, 3), (4, 5)), (account, (5,), (1, 2, 3, 4))):
            status, body = request(old + key)
            assert 400 <= status < 500 and body != PIXEL, "previously served public address must deny"
            for actor in allowed:
                assert request(private + key, actor) == (200, PIXEL), "authorized bytes differ"
            for actor in denied:
                status, body = request(private + key, actor)
                assert 400 <= status < 500 and body != PIXEL, "unrelated download must deny"
                status, body = request("/object/list/profile-images", actor, json_body={"prefix": key.rsplit("/", 1)[0]})
                assert status == 200 and json.loads(body) == [], "unrelated listing must be empty"
            new = key.rsplit("/", 1)[0] + "/" + str(uuid.uuid4()) + ".png"
            assert request(private + new, allowed[-1], PIXEL)[0] == 200, "scoped opaque upload"
            status, _ = request(private + new.replace(".png", "1.png"), denied[-1], PIXEL)
            assert 400 <= status < 500, "unrelated upload must deny"
        print(f"PASS: {STORAGE}, exact pre-cutover public addresses 200 → denied; real bytes retained")
        print("PASS: authorized and denied Storage downloads, listings and uploads in both namespaces")
    finally:
        docker("rm", "-fv", storage, database)
        docker("network", "rm", name)
