"""Copy working source files without touching the original or its local state."""

import hashlib
import json
from pathlib import Path
import shutil
import subprocess

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT.parent / "ahfzk" / "cctv-app"
EXCLUDED = {
    ".git",
    "node_modules",
    ".next",
    ".venv",
    "runtime",
    "output",
    "data",
    "tools",
    "__pycache__",
    ".pytest_cache",
}


def prepare_source(source_root=SOURCE, destination_root=ROOT):
    source_root, destination_root = (
        Path(source_root).resolve(),
        Path(destination_root).resolve(),
    )
    if source_root == destination_root or source_root in destination_root.parents:
        raise ValueError("Destination must be independent of source")
    records = []
    for old, new in [
        ("notebook-b/central-server", "server"),
        ("notebook-b/admin-web", "web"),
    ]:
        base = source_root / old
        for path in base.rglob("*"):
            relative = path.relative_to(base)
            if any(part in EXCLUDED for part in relative.parts) or not path.is_file():
                continue
            if (
                path.name.startswith(".env")
                or path.name == "AGENTS.md"
                or path.suffix in (".log", ".tsbuildinfo")
            ):
                continue
            target = destination_root / new / relative
            if target.exists():
                raise ValueError(f"Refusing to overwrite {target}")
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(path, target)
            records.append(
                {
                    "source": str(path.relative_to(source_root)),
                    "target": str(target.relative_to(destination_root)),
                    "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                }
            )
    manifest = {
        "source_root": str(source_root),
        "head": subprocess.check_output(
            ["git", "-C", str(source_root), "rev-parse", "HEAD"], text=True
        ).strip(),
        "files": records,
    }
    (destination_root / "docs").mkdir(exist_ok=True)
    (destination_root / "docs/source-baseline.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return manifest


if __name__ == "__main__":
    print("Copied", len(prepare_source()["files"]), "source files; original unchanged")
