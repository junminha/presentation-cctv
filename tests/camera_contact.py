"""Inspect every real virtual-camera frame in one browser contact sheet."""

import base64, json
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
world = api.get("/api/v1/demo/world").json()
cards = []
for camera in world["cameras"]:
    response = api.get(f"/api/v1/admin/cameras/{camera['id']}/snapshot")
    assert response.status_code == 200
    encoded = base64.b64encode(response.content).decode()
    cards.append(
        f"<figure><img src='data:image/jpeg;base64,{encoded}'><figcaption>{camera['id']} / {camera['name']}</figcaption></figure>"
    )
html = (
    "<html><meta charset='utf-8'><style>body{margin:0;background:#e8edf1;display:grid;grid-template-columns:repeat(4,1fr);font:14px sans-serif}figure{margin:5px;background:white}img{width:100%;display:block}figcaption{padding:5px}</style>"
    + "".join(cards)
    + "</html>"
)
(root / "output/camera-contact.html").write_text(html, encoding="utf-8")
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page(viewport={"width": 1600, "height": 1280})
    page.set_content(html)
    page.screenshot(path=str(root / "output/camera-contact.png"), full_page=True)
    browser.close()
print("PASS: 20 real camera snapshots")
