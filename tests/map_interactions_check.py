"""Exercise the shipped city, admin and report location maps without writing reports."""

from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:4310"
MAP = '[aria-label="해온동 도시 지도"]'


def bounds(container):
    return container.locator(MAP).bounding_box()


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
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(f"{BASE}/admin", wait_until="networkidle")
    admin = page.locator(".console-map")
    admin.locator(MAP).wait_for()
    start = bounds(admin)
    area = admin.bounding_box()
    x, y = area["x"] + area["width"] * 0.67, area["y"] + area["height"] * 0.46
    page.mouse.move(x, y)
    page.mouse.wheel(0, -180)
    page.wait_for_timeout(450)
    zoomed = bounds(admin)
    assert zoomed["width"] > start["width"] * 1.15, "admin wheel must zoom the map"
    # The world coordinate under the pointer remains under it during zoom.
    assert (
        abs((x - start["x"]) / start["width"] - (x - zoomed["x"]) / zoomed["width"])
        < 0.015
    )
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + 80, y + 20, steps=12)
    page.mouse.up()
    page.wait_for_timeout(500)
    assert bounds(admin)["x"] > zoomed["x"] + 35
    previous = bounds(admin)["width"]
    page.mouse.dblclick(x, y)
    page.wait_for_timeout(450)
    assert bounds(admin)["width"] > previous
    page.get_by_role("button", name="지도 축소", exact=True).click()
    page.wait_for_timeout(450)
    assert bounds(admin)["width"] < previous * 1.08
    page.get_by_role("button", name="전체 지도", exact=True).click()
    page.wait_for_timeout(400)
    focused = admin.locator(".leaflet-container")
    focused.focus()
    previous = bounds(admin)
    page.keyboard.press("ArrowRight")
    page.wait_for_timeout(400)
    assert bounds(admin)["x"] < previous["x"] - 10
    previous = bounds(admin)["width"]
    page.keyboard.down("Shift")
    page.mouse.move(x - 100, y - 100)
    page.mouse.down()
    page.mouse.move(x + 65, y + 85, steps=12)
    page.mouse.up()
    page.keyboard.up("Shift")
    page.wait_for_timeout(450)
    assert bounds(admin)["width"] > previous * 1.5
    assert admin.locator('[data-marker="camera"]').count() == 0
    if admin.locator('[data-marker="report"]').count():
        page.get_by_role("button", name="전체 지도", exact=True).click()
        markers = admin.locator('[data-marker="report"]')
        index = markers.evaluate_all("""elements => elements.findIndex(element => {
          const r = element.getBoundingClientRect();
          return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === element;
        })""")
        assert index >= 0
        marker = markers.nth(index)
        marker.click()
        page.get_by_role("tab", name="CCTV", exact=True).wait_for()
        assert admin.locator(".city-report-dot.active").count() == 1
        assert admin.locator(".leaflet-overlay-pane path[stroke-dasharray]").count() > 0
        ranked = admin.locator('[data-marker="ranked-camera"]')
        if ranked.count():
            ranked.first.click()
            admin.locator(".leaflet-popup-content").get_by_text(
                "신고 지점에서", exact=False
            ).first.wait_for()
    page.get_by_role("link", name="카메라 등록", exact=True).click()
    page.get_by_role("link", name="상황판", exact=True).click()
    admin.locator(MAP).wait_for()
    previous = bounds(admin)["width"]
    admin.get_by_role("button", name="지도 확대", exact=True).click()
    page.wait_for_timeout(450)
    assert (
        bounds(admin)["width"] > previous
    ), "map works after returning to the admin tab"
    page.goto(BASE, wait_until="networkidle")
    page.keyboard.press("m")
    city = page.get_by_role("dialog", name="도시 지도")
    city.locator(MAP).wait_for()
    previous = bounds(city)["width"]
    area = city.locator(".city-map-wrap").bounding_box()
    page.mouse.move(area["x"] + area["width"] * 0.6, area["y"] + area["height"] * 0.35)
    page.mouse.wheel(0, -170)
    page.wait_for_timeout(450)
    assert bounds(city)["width"] > previous
    city.get_by_role("button", name="내 위치로", exact=True).click()
    page.keyboard.press("Escape")
    current_location = page.locator(".reporter-place b").inner_text()
    page.get_by_role("button", name="위치 수정", exact=True).click()
    editor = page.locator(".reporter-location")
    editor.locator(MAP).wait_for()
    dock = editor.locator(".reporter-location-dock b")
    original = dock.inner_text()
    area = editor.locator(".city-map-wrap").bounding_box()
    x, y = area["x"] + area["width"] / 2, area["y"] + area["height"] / 2
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x - 65, y + 20, steps=12)
    page.mouse.up()
    page.wait_for_timeout(550)
    assert dock.inner_text() != original, "dragging changes the selected center"
    editor.get_by_role("button", name="내 위치로", exact=True).click()
    page.wait_for_timeout(450)
    centered = dock.inner_text()
    assert centered == current_location
    editor.locator(".city-map-layer").click(position={"x": 100, "y": 110})
    chosen = dock.inner_text()
    assert chosen != centered
    editor.get_by_role("button", name="이 위치 사용", exact=True).click()
    assert "지도에서 고친 위치" in page.locator(".reporter-place").inner_text()
    assert chosen in page.locator(".reporter-place").inner_text()
    touch = browser.new_context(viewport={"width": 1366, "height": 768}, has_touch=True)
    touch_page = touch.new_page()
    touch_page.goto(f"{BASE}/admin", wait_until="networkidle")
    touch_map = touch_page.locator(".console-map")
    touch_map.locator(MAP).wait_for()
    previous = bounds(touch_map)["width"]
    area = touch_map.bounding_box()
    x, y = int(area["x"] + area["width"] / 2), int(area["y"] + area["height"] / 2)
    cdp = touch.new_cdp_session(touch_page)

    def gesture(kind, distance=0):
        points = [
            {"x": x - distance, "y": y, "id": 0},
            {"x": x + distance, "y": y, "id": 1},
        ]
        cdp.send(
            "Input.dispatchTouchEvent",
            {"type": kind, "touchPoints": [] if kind == "touchEnd" else points},
        )

    gesture("touchStart", 30)
    for distance in range(40, 121, 10):
        gesture("touchMove", distance)
    gesture("touchEnd")
    touch_page.wait_for_timeout(500)
    assert bounds(touch_map)["width"] > previous * 1.5
    assert not errors, errors
    browser.close()
print(
    "PASS: wheel, drag, double-click, buttons, keyboard, box zoom, pinch and report location selection"
)
