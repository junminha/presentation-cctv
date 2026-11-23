"""Real consecutive reports, frozen presentation, queued replay and actual CCTV frame."""

import json, time, math
from pathlib import Path
import httpx
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
api = httpx.Client(base_url="http://127.0.0.1:4311", timeout=180)
world = api.get("/api/v1/demo/world").json()
gen = world["generation"]
event = next(e for e in world["incidents"] if e["status"] == "active")
scenarios = json.loads((root / "shared/scenarios.json").read_text(encoding="utf-8"))
label = next(s["label"] for s in scenarios if s["id"] == event["type"])
api.put(
    "/api/v1/demo/controls",
    json={"generation": gen, "paused": False, "settings": {"automatic": True}},
).raise_for_status()
api.patch(
    "/api/v1/demo/player",
    json={
        "generation": gen,
        "pose": dict(
            x=event["position"]["x"],
            y=1.7,
            z=event["position"]["z"] + 8,
            yaw=math.pi,
            pitch=-0.08,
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
    page = browser.new_page(viewport={"width": 1366, "height": 768})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("http://127.0.0.1:4310", wait_until="networkidle", timeout=120000)
    page.wait_for_function('typeof window.__demoCapture === "function"')
    reports = []
    for suffix in ["첫 번째 신고", "두 번째 신고"]:
        if page.get_by_role(
            "button", name="\ucc98\uc74c \ud654\uba74\uc73c\ub85c", exact=True
        ).count():
            page.get_by_role(
                "button", name="\ucc98\uc74c \ud654\uba74\uc73c\ub85c", exact=True
            ).click()
        if (
            page.locator(".reporter-details-top > button").first.get_attribute(
                "aria-expanded"
            )
            == "false"
        ):
            page.locator(".reporter-details-top > button").first.click()
        page.get_by_placeholder("예: 정문 안쪽 복도에 사람이 쓰러져 있어요").fill(
            label + " " + suffix
        )
        with page.expect_response(
            lambda r: "/demo/intake" in r.url and r.request.method == "POST"
        ) as pending:
            page.get_by_role("button", name="신고 보내기", exact=True).click()
        assert pending.value.ok
        reports.append(pending.value.json()["report_id"])
    panel = page.locator(".presentation-panel")
    assert (
        "첫 번째 신고" in panel.inner_text()
        and "다음 신고 1건 대기" in panel.inner_text()
    )
    page.get_by_role("button", name="설정", exact=True).click()
    page.get_by_role("button", name="도시 일시정지", exact=True).click()
    page.get_by_role("button", name="닫기", exact=True).click()
    page.wait_for_timeout(600)
    phase = panel.locator("h2").inner_text()
    token = json.loads((root / "runtime/local-secrets.json").read_text())["token"]
    headers = {"Authorization": "Bearer " + token}
    for _ in range(90):
        detail = api.get("/api/v1/admin/reports/" + reports[0], headers=headers).json()
        if detail["job"]["state"] in ("completed", "failed"):
            break
        page.wait_for_timeout(1500)
    assert detail["job"]["state"] == "completed", detail["job"]
    assert panel.locator("h2").inner_text() == phase
    assert api.get("/api/v1/demo/world").json()["paused"]
    # The separate admin remains able to operate during a presentation pause.
    api.post(
        "/api/v1/admin/reports/" + reports[0] + "/confirm",
        json={"note": "pause acceptance"},
        headers=headers,
    ).raise_for_status()
    page.get_by_role("button", name="설정", exact=True).click()
    page.get_by_role("button", name="도시 탐험 재개", exact=True).click()
    page.get_by_role("button", name="닫기", exact=True).click()
    for stage in ("radius", "scan", "rank", "focus", "observe"):
        panel.locator(f'[data-stage="{stage}"]').wait_for(timeout=30000)
        if stage in ("scan", "focus"):
            page.wait_for_function(
                'document.querySelector(".storyboard-feed canvas")?.dataset.camera',
                timeout=10000,
            )
            assert page.locator(".storyboard-feed canvas").evaluate(
                "c => { const ctx = c.getContext('2d'); return ctx.getImageData(240, 40, 1, 1).data[3] > 0; }"
            )
        if stage == "rank":
            panel.get_by_role("table").wait_for()
    video = page.get_by_label("선정 CCTV 녹화 영상", exact=True)
    video.wait_for(timeout=30000)
    page.wait_for_function(
        'document.querySelector(".presentation-evidence video")?.currentTime > 0.2'
    )
    page.screenshot(path=str(root / "output/presentation-cctv-frame.png"))
    page.get_by_role("button", name="연출 건너뛰기", exact=True).click()
    page.wait_for_function(
        'document.querySelector(".presentation-panel")?.textContent.includes("두 번째 신고")'
    )
    page.get_by_role("button", name="연출 건너뛰기", exact=True).click()
    assert page.locator(".presentation-panel").count() == 0
    assert not errors, errors
    browser.close()
print(
    "PASS: consecutive report queue, paused stage, independent admin and actual CCTV frame",
    flush=True,
)
