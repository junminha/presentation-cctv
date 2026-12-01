from world import generate_world
from demo_catalog import SCENARIO, geo, visible_incidents
from simulation import decide


def report_at(event, description):
    lat, lng = geo(event["position"]["x"], event["position"]["z"])
    return {
        "latitude": lat,
        "longitude": lng,
        "description": description,
        "details": "",
    }


def test_correct_wrong_and_empty_claims():
    w = generate_world(10)
    event = w["incidents"][0]
    right = decide(report_at(event, SCENARIO[event["type"]]["label"]), [], w)
    assert right["linked_incident_id"] == event["id"]
    other = next(s for s in SCENARIO if s != event["type"])
    wrong = decide(report_at(event, SCENARIO[other]["label"]), [], w)
    assert wrong["linked_incident_id"] is None
    empty = decide(report_at(event, ""), [], w)
    assert empty["linked_incident_id"] is None


def test_unrelated_photo_does_not_override_claim():
    w = generate_world(15)
    event = w["incidents"][0]
    report = report_at(event, SCENARIO[event["type"]]["label"])
    result = decide(report, [{"visible": []}], w)
    assert "사진" in " ".join(result["warnings"])
    assert result["linked_incident_id"] == event["id"]


def incident(incident_id, category, x, z):
    return {
        "id": incident_id,
        "type": category,
        "status": "active",
        "position": {"x": x, "y": 0, "z": z},
    }


def test_photo_of_fallen_person_ignores_distant_bench_in_background():
    person = incident("person", "FALL_SUSPECTED", -27, 15)
    bench = incident("bench", "VANDALISM", -19, -63)
    pothole = incident("pothole", "POTHOLE", 51, -63)
    world = {"incidents": [bench, person, pothole]}
    view = {
        "kind": "image",
        "fov": 107.5,
        "width": 640,
        "height": 360,
        "pose": {"x": -27.58, "y": 1.7, "z": 23.28, "yaw": -135.04, "pitch": -0.1734},
    }
    subjects = [event["id"] for event in visible_incidents(view, world)]
    result = decide(report_at(person, ""), [{"visible": subjects}], world)

    assert result["case"] == "PHOTO_MATCH"
    assert result["linked_incident_id"] == "person"
    assert result["claimed_type"] == "FALL_SUSPECTED"
    assert result["observed_types"] == ["FALL_SUSPECTED"]


def test_photo_of_two_scenes_without_description_groups_both_into_the_report():
    person = incident("person", "FALL_SUSPECTED", -187, 1)
    bench = incident("bench", "VANDALISM", -183, 1)
    world = {"incidents": [bench, person]}
    view = {
        "kind": "image",
        "pose": {"x": -185, "y": 1.7, "z": -7, "yaw": 0, "pitch": -0.16},
    }
    subjects = [event["id"] for event in visible_incidents(view, world)]
    result = decide(report_at(person, ""), [{"visible": subjects}], world)

    assert set(subjects) == {"bench", "person"}
    assert result["case"] == "MULTIPLE"
    assert set(result["linked_incident_ids"]) == {"bench", "person"}
    assert result["linked_incident_id"] in {"bench", "person"}


def test_text_matching_two_nearby_scenes_groups_both():
    one = incident("one", "FALL_SUSPECTED", -187, 1)
    two = incident("two", "FALL_SUSPECTED", -170, 1)
    result = decide(report_at(one, "사람이 쓰러져 있어요"), [], {"incidents": [one, two]})

    assert result["case"] == "MULTIPLE"
    assert set(result["linked_incident_ids"]) == {"one", "two"}


def test_conflicting_photo_does_not_resolve_the_claimed_nearby_incident():
    person = incident("person", "FALL_SUSPECTED", -187, 1)
    bench = incident("bench", "VANDALISM", -183, 1)
    result = decide(
        report_at(bench, "벤치가 부서졌어요"),
        [{"visible": ["person"]}],
        {"incidents": [bench, person]},
    )

    assert result["case"] == "TYPE_MISMATCH"
    assert result["linked_incident_id"] is None


# The report is matched against what the CCTV in the search radius show, like the original pipeline.
from simulation import from_cameras  # noqa: E402


def text_decision(event, description):
    return decide(report_at(event, description), [], {"incidents": []})


def test_cctv_scene_matching_the_reported_type_is_linked_even_far_from_the_pin():
    fall = incident("fall", "FALL_SUSPECTED", -100, 60)
    trash = incident("trash", "ILLEGAL_DUMPING", -120, 40)
    report = report_at(incident("pin", "OTHER", -100, 0), "사람이 쓰러져 있어요")
    result = from_cameras(report, decide(report, [], {"incidents": []}), [trash, fall])

    assert result["case"] == "MATCH"
    assert result["linked_incident_ids"] == ["fall"]


def test_report_without_a_type_groups_every_scene_the_cctv_show():
    one = incident("one", "FALL_SUSPECTED", 0, 0)
    two = incident("two", "ILLEGAL_DUMPING", 10, 0)
    report = report_at(one, "")
    result = from_cameras(report, decide(report, [], {"incidents": []}), [one, two])

    assert result["case"] == "MULTIPLE"
    assert set(result["linked_incident_ids"]) == {"one", "two"}


def test_cctv_showing_only_another_type_is_not_linked():
    trash = incident("trash", "ILLEGAL_DUMPING", 0, 0)
    report = report_at(trash, "사람이 쓰러져 있어요")
    result = from_cameras(report, decide(report, [], {"incidents": []}), [trash])

    assert result["case"] == "TYPE_MISMATCH"
    assert result["linked_incident_ids"] == []


def test_photo_decision_is_kept():
    person = incident("person", "FALL_SUSPECTED", -187, 1)
    report = report_at(person, "")
    decided = decide(report, [{"visible": ["person"]}], {"incidents": [person]})
    assert from_cameras(report, decided, []) is decided
