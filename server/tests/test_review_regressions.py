import math, time
from datetime import datetime, timedelta, timezone
from pathlib import Path
import pytest
from demo_catalog import geo, visible_incidents
from world import WorldStore, generate_world, now
from simulation import decide
from models import ReportInput, RadiusInput


def report(x, z, text=""):
    lat, lng = geo(x, z)
    return {"latitude": lat, "longitude": lng, "description": text, "details": ""}


def test_unknown_text_is_not_other_incident():
    world = generate_world(3)
    event = next(e for e in world["incidents"] if e["type"] == "OTHER")
    decision = decide(
        report(event["position"]["x"], event["position"]["z"], "abcdefg"), [], world
    )
    assert decision["linked_incident_id"] is None


def test_photo_alone_can_match_visible_incident_50m_away():
    world = generate_world(3)
    event = world["incidents"][0]
    pose = {
        "x": event["position"]["x"] - 50,
        "y": 1.7,
        "z": event["position"]["z"],
        "yaw": math.pi / 2,
        "pitch": 0,
        "range": 60,
    }
    visible = [e["id"] for e in visible_incidents(pose, world)]
    assert event["id"] in visible
    decision = decide(report(pose["x"], pose["z"]), [{"visible": [event["id"]]}], world)
    assert (
        decision["linked_incident_id"] == event["id"]
        and decision["case"] == "PHOTO_MATCH"
    )


def test_small_radius_is_rejected_not_silently_expanded():
    with pytest.raises(ValueError):
        RadiusInput(radius_m=1)
    with pytest.raises(ValueError):
        ReportInput(latitude=35, longitude=129, radius_m=1)


def test_recording_ranges_exclude_offline_gap(tmp_path):
    world = WorldStore(tmp_path / "w.sqlite3")
    start = world.first_time()
    world.close()
    time.sleep(0.05)
    gap = now()
    time.sleep(0.05)
    resumed = WorldStore(tmp_path / "w.sqlite3")
    end = now()
    ranges = resumed.recording_ranges(start, end)
    assert len(ranges) == 2
    assert not any(
        datetime.fromisoformat(r["start"])
        <= datetime.fromisoformat(gap)
        <= datetime.fromisoformat(r["start"]) + timedelta(seconds=r["duration"])
        for r in ranges
    )


def test_reset_preserves_settings(tmp_path):
    world = WorldStore(tmp_path / "w.sqlite3")
    first = world.load()
    world.patch_controls(first["generation"], {"settings": {"sound": True}})
    assert world.reset(first["generation"])["settings"]["sound"] is True


def test_close_rolls_back_report_and_city_together(tmp_path, monkeypatch):
    from store import Store

    path = tmp_path / "atomic.sqlite3"
    store = Store(path)
    world = WorldStore(path)
    state = world.load()
    row = store.create_report(
        ReportInput(latitude=35, longitude=129), "tester", "reporter", analysis=None
    )
    persist = world._persist

    def interrupted(db, history=False):
        if any(e["status"] == "resolved" for e in world.state["incidents"]):
            raise RuntimeError("simulated interruption")
        persist(db, history)

    monkeypatch.setattr(world, "_persist", interrupted)
    with pytest.raises(RuntimeError):
        world.complete_report(
            store,
            row["report_id"],
            "tester",
            "",
            [state["incidents"][0]["id"]],
            state["generation"],
        )
    assert not (store.detail(row["report_id"]).get("review") or {}).get("closed_at")
    assert world.load()["incidents"][0]["status"] == "active"


def test_pipeline_window_and_independent_benchmark(tmp_path, monkeypatch):
    from dataclasses import replace
    from config import load_settings
    from store import Store
    from demo_runtime import DemoAdapter
    from simulation import Pipeline
    from demo_catalog import SCENARIO

    settings = replace(
        load_settings(),
        database_path=tmp_path / "pipeline.sqlite3",
        worker_enabled=False,
    )
    store = Store(settings.database_path)
    adapter = DemoAdapter(settings)
    state = adapter.world.load()
    event = state["incidents"][0]
    time.sleep(0.55)
    values = report(
        event["position"]["x"], event["position"]["z"], SCENARIO[event["type"]]["label"]
    )
    row = store.create_report(
        ReportInput(**values, location_kind="demo", radius_m=100),
        "tester",
        "reporter",
        analysis=None,
    )
    from models import AnalyzeInput

    store.request_analysis(
        row["report_id"], AnalyzeInput(mode="benchmark", duration=2).model_dump()
    )
    requests = []

    class FakeRenderer:
        def render_clip(self, request):
            requests.append(request)
            path = tmp_path / "fake.mp4"
            path.write_bytes(b"test")
            return dict(
                path=path,
                first_frame=b"jpeg",
                measured_duration=request["duration"],
                bytes=4,
                sha256="0" * 64,
            )

    adapter.renderer = FakeRenderer()
    monkeypatch.setattr("simulation.time.sleep", lambda _: None)
    result = Pipeline(settings, store, adapter).run(store.claim_job())
    assert result["decision"]["linked_incident_id"] == event["id"]
    selected = next(c for c in result["cameras"] if c.get("focus"))
    assert selected["window"]["start"] == requests[0]["start_utc"]
    assert selected["window"]["duration"] == requests[0]["duration"] < 2
    benchmark = result["benchmark"]
    assert benchmark["all"]["seconds"] > 0 and benchmark["selective"]["seconds"] > 0
    assert benchmark["all"]["frames"] == sum(
        c["all"]["processed_frames"] for c in result["cameras"]
    )
    assert all(c["all"] is not c["scan"] for c in result["cameras"])
    assert benchmark["same_selection"] == (
        benchmark["all"]["selected"] == benchmark["selective"]["selected"]
    )
    # A timestamp outside all recorded ranges must never fall back to the present scene.
    old = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    invalid = store.create_report(
        ReportInput(**values, occurred_at=old), "tester", "reporter", analysis=None
    )
    store.request_analysis(invalid["report_id"], AnalyzeInput(duration=2).model_dump())
    unavailable = Pipeline(settings, store, adapter).run(store.claim_job())
    assert unavailable["outcome"] == "RECORDING_UNAVAILABLE"
    assert unavailable["decision"]["linked_incident_id"] is None
    # One clip per selected camera; the unavailable run must not request any more.
    assert len(requests) == len(result["selected_camera_ids"]) > 1


