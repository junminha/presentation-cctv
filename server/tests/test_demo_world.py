from pathlib import Path
import pytest
from world import WorldStore, generate_world
from demo_catalog import visible_incidents


def test_generation_coverage():
    for seed in range(100):
        world = generate_world(seed)
        assert len(world["incidents"]) == 20
        assert len({event["type"] for event in world["incidents"]}) == 10
        for event in world["incidents"]:
            assert any(
                event["id"] in [x["id"] for x in visible_incidents(camera, world)]
                for camera in world["cameras"]
            )


def test_persistence_and_reset(tmp_path):
    world = WorldStore(tmp_path / "state.sqlite3")
    old = world.load()
    world.patch_controls(old["generation"], {"paused": True})
    assert WorldStore(tmp_path / "state.sqlite3").load()["seed"] == old["seed"]
    new = world.reset(old["generation"])
    assert new["generation"] != old["generation"]
    with pytest.raises(ValueError):
        world.patch_controls(old["generation"], {"paused": False})


def test_photo_direction_and_resolved_history(tmp_path):
    world = WorldStore(tmp_path / "state.sqlite3")
    old = world.load()
    event = old["incidents"][0]
    camera = old["cameras"][0]
    assert event["id"] in [e["id"] for e in visible_incidents(camera, old)]
    reverse = {**camera, "yaw": camera["yaw"] + 3.141592653589793}
    assert event["id"] not in [e["id"] for e in visible_incidents(reverse, old)]
    world.resolve("report", event["id"], old["generation"])
    assert world.load()["incidents"][0]["status"] == "resolved"
    assert world.snapshot_at(old["at_utc"])["incidents"][0]["status"] == "active"
