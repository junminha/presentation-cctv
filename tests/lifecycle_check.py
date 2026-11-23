"""Exercise the shipped Windows stop/start scripts and retained city/report state."""

import json, subprocess
from pathlib import Path
import httpx

root = Path(__file__).resolve().parents[1]
token = json.loads((root / "runtime/local-secrets.json").read_text())["token"]
headers = {"Authorization": "Bearer " + token}


def saved():
    with httpx.Client(
        base_url="http://127.0.0.1:4311", headers=headers, timeout=30
    ) as api:
        world = api.get("/api/v1/demo/world").json()
        reports = api.get("/api/v1/admin/reports").json()["reports"]
        return world, {r["report_id"] for r in reports}


before, ids = saved()
for script, extra in [("stop.ps1", []), ("launch.ps1", ["-NoBrowser"])]:
    subprocess.run(
        [
            "powershell",
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            str(root / "tools" / script),
            *extra,
        ],
        cwd=root,
        check=True,
    )
after, new_ids = saved()
assert ids == new_ids and before["generation"] == after["generation"]
assert (
    before["incidents"] == after["incidents"]
    and before["settings"] == after["settings"]
)
assert before["player"] == after["player"]
print(
    "PASS: actual stop/start preserved generation, incidents, settings, pose and",
    len(ids),
    "reports",
)
