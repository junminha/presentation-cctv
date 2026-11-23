from dataclasses import replace
from fastapi.testclient import TestClient
from app import create_app
from config import load_settings


def test_pause_reset_and_old_generation(tmp_path):
    settings = replace(
        load_settings(), database_path=tmp_path / "demo.sqlite3", worker_enabled=False
    )
    with TestClient(create_app(settings)) as client:
        old = client.get("/api/v1/demo/world").json()
        paused = client.put(
            "/api/v1/demo/controls",
            json={"generation": old["generation"], "paused": True},
        )
        assert paused.status_code == 200 and paused.json()["paused"] is True
        assert (
            client.post(
                "/api/v1/demo/reset", json={"generation": old["generation"]}
            ).status_code
            == 422
        )
        current = client.post(
            "/api/v1/demo/reset",
            json={"generation": old["generation"], "confirm": True},
        ).json()
        assert current["generation"] != old["generation"]
        assert len(current["incidents"]) == 20
        assert (
            client.put(
                "/api/v1/demo/controls",
                json={"generation": old["generation"], "paused": False},
            ).status_code
            == 409
        )
        assert (
            client.get("/api/v1/demo/world").json()["generation"]
            == current["generation"]
        )


def test_recording_gap_is_not_invented(tmp_path):
    from world import WorldStore, now
    import time

    first = WorldStore(tmp_path / "world.sqlite3")
    first.close()
    time.sleep(0.05)
    gap = now()
    time.sleep(0.05)
    second = WorldStore(tmp_path / "world.sqlite3")
    import pytest

    with pytest.raises(ValueError):
        second.snapshot_at(gap)
