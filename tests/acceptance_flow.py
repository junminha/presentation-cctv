"""End-to-end game photo -> report -> real MP4 -> separate admin -> resolved world."""

import hashlib
import json
import math
import re
from pathlib import Path
import subprocess
import time
import sys
import httpx
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
token = json.loads((ROOT / "runtime/local-secrets.json").read_text())["token"]
api = httpx.Client(
    base_url="http://127.0.0.1:4311",
    headers={"Authorization": "Bearer " + token},
    timeout=180,
)
world = api.get("/api/v1/demo/world").json()
event = next(e for e in world["incidents"] if e["status"] == "active")
position = event["position"]
pose = {
    "x": position["x"],
    "y": 1.7,
    "z": position["z"] + 8,
    "yaw": math.pi,
    "pitch": -0.08,
    "view": "first",
}
assert api.patch(
    "/api/v1/demo/player", json={"generation": world["generation"], "pose": pose}
).is_success
scenes = json.loads((ROOT / "shared/scenarios.json").read_text(encoding="utf-8"))
label = next(s["label"] for s in scenes if s["id"] == event["type"])
with sync_playwright() as p:
    browser = p.chromium.launch(
        headless=True,
        args=[
            "--enable-webgl",
            "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader",
        ],
    )
    context = browser.new_context(viewport={"width": 1366, "height": 768})
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("http://127.0.0.1:4310", wait_until="networkidle", timeout=120000)
    page.wait_for_function('typeof window.__demoCapture === "function"', timeout=60000)
    page.get_by_role("button", name="사진", exact=True).click()
    page.get_by_alt_text("직접 촬영한 도시 장면").wait_for(timeout=20000)
    if "--photo-only" not in sys.argv:
        page.locator(".reporter-details-top > button").first.click()
        page.get_by_placeholder("예: 정문 안쪽 복도에 사람이 쓰러져 있어요").fill(label)
    with page.expect_response(
        lambda r: "/demo/intake" in r.url and r.request.method == "POST", timeout=20000
    ) as pending:
        page.get_by_role("button", name="신고 보내기", exact=True).click()
    response = pending.value
    assert response.ok, response.text()
    report = response.json()
    report_id = report["report_id"]
    page.screenshot(path=str(ROOT / "output/report-submitted.png"))
    page.close()
    print("Submitted photographed report; game tab closed:", report_id, flush=True)
    for attempt in range(120):
        detail = api.get(f"/api/v1/admin/reports/{report_id}").json()
        if detail["job"]["state"] in ("completed", "failed"):
            break
        if attempt % 5 == 0:
            print("Stage:", detail["job"]["stage"], flush=True)
        time.sleep(2)
    assert detail["job"]["state"] == "completed", detail["job"]
    assert detail["analysis"]["decision"]["linked_incident_id"] == event["id"], detail[
        "analysis"
    ]["decision"]
    assert detail["attachments"] and detail["analysis"]["phone"]
    if "--photo-only" in sys.argv:
        assert detail["analysis"]["decision"]["case"] == "PHOTO_MATCH"
        assert detail["analysis"]["decision"]["capture_findings"]
    clips = api.get(f"/api/v1/admin/reports/{report_id}/clips").json()["clips"]
    assert clips
    clip = clips[0]
    download = api.get(clip["download_path"])
    assert download.status_code == 200
    assert hashlib.sha256(download.content).hexdigest() == clip["sha256"]
    output = ROOT / "output/acceptance-evidence.mp4"
    output.write_bytes(download.content)
    probe = json.loads(
        subprocess.check_output(
            [
                str(ROOT / "runtime/tools/ffmpeg/ffprobe.exe"),
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "json",
                str(output),
            ]
        )
    )
    assert float(probe["format"]["duration"]) > 1
    admin = context.new_page()
    admin.on("pageerror", lambda e: errors.append(str(e)))
    admin.goto(
        f"http://127.0.0.1:4310/admin?report={report_id}",
        wait_until="networkidle",
        timeout=120000,
    )
    admin.get_by_role("img", name="해온동 도시 지도").wait_for(timeout=30000)
    admin.wait_for_timeout(2500)
    admin.get_by_role("tab", name="CCTV", exact=True).click()
    admin.screenshot(path=str(ROOT / "output/admin-cctv-evidence.png"))
    admin.get_by_role("tab", name="기관 연결", exact=True).click()
    admin.get_by_role("button", name="추천 받기", exact=True).click()
    admin.get_by_role("button", name=re.compile("에 모의 전송$")).first.click()
    admin.get_by_role("tab", name="분석·보관", exact=True).click()
    evidence = api.get(f"/api/v1/admin/reports/{report_id}/evidence").json()["items"]
    assert evidence
    package = api.get(f"/api/v1/admin/reports/{report_id}/package.zip")
    assert package.status_code == 200
    import zipfile, io

    with zipfile.ZipFile(io.BytesIO(package.content)) as archive:
        assert "manifest.json" in archive.namelist()
    ranged = api.get(clip["download_path"], headers={"Range": "bytes=0-127"})
    assert ranged.status_code == 206 and len(ranged.content) == 128
    admin.screenshot(path=str(ROOT / "output/admin-with-report.png"))
    assert "/login" not in admin.url
    assert api.post(
        f"/api/v1/admin/reports/{report_id}/close", json={"note": "시연 검증 후 종결"}
    ).is_success
    assert (
        next(
            e
            for e in api.get("/api/v1/demo/world").json()["incidents"]
            if e["id"] == event["id"]
        )["status"]
        == "resolved"
    )
    print(
        json.dumps(
            {
                "result": "PASS",
                "report_id": report_id,
                "video_bytes": len(download.content),
                "duration": probe["format"]["duration"],
                "browser_errors": errors,
            },
            ensure_ascii=True,
        ),
        flush=True,
    )
    assert not errors
    browser.close()
