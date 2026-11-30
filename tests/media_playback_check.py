"""Play generated MP4 in Chromium and preserve the same historical interval after closure."""

import json, hashlib
from datetime import datetime
from pathlib import Path
import httpx
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
token = json.loads((root / "runtime/local-secrets.json").read_text())["token"]
api = httpx.Client(
    base_url="http://127.0.0.1:4311",
    headers={"Authorization": "Bearer " + token},
    timeout=240,
)
rows = api.get("/api/v1/admin/reports").json()["reports"]
report = next(r for r in rows if r.get("review") and r["review"].get("closed_at"))
detail = api.get("/api/v1/admin/reports/" + report["report_id"]).json()
camera = next(c for c in detail["analysis"]["cameras"] if c.get("focus"))
response = api.post(
    "/api/v1/admin/reports/" + report["report_id"] + "/preserve",
    json={
        "camera_id": camera["camera_id"],
        "start": camera["window"]["start"],
        "duration": camera["window"]["duration"],
    },
)
response.raise_for_status()
clip = response.json()
assert (
    datetime.fromisoformat(clip["start"].replace("Z", "+00:00"))
    == datetime.fromisoformat(camera["window"]["start"].replace("Z", "+00:00"))
    and clip["duration_matches_request"]
)
body = api.get(clip["download_path"])
body.raise_for_status()
assert hashlib.sha256(body.content).hexdigest() == clip["sha256"]
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page(viewport={"width": 1366, "height": 768})
    page.goto(
        "http://127.0.0.1:4310/admin?report=" + report["report_id"],
        wait_until="networkidle",
    )
    page.get_by_role("tab", name="분석·보관", exact=True).click()
    page.get_by_role("button", name="재생", exact=True).first.click(timeout=30000)
    video = page.locator("dialog video")
    video.wait_for()
    video.evaluate("(v)=>{v.muted=true;return v.play()}")
    page.wait_for_function('document.querySelector("dialog video")?.currentTime > .25')
    assert video.evaluate("(v)=>v.videoWidth") > 0
    page.screenshot(path=str(root / "output/actual-mp4-playback.png"))
    browser.close()
print("PASS: historical preservation, hash and actual browser MP4 playback")
