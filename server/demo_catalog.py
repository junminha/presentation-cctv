import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CITY = json.loads((ROOT / "shared/city.json").read_text(encoding="utf-8"))
LEGACY_CITY = json.loads((ROOT / "shared/city-v1.json").read_text(encoding="utf-8"))
SCENARIOS = json.loads((ROOT / "shared/scenarios.json").read_text(encoding="utf-8"))
SCENARIO = {s["id"]: s for s in SCENARIOS}
CAMERA_IDS = tuple(c["id"] for c in CITY["cameras"])


def geo(x, z):
    return 35.1336 - z / 111320, 129.103 + x / (
        111320 * math.cos(math.radians(35.1336))
    )


def local(latitude, longitude):
    return (longitude - 129.103) * 111320 * math.cos(math.radians(35.1336)), (
        35.1336 - latitude
    ) * 111320


def blocked(a, b, city=None):
    for box in (city or CITY)["buildings"]:
        angle = box.get("rotation", 0)
        c, s = math.cos(angle), math.sin(angle)

        def transformed(p):
            dx, dz = p["x"] - box["x"], p["z"] - box["z"]
            return {"x": c * dx - s * dz, "z": s * dx + c * dz}

        start, end = transformed(a), transformed(b)
        lo, hi = 0.0, 1.0
        for axis, half in [("x", box["w"] / 2), ("z", box["d"] / 2)]:
            delta = end[axis] - start[axis]
            if abs(delta) < 1e-8:
                if not -half <= start[axis] <= half:
                    lo = 2
                    break
            else:
                x, y = (-half - start[axis]) / delta, (half - start[axis]) / delta
                lo, hi = max(lo, min(x, y)), min(hi, max(x, y))
        if lo <= hi and hi > 0.02 and lo < 0.98:
            return True
    return False


def visible_incidents(view, world):
    if view.get("kind") == "image":
        return photo_subjects(view, world)
    pose = view.get("pose", view)
    result = []
    for event in world["incidents"]:
        if event["status"] != "active":
            continue
        p = event["position"]
        dx, dz = p["x"] - pose["x"], p["z"] - pose["z"]
        distance = math.hypot(dx, dz)
        angle = (math.atan2(dx, dz) - pose.get("yaw", 0) + math.pi) % (
            2 * math.pi
        ) - math.pi
        vertical = math.atan2(0.8 - pose.get("y", 1.7), max(distance, 0.1)) - pose.get(
            "pitch", 0
        )
        horizontal = math.radians(view.get("fov", pose.get("fov", 75))) / 2
        vertical_half = math.atan(
            math.tan(horizontal) / (view.get("width", 640) / view.get("height", 360))
        )
        if (
            distance < pose.get("range", view.get("range", 120))
            and abs(angle) < horizontal
            and abs(vertical) < vertical_half + 0.05
            and not blocked(
                pose, p, LEGACY_CITY if world.get("city_version") == "1.0" else CITY
            )
        ):
            result.append({**event, "distance_m": round(distance, 2)})
    return result


def photo_subjects(view, world):
    """Project incident centers into the photographed perspective, then compare prominence."""
    pose = view.get("pose", view)
    yaw, pitch = pose.get("yaw", 0), pose.get("pitch", 0)
    sin_yaw, cos_yaw = math.sin(yaw), math.cos(yaw)
    sin_pitch, cos_pitch = math.sin(pitch), math.cos(pitch)
    tan_horizontal = math.tan(math.radians(view.get("fov", 107.5) / 2))
    tan_vertical = tan_horizontal * view.get("height", 360) / view.get("width", 640)
    city = LEGACY_CITY if world.get("city_version") == "1.0" else CITY
    subject_heights = {"FALL_SUSPECTED": 0.25, "POTHOLE": 0.06, "VANDALISM": 0.45}
    subjects = []
    for event in world["incidents"]:
        if event["status"] != "active":
            continue
        point = event["position"]
        dx, dz = point["x"] - pose["x"], point["z"] - pose["z"]
        distance = math.hypot(dx, dz)
        if distance >= pose.get("range", view.get("range", 120)):
            continue
        height = point.get("y", 0) + subject_heights.get(event["type"], 0.8)
        dy = height - pose.get("y", 1.7)
        ahead = sin_yaw * dx + cos_yaw * dz
        depth = cos_pitch * ahead + sin_pitch * dy
        if depth <= 0.1:
            continue
        u = (cos_yaw * dx - sin_yaw * dz) / (depth * tan_horizontal)
        v = (cos_pitch * dy - sin_pitch * ahead) / (depth * tan_vertical)
        if abs(u) > 1 or abs(v) > 1 or blocked(pose, point, city):
            continue
        center_distance = math.hypot(u, v)
        # Depth estimates on-screen size. Off-center and similarly sized subjects need review.
        cost = depth * (1 + 4 * center_distance**2)
        subjects.append(
            (cost, center_distance, {**event, "distance_m": round(distance, 2)})
        )
    subjects.sort(key=lambda subject: subject[0])
    if (
        len(subjects) > 1
        and subjects[0][1] <= 0.6
        and 2 * subjects[0][0] <= subjects[1][0]
    ):
        return [subjects[0][2]]
    return [event for _, _, event in subjects]


def camera_rows():
    return [
        {
            **c,
            "latitude": geo(c["x"], c["z"])[0],
            "longitude": geo(c["x"], c["z"])[1],
            "kind": "demo",
            "approved": True,
            "online": True,
            "recording": True,
            "fresh": True,
            "demo_source": True,
        }
        for c in CITY["cameras"]
    ]


def candidates(report, world):
    x, z = local(report["latitude"], report["longitude"])
    return sorted(
        [
            {**c, "distance_m": round(math.hypot(c["x"] - x, c["z"] - z), 2)}
            for c in camera_rows()
            if math.hypot(c["x"] - x, c["z"] - z) <= report["radius_m"]
        ],
        key=lambda c: c["distance_m"],
    )
