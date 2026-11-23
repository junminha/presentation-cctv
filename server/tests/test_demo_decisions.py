from world import generate_world
from demo_catalog import SCENARIO, geo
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
