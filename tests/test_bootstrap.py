from pathlib import Path
import importlib.util

import pytest


def test_source_unchanged():
    root = Path(__file__).resolve().parents[1]
    if not (root / "tools/verify_source.py").exists():
        pytest.skip("original-source baseline is not shipped in the public copy")
    spec = importlib.util.spec_from_file_location(
        "verify", root / "tools/verify_source.py"
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    assert module.verify_source(root / "docs/source-baseline.json") == []


def test_isolated_settings():
    from config import load_settings

    settings = load_settings()
    root = Path(__file__).resolve().parents[1]
    assert settings.database_path.is_relative_to(root / "runtime")
    assert not settings.adapter_url and not settings.openai_api_key
    assert settings.admin_origins == ("http://127.0.0.1:4310",)
