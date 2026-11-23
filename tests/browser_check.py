"""Real browser inspection; no mocked application responses."""

import json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
(ROOT / "output").mkdir(exist_ok=True)
with sync_playwright() as p:
    browser = p.chromium.launch(
        headless=True,
        args=[
            "--enable-webgl",
            "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader",
        ],
    )
    context = browser.new_context(viewport={"width": 1920, "height": 1080})
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("http://127.0.0.1:4310", wait_until="networkidle", timeout=120000)
    page.get_by_role("button", name="이 위치에서 신고하기", exact=True).wait_for(
        timeout=90000
    )
    page.wait_for_function('typeof window.__demoCapture === "function"', timeout=60000)
    page.screenshot(path=str(ROOT / "output/game-first-person.png"))
    page.get_by_role("button", name="전체 도시 보기", exact=True).click()
    page.wait_for_timeout(1200)
    page.screenshot(path=str(ROOT / "output/game-overview.png"))
    page.get_by_role("button", name="지도 열기").click()
    page.get_by_role("dialog", name="도시 지도").wait_for()
    page.screenshot(path=str(ROOT / "output/game-map.png"))
    page.get_by_role("button", name="닫기 M").click()
    admin = context.new_page()
    admin.on("pageerror", lambda e: errors.append(str(e)))
    admin.goto("http://127.0.0.1:4310/admin", wait_until="networkidle", timeout=120000)
    admin.screenshot(path=str(ROOT / "output/admin.png"))
    print(
        json.dumps(
            {"errors": errors, "game_title": page.title(), "admin_url": admin.url},
            ensure_ascii=True,
        )
    )
    assert not errors
    assert "/login" not in admin.url
    browser.close()
