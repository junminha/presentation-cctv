import json, time
from pathlib import Path
import httpx
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
api = httpx.Client(base_url="http://127.0.0.1:4311")
w = api.get("/api/v1/demo/world").json()
generation = w["generation"]
api.put("/api/v1/demo/controls", json={"generation": generation, "paused": False})
api.patch(
    "/api/v1/demo/player",
    json={
        "generation": generation,
        "pose": {"x": -195, "y": 1.7, "z": -130, "yaw": 0, "pitch": 0, "view": "first"},
    },
)
with sync_playwright() as p:
    browser = p.chromium.launch(
        headless=True,
        args=[
            "--enable-webgl",
            "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader",
        ],
    )
    page = browser.new_page(viewport={"width": 1366, "height": 768})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("http://127.0.0.1:4310", wait_until="networkidle", timeout=120000)
    page.wait_for_function('typeof window.__demoCapture === "function"')
    page.locator("canvas").click(position={"x": 650, "y": 400})
    page.wait_for_function("document.pointerLockElement !== null")
    page.keyboard.down("w")
    page.wait_for_timeout(1800)
    page.keyboard.up("w")
    page.wait_for_timeout(700)
    moved = api.get("/api/v1/demo/world").json()["player"]
    assert moved["z"] > -129, moved
    page.keyboard.press("Escape")
    page.locator(".reporter-details-top > button").first.click()
    box = page.get_by_placeholder("예: 정문 안쪽 복도에 사람이 쓰러져 있어요")
    box.press_sequentially("wasd")
    page.wait_for_timeout(1200)
    stationary = api.get("/api/v1/demo/world").json()["player"]
    assert abs(stationary["z"] - moved["z"]) < 0.3, (moved, stationary)
    page.locator("canvas").click(position={"x": 650, "y": 400})
    page.keyboard.press("m")
    page.get_by_role("dialog", name="도시 지도").wait_for()
    page.keyboard.press("Escape")
    assert page.get_by_role("dialog").count() == 0
    page.get_by_role("button", name="설정", exact=True).click()
    page.get_by_role("button", name="도시 일시정지", exact=True).click()
    page.wait_for_timeout(500)
    a = api.get("/api/v1/demo/world").json()
    time.sleep(0.3)
    b = api.get("/api/v1/demo/world").json()
    assert a["paused"] and abs(a["tick"] - b["tick"]) < 0.01
    page.screenshot(path=str(ROOT / "output/settings-1366.png"))
    page.get_by_role("button", name="도시 탐험 재개", exact=True).click()
    page.get_by_role("button", name="닫기", exact=True).click()
    page.get_by_role("button", name="전체 도시 보기", exact=True).click()
    page.wait_for_timeout(800)
    page.screenshot(path=str(ROOT / "output/overview-1366.png"))
    retained = api.get("/api/v1/demo/world").json()
    page.reload(wait_until="networkidle")
    restored = api.get("/api/v1/demo/world").json()
    assert retained["generation"] == restored["generation"]
    assert retained["incidents"] == restored["incidents"]
    assert abs(retained["player"]["x"] - restored["player"]["x"]) < 0.1
    assert abs(retained["player"]["z"] - restored["player"]["z"]) < 0.1
    assert not errors, errors
    print(
        json.dumps(
            {
                "result": "PASS",
                "wasd_distance": round(moved["z"] + 130, 2),
                "input_stopped_movement": True,
                "map_and_pause": True,
                "errors": errors,
            }
        )
    )
    browser.close()
