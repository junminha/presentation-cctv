import hashlib
import json
from pathlib import Path


def verify_source(manifest_path):
    manifest = json.loads(Path(manifest_path).read_text(encoding="utf-8"))
    root = Path(manifest["source_root"])
    return [
        entry["source"]
        for entry in manifest["files"]
        if not (root / entry["source"]).is_file()
        or hashlib.sha256((root / entry["source"]).read_bytes()).hexdigest()
        != entry["sha256"]
    ]


if __name__ == "__main__":
    differences = verify_source(
        Path(__file__).resolve().parent.parent / "docs/source-baseline.json"
    )
    print("Original source changes:", len(differences))
    if differences:
        raise SystemExit(1)
