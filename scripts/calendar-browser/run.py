"""Build and exercise the real calendar notebook without starting a web server."""
import argparse
import json
import mimetypes
import os
import subprocess
import sys
import tempfile
import traceback
from pathlib import Path
from urllib.parse import unquote, urlsplit

from playwright.sync_api import sync_playwright

sys.dont_write_bytecode = True
from AvailabilityEditing import CASES as EDITING
from walkthrough import CASES as WALKTHROUGHS

CASES = {**WALKTHROUGHS, **EDITING}
ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / ".tmp/calendar-browser"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cases", nargs="*", help="Run selected cases: " + ", ".join(CASES))
    args = parser.parse_args()
    cases = args.cases or list(CASES)
    if any(name not in CASES for name in cases):
        parser.error("Choose from: " + ", ".join(CASES))
    OUT.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(prefix="build-", dir=OUT) as directory:
        return exercise(cases, Path(directory))


def exercise(cases, dist):
    subprocess.run(["node", "scripts/calendar-browser/build.mjs", dist.name], cwd=ROOT, check=True)
    results = []
    with sync_playwright() as pw:
        channel = os.environ.get("BROWSER_CHANNEL", "chrome")
        browser = pw.chromium.launch(channel=channel or None, args=[
            "--disable-background-networking", "--disable-component-update",
            "--host-resolver-rules=MAP * ~NOTFOUND",
        ])
        version = browser.version
        print("Chromium", version, flush=True)
        for name in cases:
            width, height, viewer, test = CASES[name]
            for suffix in ("-failure.png", "-failure.txt"):
                (OUT / (name + suffix)).unlink(missing_ok=True)
            if name == "timeline":
                (OUT / "seven-day-timeline.png").unlink(missing_ok=True)
            ctx = browser.new_context(viewport={"width": width, "height": height}, locale="en-US",
                                      timezone_id="UTC", service_workers="block", offline=True,
                                      is_mobile=width < 600, has_touch=width < 600)
            errors = []

            def serve(route):
                url = urlsplit(route.request.url)
                target = (dist / (unquote(url.path).lstrip("/") or "index.html")).resolve()
                if (url.scheme, url.netloc) != ("https", "127.0.0.1") or dist not in target.parents or not target.is_file():
                    errors.append("Unexpected request: " + route.request.url)
                    route.abort()
                    return
                route.fulfill(path=target, content_type=mimetypes.guess_type(str(target))[0])

            ctx.route("**/*", serve)
            page = ctx.new_page()
            page.set_default_timeout(4000)
            page.on("pageerror", lambda e: errors.append("Browser exception: " + (e.stack or str(e))))
            page.clock.set_fixed_time("2026-12-13T07:00:00Z")
            try:
                page.goto("https://127.0.0.1/?viewer=" + viewer)
                test(page, OUT)
            except Exception:
                errors.append(traceback.format_exc())
            try:
                errors.extend(page.evaluate("window.calendarFixture?.errors ?? ['Fixture not mounted']"))
                if errors:
                    page.screenshot(path=OUT / (name + "-failure.png"), animations="disabled")
                    (OUT / (name + "-failure.txt")).write_text(page.locator("body").aria_snapshot())
            except Exception:
                errors.append("Could not capture page diagnostics:\n" + traceback.format_exc())
            finally:
                ctx.close()
            print("FAIL" if errors else "PASS", name, *errors, sep="\n", flush=True)
            results.append({"case": name, "errors": errors})
        browser.close()
    filename = "result" if cases == list(CASES) else "result-" + "-".join(cases)
    (OUT / (filename + ".json")).write_text(json.dumps({"chromium": version, "results": results}, indent=2))
    return int(any(r["errors"] for r in results))


if __name__ == "__main__":
    sys.exit(main())
