"""Install only this demo's local dependencies and video tools."""

from pathlib import Path
import hashlib
import json
import os
import shutil
import subprocess
import sys
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]


def run(args, cwd=ROOT, env=None):
    subprocess.run([str(a) for a in args], cwd=cwd, env=env, check=True)


def main():
    tools = ROOT / "runtime/tools"
    tools.mkdir(parents=True, exist_ok=True)
    python = ROOT / ".venv/Scripts/python.exe"
    repair = False
    if python.exists():
        try:
            repair = (
                subprocess.run(
                    [str(python), "-c", "import fastapi,pydantic_core,playwright"],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                ).returncode
                != 0
            )
        except OSError:
            repair = True
    if not python.exists() or repair:
        run([sys.executable, "-m", "venv", ROOT / ".venv"])
    marker = ROOT / "runtime/.python-ready"
    requirements = ROOT / "server/requirements-demo.lock"
    digest = hashlib.sha256(requirements.read_bytes()).hexdigest()
    if repair or not marker.exists() or marker.read_text() != digest:
        run(
            [
                python,
                "-m",
                "pip",
                "install",
                *(["--force-reinstall"] if repair else []),
                "-r",
                requirements,
            ]
        )
        marker.write_text(digest)
    npm = shutil.which("npm.cmd") or shutil.which("npm")
    if not npm:
        raise SystemExit("Node.js 20.9+ is required: https://nodejs.org/")
    web_marker = ROOT / "runtime/.web-deps"
    lock = hashlib.sha256((ROOT / "web/package-lock.json").read_bytes()).hexdigest()
    if not (ROOT / "web/node_modules/next").exists() or (web_marker.exists() and web_marker.read_text() != lock):
        run([npm, "ci"], cwd=ROOT / "web")
    web_marker.write_text(lock)
    browser_dir = tools / "browsers"
    env = {
        **os.environ,
        "PLAYWRIGHT_BROWSERS_PATH": str(browser_dir),
        "PLAYWRIGHT_SKIP_BROWSER_GC": "1",
    }
    if not list(browser_dir.glob("chromium_headless_shell-*")):
        run(
            [python, "-m", "playwright", "install", "chromium", "--only-shell"], env=env
        )
    ffmpeg = tools / "ffmpeg"
    ffmpeg.mkdir(exist_ok=True)
    if not all((ffmpeg / name).exists() for name in ["ffmpeg.exe", "ffprobe.exe"]):
        installed = [shutil.which(name) for name in ["ffmpeg", "ffprobe"]]
        if all(installed):
            for name, source in zip(["ffmpeg.exe", "ffprobe.exe"], installed):
                shutil.copyfile(source, ffmpeg / name)
        else:
            archive = tools / "ffmpeg-release.zip"
            url = "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip"
            print("Downloading FFmpeg essentials...", flush=True)
            urllib.request.urlretrieve(url, archive)
            with zipfile.ZipFile(archive) as z:
                for name in ["ffmpeg.exe", "ffprobe.exe", "LICENSE"]:
                    member = next(m for m in z.namelist() if m.endswith("/" + name))
                    (ffmpeg / name).write_bytes(z.read(member))
            (tools / "ffmpeg-download.json").write_text(
                json.dumps(
                    {
                        "url": url,
                        "sha256": hashlib.sha256(archive.read_bytes()).hexdigest(),
                    }
                )
            )
            archive.unlink()
    license_text = subprocess.check_output(
        [str(ffmpeg / "ffmpeg.exe"), "-L"], stderr=subprocess.STDOUT
    )
    (ffmpeg / "LICENSE-information.txt").write_bytes(license_text)
    # Rebuild after a git pull too, so a computer that updates from GitHub serves the new code.
    built = ROOT / "runtime/.web-build"
    try:
        head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    except (OSError, subprocess.CalledProcessError):
        head = ""
    if not (ROOT / "web/.next/BUILD_ID").exists() or (head and (not built.exists() or built.read_text() != head)):
        run([npm, "run", "build"], cwd=ROOT / "web")
        built.write_text(head)
    print("SafeLink setup ready.", flush=True)


if __name__ == "__main__":
    main()
