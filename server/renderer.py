"""Serialized offscreen Chromium rendering of the same city used by the player."""

import base64
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import hashlib
import json
from pathlib import Path
import subprocess
import time
from uuid import uuid4
from demo_catalog import CITY

ROOT = Path(__file__).resolve().parent.parent


class Renderer:
    def __init__(self, world):
        self.world = world
        self.pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="city-render")
        self.browser = None
        self.page = None
        self.tag = 0

    def _page(self):
        if self.page is None or self.page.is_closed():
            from playwright.sync_api import sync_playwright

            self.playwright = sync_playwright().start()
            self.browser = self.playwright.chromium.launch(
                headless=True,
                args=[
                    "--enable-webgl",
                    "--use-angle=swiftshader",
                    "--enable-unsafe-swiftshader",
                ],
            )
            self.page = self.browser.new_page(
                viewport={"width": 640, "height": 360}, device_scale_factor=1
            )
            self.page.goto(
                "http://127.0.0.1:4310/render", wait_until="networkidle", timeout=120000
            )
            self.page.wait_for_function(
                'typeof window.__demoRender === "function"', timeout=60000
            )
        return self.page

    def _frame(self, state, camera):
        self.tag += 1
        encoded = self._page().evaluate(
            "(data)=>window.__demoRender(data)",
            {"snapshot": state, "camera": camera, "tag": self.tag},
        )
        return base64.b64decode(encoded.split(",", 1)[1])

    def snapshot(self, generation, camera_id, at_utc=None, revision=None):
        def work():
            self.world.check(generation)
            state = (
                self.world.snapshot_at(at_utc, revision)
                if at_utc
                else self.world.load()
            )
            camera = next(c for c in CITY["cameras"] if c["id"] == camera_id)
            body = self._frame(state, camera)
            self.world.check(generation)
            return body

        return self.pool.submit(work).result(timeout=150)

    def render_clip(self, request):
        return self.pool.submit(self._clip, request).result(timeout=240)

    def _clip(self, request):
        generation = request["generation"]
        self.world.check(generation)
        camera = next(c for c in CITY["cameras"] if c["id"] == request["camera_id"])
        fps = min(10, max(1, int(request.get("fps", 10))))
        duration = min(60, max(0.5, request["duration"]))
        count = max(2, round(duration * fps))
        folder = ROOT / "runtime/sessions" / generation / "rendered"
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / (uuid4().hex + ".mp4")
        ffmpeg = ROOT / "runtime/tools/ffmpeg/ffmpeg.exe"
        process = subprocess.Popen(
            [
                str(ffmpeg),
                "-v",
                "error",
                "-y",
                "-f",
                "image2pipe",
                "-vcodec",
                "mjpeg",
                "-r",
                str(fps),
                "-i",
                "pipe:0",
                "-an",
                "-c:v",
                "libx264",
                "-preset",
                "ultrafast",
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart",
                str(path),
            ],
            stdin=subprocess.PIPE,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        first = None
        start = datetime.fromisoformat(request["start_utc"].replace("Z", "+00:00"))
        try:
            for i in range(count):
                self.world.check(generation)
                stamp = (start + timedelta(seconds=i / fps)).isoformat()
                state = self.world.snapshot_at(stamp, request.get("revision"))
                frame = self._frame(state, camera)
                if first is None:
                    first = frame
                process.stdin.write(frame)
            process.stdin.close()
            process.wait(timeout=60)
            if process.returncode:
                raise RuntimeError("영상 인코딩에 실패했습니다.")
            self.world.check(generation)
            probe = subprocess.check_output(
                [
                    str(ROOT / "runtime/tools/ffmpeg/ffprobe.exe"),
                    "-v",
                    "error",
                    "-show_entries",
                    "format=duration",
                    "-of",
                    "json",
                    str(path),
                ],
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            measured = float(json.loads(probe)["format"]["duration"])
            if measured < 0.1:
                raise RuntimeError("재생 길이가 없는 영상입니다.")
            return {
                "path": path,
                "bytes": path.stat().st_size,
                "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                "measured_duration": measured,
                "first_frame": first,
                "start_utc": request["start_utc"],
                "camera_id": camera["id"],
            }
        except BaseException:
            process.kill()
            process.wait()
            path.unlink(missing_ok=True)
            raise

    def close(self):
        def stop():
            if self.browser:
                self.browser.close()
                self.playwright.stop()

        self.pool.submit(stop).result(timeout=15)
        self.pool.shutdown(wait=False, cancel_futures=True)
