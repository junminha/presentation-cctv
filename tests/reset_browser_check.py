"""Use the shipped settings reset while a real report is queued/running; leave a clean demo."""

import json, math, time
from pathlib import Path
import httpx
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
token = json.loads((root / "runtime/local-secrets.json").read_text())["token"]
api = httpx.Client(
    base_url="http://127.0.0.1:4311",
    headers={"Authorization": "Bearer " + token},
    timeout=180,
)
before = api.get("/api/v1/demo/world").json()
gen = before["generation"]
event = next(e for e in before["incidents"] if e["status"] == "active")
label = next(
    s["label"]
    for s in json.loads((root / "shared/scenarios.json").read_text(encoding="utf-8"))
    if s["id"] == event["type"]
)
api.patch(
    "/api/v1/demo/player",
    json={
        "generation": gen,
        "pose": dict(
            x=event["position"]["x"],
            y=1.7,
            z=event["position"]["z"] + 8,
            yaw=math.pi,
            pitch=0,
            view="first",
        ),
    },
).raise_for_status()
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
    page.locator(".reporter-details-top > button").first.click()
    page.get_by_placeholder("예: 정문 안쪽 복도에 사람이 쓰러져 있어요").fill(label)
    with page.expect_response(
        lambda r: "/demo/intake" in r.url and r.request.method == "POST"
    ) as pending:
        page.get_by_role("button", name="신고 보내기", exact=True).click()
    report_id = pending.value.json()["report_id"]
    page.get_by_role("button", name="설정", exact=True).click()
    page.on("dialog", lambda dialog: dialog.accept())
    with page.expect_response(
        lambda r: "/demo/reset" in r.url and r.request.method == "POST"
    ) as reset:
        page.get_by_role("button", name="전체 초기화", exact=True).click()
    assert reset.value.ok
    current = reset.value.json()
    assert current["generation"] != gen and len(current["incidents"]) == 20
    assert all(e["status"] == "active" for e in current["incidents"])
    assert current["settings"] == before["settings"]
    page.wait_for_timeout(10000)
    assert api.get("/api/v1/admin/reports").json()["reports"] == []
    assert api.get("/api/v1/admin/reports/" + report_id).status_code == 404
    assert page.locator(".presentation-panel").count() == 0
    admin = context.new_page()
    admin.on("pageerror", lambda e: errors.append(str(e)))
    admin.goto("http://127.0.0.1:4310/admin", wait_until="networkidle")
    admin.get_by_role("img", name="해온동 도시 지도").wait_for(timeout=30000)
    page.screenshot(path=str(root / "output/fresh-city.png"))
    admin.screenshot(path=str(root / "output/fresh-admin.png"))
    remaining = root / "runtime/sessions" / gen
    assert (
        not [f for f in remaining.rglob("*") if f.is_file()]
        if remaining.exists()
        else True
    )
    assert not errors, errors
    browser.close()
print(
    "PASS: settings reset removed old reports/media, fenced late work and restored 20 active incidents"
)
