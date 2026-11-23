"""Verify original reporter styling, marker removal and real 6.25m/s movement."""

import json, time, math
from pathlib import Path
import httpx
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
token = json.loads((root / "runtime/local-secrets.json").read_text())["token"]
api = httpx.Client(
    base_url="http://127.0.0.1:4311", headers={"Authorization": "Bearer " + token}
)
world = api.get("/api/v1/demo/world").json()
gen = world["generation"]
api.put(
    "/api/v1/demo/controls", json={"generation": gen, "paused": False}
).raise_for_status()
api.patch(
    "/api/v1/demo/player",
    json={
        "generation": gen,
        "pose": dict(x=-210, y=1.7, z=184, yaw=math.pi / 2, pitch=0, view="first"),
    },
).raise_for_status()
with sync_playwright() as p:
    browser = p.chromium.launch(
        headless=True,
        args=[
            "--enable-webgl",
            "--enable-gpu",
            "--ignore-gpu-blocklist",
            "--use-angle=d3d11",
        ],
    )
    context = browser.new_context(viewport={"width": 1366, "height": 768})
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("http://127.0.0.1:4310", wait_until="networkidle", timeout=120000)
    page.wait_for_function('typeof window.__demoCapture === "function"')
    page.evaluate("document.fonts.ready")
    assert page.locator(".reporter-top h2").inner_text() == "신고하기"
    assert (
        page.locator(".reporter-send").evaluate(
            "(e)=>getComputedStyle(e).backgroundColor"
        )
        == "rgb(196, 71, 10)"
    )
    assert "ReporterDisplay" in page.locator(".reporter-top h2").evaluate(
        "(e)=>getComputedStyle(e).fontFamily"
    )
    assert page.get_by_role("tab", name="내 신고", exact=True).count() == 1
    page.get_by_role("button", name="위치 수정", exact=True).click()
    page.locator(".reporter-location .city-map-layer").click(
        position={"x": 180, "y": 170}
    )
    page.get_by_role("button", name="이 위치 사용", exact=True).click()
    assert "지도에서 고친 위치" in page.locator(".reporter-place").inner_text()
    page.locator("canvas").click(position={"x": 650, "y": 400})
    page.wait_for_function("document.pointerLockElement !== null")
    started = time.monotonic()
    page.keyboard.down("w")
    page.wait_for_timeout(1600)
    page.keyboard.up("w")
    elapsed = time.monotonic() - started
    page.wait_for_timeout(650)
    moved = api.get("/api/v1/demo/world").json()["player"]
    speed = (moved["x"] + 210) / elapsed
    assert 5.2 < speed < 7.2, (speed, moved)
    page.keyboard.press("Escape")
    page.get_by_role("button", name="전체 도시 보기", exact=True).click()
    page.wait_for_timeout(700)
    page.screenshot(path=str(root / "output/revision-overview-1366.png"))
    page.set_viewport_size({"width": 1920, "height": 1080})
    page.wait_for_timeout(500)
    page.screenshot(path=str(root / "output/revision-overview-1920.png"))
    admin = context.new_page()
    admin.on("pageerror", lambda e: errors.append(str(e)))
    admin.goto("http://127.0.0.1:4310/admin", wait_until="networkidle")
    admin.get_by_role("img", name="해온동 도시 지도").wait_for(timeout=30000)
    assert admin.locator('[data-marker="camera"]').count() == 0
    reports = api.get("/api/v1/admin/reports").json()["reports"]
    admin.wait_for_function(
        '(n)=>document.querySelectorAll("[data-marker=report]").length===n',
        arg=len(reports),
    )
    admin.screenshot(path=str(root / "output/revision-admin.png"))
    admin.goto("http://127.0.0.1:4310/admin/cameras", wait_until="networkidle")
    admin.wait_for_function(
        'document.querySelectorAll("input[readonly]:not([type=checkbox])").length===60'
    )
    assert not errors, errors
    browser.close()
print(
    json.dumps(
        {
            "result": "PASS",
            "walking_speed_mps": round(speed, 2),
            "admin_camera_markers": 0,
            "reporter_original_palette": True,
            "errors": errors,
        }
    )
)
