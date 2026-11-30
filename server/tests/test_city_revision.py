import math
from demo_catalog import CITY, blocked, visible_incidents
from world import generate_world, WorldStore


def test_city_has_irregular_connected_streets_and_distinct_districts():
    assert CITY["version"] == "2.0"
    assert {"arterial", "street", "alley"} <= {r["kind"] for r in CITY["roads"]}
    assert any(len(r["points"]) > 8 for r in CITY["roads"])
    headings = {
        round(math.atan2(b["x"] - a["x"], b["z"] - a["z"]), 1)
        for r in CITY["roads"]
        for a, b in zip(r["points"], r["points"][1:])
    }
    assert len(headings) > 16
    assert len({b["w"] for b in CITY["buildings"]}) > 8
    assert len({b["kind"] for b in CITY["buildings"]}) >= 5
    assert len(CITY["parks"]) >= 3 and len(CITY["landmarks"]) >= 5
    for zone in CITY["zones"]:
        assert any(b["zone"] == zone for b in CITY["buildings"])


def test_rotated_buildings_use_their_actual_footprint():
    city = {"buildings": [{"x": 0, "z": 0, "w": 20, "d": 4, "rotation": math.pi / 4}]}
    assert blocked({"x": -20, "z": 0}, {"x": 20, "z": 0}, city)
    assert not blocked({"x": -20, "z": 8}, {"x": -8, "z": 8}, city)


def test_legacy_city_history_and_existing_reports_survive_upgrade(tmp_path):
    world = WorldStore(tmp_path / "upgrade.sqlite3")
    with world.lock, world.connect() as db:
        world.state["city_version"] = "1.0"
        world._persist(db, history=True)
    old = world.load()
    old_time = old["at_utc"]
    world.close()
    resumed = WorldStore(tmp_path / "upgrade.sqlite3")
    current = resumed.load()
    assert current["city_version"] == "2.0"
    assert (
        current["generation"] == old["generation"]
        and current["incidents"] == old["incidents"]
    )
    assert resumed.snapshot_at(old_time)["city_version"] == "1.0"


def test_legacy_camera_visibility_uses_legacy_geometry():
    snapshot = generate_world(4)
    snapshot["city_version"] = "1.0"
    assert any(visible_incidents(c, snapshot) for c in snapshot["cameras"])


def test_city_upgrade_relocates_obstructed_player_without_changing_cases(tmp_path):
    from demo_catalog import LEGACY_CITY

    world = WorldStore(tmp_path / "player.sqlite3")
    position = {"x": -224.79, "z": 42.89}
    assert not blocked(position, position, LEGACY_CITY)
    assert blocked(position, position, CITY)
    with world.lock, world.connect() as db:
        world.state["city_version"] = "1.0"
        world.state["player"].update(position)
        world._persist(db, history=True)
    before = world.load()
    world.close()
    after = WorldStore(tmp_path / "player.sqlite3").load()
    assert not blocked(after["player"], after["player"], CITY)
    assert after["player"] != before["player"]
    assert (
        after["incidents"] == before["incidents"]
        and after["generation"] == before["generation"]
    )
