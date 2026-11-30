"""Record browser frame cadence; software-rendered automation is not a hardware FPS claim."""

import json, sys
from pathlib import Path
import httpx
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
api = httpx.Client(base_url="http://127.0.0.1:4311")
world = api.get("/api/v1/demo/world").json()
gen = world["generation"]
quality = world["settings"]["quality"]
results = []
hardware = "--hardware" in sys.argv
with sync_playwright() as p:
    browser = p.chromium.launch(
        headless=True,
        args=(
            [
                "--enable-webgl",
                "--enable-gpu",
                "--ignore-gpu-blocklist",
                "--use-angle=d3d11",
            ]
            if hardware
            else [
                "--enable-webgl",
                "--use-angle=swiftshader",
                "--enable-unsafe-swiftshader",
            ]
        ),
    )
    page = browser.new_page(viewport={"width": 1920, "height": 1080})
    page.goto("http://127.0.0.1:4310", wait_until="networkidle", timeout=120000)
    page.wait_for_function('typeof window.__demoCapture === "function"')
    for setting in ["auto", "low"]:
        api.put(
            "/api/v1/demo/controls",
            json={"generation": gen, "settings": {"quality": setting}},
        ).raise_for_status()
        page.wait_for_timeout(4000)
        measured = page.evaluate("""()=>new Promise(resolve=>{
          const samples=[];let first=0,last=0;
          function frame(t){if(!first)first=t;if(last)samples.push(t-last);last=t;
            if(t-first<6000){requestAnimationFrame(frame);return}
            const canvas=document.querySelector('canvas'),gl=canvas.getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info');
            resolve({frames:samples.length,seconds:(t-first)/1000,average_fps:samples.length/((t-first)/1000),
              renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown',buffer:[canvas.width,canvas.height]});}
          requestAnimationFrame(frame);
        })""")
        results.append({"quality": setting, **measured})
    page.screenshot(path=str(root / "output/game-1920.png"))
    browser.close()
api.put(
    "/api/v1/demo/controls", json={"generation": gen, "settings": {"quality": quality}}
).raise_for_status()
(
    root
    / ("output/performance-hardware.json" if hardware else "output/performance.json")
).write_text(json.dumps(results, indent=2), encoding="utf-8")
if not hardware:
    assert results[0]["buffer"][0] < 1920
assert results[1]["buffer"] == [960, 540]
print(json.dumps(results))
