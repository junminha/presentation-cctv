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


def test_demo_socket_origin_and_reset_folder_scope(tmp_path):
    import pytest
    from starlette.websockets import WebSocketDisconnect

    settings = replace(
        load_settings(), database_path=tmp_path / "demo.sqlite3", worker_enabled=False
    )
    with TestClient(create_app(settings)) as client:
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect(
                "/ws/v1/demo", headers={"origin": "https://evil.example"}
            ) as socket:
                socket.receive_json()
        with client.websocket_connect(
            "/ws/v1/demo", headers={"origin": "http://127.0.0.1:4310"}
        ) as socket:
            old = socket.receive_json()["world"]["generation"]
        sessions = tmp_path / "sessions"
        assert (sessions / old).is_dir()
        current = client.post(
            "/api/v1/demo/reset", json={"generation": old, "confirm": True}
        ).json()["generation"]
        assert not (sessions / old).exists() and (sessions / current).is_dir()


def test_capture_rejects_malformed_view(tmp_path):
    settings = replace(
        load_settings(), database_path=tmp_path / "demo.sqlite3", worker_enabled=False
    )
    jpeg = b"\xff\xd8\xff\xe0" + b"\x00" * 60
    with TestClient(create_app(settings)) as client:
        generation = client.get("/api/v1/demo/world").json()["generation"]
        for view in ["not json", "[]", '{"generation": "%s"}' % generation,
                     '{"generation": "%s", "captured_at": "yesterday"}' % generation]:
            response = client.post(
                "/api/v1/demo/captures",
                files={"file": ("a.jpg", jpeg, "image/jpeg")},
                data={"view": view},
            )
            assert response.status_code == 422, (view, response.text)