def test_two_simultaneous_resets_only_reset_once(tmp_path, monkeypatch):
    from dataclasses import replace
    from concurrent.futures import ThreadPoolExecutor
    import threading
    from fastapi.testclient import TestClient
    from app import create_app
    from config import load_settings

    application = create_app(
        replace(
            load_settings(),
            database_path=tmp_path / "reset.sqlite3",
            worker_enabled=False,
        )
    )
    with TestClient(application) as client:
        generation = client.get("/api/v1/demo/world").json()["generation"]
        original = application.state.adapter.world.check
        barrier = threading.Barrier(2)
        counter = 0
        lock = threading.Lock()

        def simultaneous(gen):
            nonlocal counter
            original(gen)
            with lock:
                counter += 1
                number = counter
            if number <= 2:
                barrier.wait(timeout=5)

        monkeypatch.setattr(application.state.adapter.world, "check", simultaneous)
        with ThreadPoolExecutor(2) as pool:
            results = list(
                pool.map(
                    lambda _: client.post(
                        "/api/v1/demo/reset",
                        json={"generation": generation, "confirm": True},
                    ).status_code,
                    range(2),
                )
            )
        assert sorted(results) == [200, 409]


def test_capture_finishing_after_reset_is_rejected(tmp_path, monkeypatch):
    from dataclasses import replace
    import io, json
    from PIL import Image
    from fastapi.testclient import TestClient
    from starlette.datastructures import UploadFile
    from app import create_app
    from config import load_settings

    application = create_app(
        replace(
            load_settings(),
            database_path=tmp_path / "upload.sqlite3",
            worker_enabled=False,
        )
    )
    with TestClient(application) as client:
        world = application.state.adapter.world
        state = world.load()
        original = UploadFile.read

        async def interrupted(upload, size=-1):
            body = await original(upload, size)
            if size == 100 * 1024**2 + 1:
                world.reset(state["generation"])
            return body

        monkeypatch.setattr(UploadFile, "read", interrupted)
        photo = io.BytesIO()
        Image.new("RGB", (4, 4)).save(photo, format="JPEG")
        response = client.post(
            "/api/v1/demo/captures",
            files={"file": ("test.jpg", photo.getvalue(), "image/jpeg")},
            data={
                "view": json.dumps(
                    {
                        "generation": state["generation"],
                        "captured_at": now(),
                        "pose": state["player"],
                        "fov": 75,
                    }
                )
            },
        )
        assert response.status_code == 409
        with world.connect() as db:
            assert db.execute("SELECT count(*) FROM demo_captures").fetchone()[0] == 0


def test_phone_list_includes_admin_completion(tmp_path):
    from dataclasses import replace
    from fastapi.testclient import TestClient
    from app import create_app
    from config import load_settings

    settings = replace(
        load_settings(), database_path=tmp_path / "list.sqlite3", worker_enabled=False
    )
    application = create_app(settings)
    with TestClient(application) as client:
        row = application.state.store.create_report(
            ReportInput(latitude=35, longitude=129), "tester", "reporter", analysis=None
        )
        application.state.store.review(row["report_id"], "close", "tester", "done")
        response = client.get(
            "/api/v1/admin/reports",
            headers={"Authorization": "Bearer " + next(iter(settings.tokens))},
        )
        assert response.status_code == 200
        summary = response.json()["reports"][0]
        assert summary["review"]["closed_at"]
        assert "selected_camera_ids" in summary and "outcome" in summary


def test_late_download_audit_does_not_restore_reset_records(tmp_path):
    from store import Store

    path = tmp_path / "audit.sqlite3"
    store = Store(path)
    world = WorldStore(path)
    row = store.create_report(
        ReportInput(latitude=35, longitude=129), "tester", "reporter", analysis=None
    )
    world.reset(world.load()["generation"])
    store.audit("evidence_view_requested", "tester", row["report_id"], "old")
    assert store.audit_events(row["report_id"]) == []


def test_close_resolves_every_candidate_shown_to_admin(tmp_path):
    from simulation import close_targets
    from store import Store

    path = tmp_path / "close.sqlite3"
    store, world = Store(path), WorldStore(path)
    state = world.load()
    a, b = state["incidents"][:2]
    assert close_targets({"linked_incident_id": None, "nearby": [a, b]}) == [a["id"], b["id"]]
    assert close_targets({"linked_incident_id": a["id"], "nearby": [a]}) == [a["id"]]
    assert close_targets({}) == []
    row = store.create_report(
        ReportInput(latitude=35, longitude=129), "tester", "reporter", analysis=None
    )
    world.complete_report(
        store, row["report_id"], "tester", "", [a["id"], b["id"]], state["generation"]
    )
    status = {e["id"]: e["status"] for e in world.load()["incidents"]}
    assert status[a["id"]] == status[b["id"]] == "resolved"
