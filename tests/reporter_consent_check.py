"""Existing captures must not be submitted after attachment consent is withdrawn."""

import json
from pathlib import Path
import httpx
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
token = json.loads((root / "runtime/local-secrets.json").read_text())["token"]
api = httpx.Client(
    base_url="http://127.0.0.1:4311", headers={"Authorization": "Bearer " + token}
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
    page.goto("http://127.0.0.1:4310", wait_until="networkidle", timeout=120000)
    page.wait_for_function('typeof window.__demoCapture === "function"')
    page.get_by_role("button", name="사진", exact=True).click()
    page.get_by_alt_text("직접 촬영한 도시 장면").wait_for()
    page.get_by_role("button", name="신고 앱 설정", exact=True).click()
    page.get_by_label("첨부 자료 사용에 동의", exact=True).uncheck()
    page.get_by_role("button", name="뒤로", exact=True).click()
    assert page.locator(".reporter-shots").count() == 0
    with page.expect_response(
        lambda r: "/demo/intake" in r.url and r.request.method == "POST"
    ) as pending:
        page.get_by_role("button", name="신고 보내기", exact=True).click()
    response = pending.value
    assert response.ok
    assert response.request.post_data_json["capture_ids"] == []
    row = api.get("/api/v1/admin/reports/" + response.json()["report_id"]).json()
    assert row["attachments"] == []
    browser.close()
print("PASS: consent withdrawn after capture sends no attachment IDs or files")
