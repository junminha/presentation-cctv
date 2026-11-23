import asyncio
from datetime import datetime, timedelta, timezone
import io
import json
from pathlib import Path
import shutil
import time
from uuid import uuid4
from fastapi import (
    HTTPException,
    Request,
    UploadFile,
    File,
    Form,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.responses import Response
from pydantic import BaseModel
from starlette.datastructures import UploadFile as StarletteUpload
from adapter import AdapterError
from clips import Clips as OriginalClips
from models import CameraSnapshot, utc, LocationInput, AnalyzeInput, ReportInput
from world import WorldStore
from demo_catalog import CITY, camera_rows, visible_incidents, geo, local
from renderer import Renderer
from intelligence import Intelligence as OriginalIntelligence


class DemoIntelligence(OriginalIntelligence):
    def status(self):
        return {
            "configured": False,
            "model": "simulation_rules",
            "transcription_model": "browser",
        }

    def classify(self, description, details=""):
        from simulation import classify

        return {
            "incident_type": classify(description + " " + details),
            "keywords": [],
            "source": "simulation_rules",
            "warnings": [],
        }

    def recommend_agencies(self, report, analysis):
        import dispatch

        return {
            **dispatch.local_recommend(report, analysis),
            "source": "simulation_rules",
            "warnings": [],
        }


class DemoAdapter:
    def __init__(self, settings, http=None):
        self.world = WorldStore(settings.database_path)
        self.renderer = Renderer(self.world)
        self.settings = settings
        root = (
            settings.database_path.parent / "sessions" / self.world.load()["generation"]
        )
        for field, name in [
            ("analysis_dir", "analysis"),
            ("clips_dir", "clips"),
            ("attachments_dir", "attachments"),
        ]:
            folder = root / name
            folder.mkdir(parents=True, exist_ok=True)
            object.__setattr__(settings, field, folder)

    def cameras(self):
        return [
            CameraSnapshot(id=c["id"], name=c["name"], online=True, recording=True)
            for c in CITY["cameras"]
        ]

    def sync_store(self, store):
        store.sync(self.cameras())
        for c in camera_rows():
            store.locate(
                c["id"],
                LocationInput(
                    latitude=c["latitude"],
                    longitude=c["longitude"],
                    kind="demo",
                    approved=True,
                    zone=c["zone"],
                ),
            )

    def health(self):
        return {
            "disk_free_gb": round(
                shutil.disk_usage(self.settings.database_path.parent).free / 1024**3, 2
            ),
            "disk_low": False,
            "cameras": [c.model_dump() for c in self.cameras()],
        }

    def recordings(self, camera_id, start, end):
        if camera_id not in {c["id"] for c in CITY["cameras"]}:
            raise AdapterError(404, "카메라 없음")
        first = datetime.fromisoformat(self.world.first_time())
        a = max(datetime.fromisoformat(start.replace("Z", "+00:00")), first)
        b = min(
            datetime.fromisoformat(end.replace("Z", "+00:00")),
            datetime.now(timezone.utc),
        )
        return {
            "camera_id": camera_id,
            "ranges": (
                [{"start": utc(a), "duration": (b - a).total_seconds()}]
                if b > a
                else []
            ),
            "source": "virtual_city_replay",
        }


class DemoClips(OriginalClips):
    def _preserve(self, report, request, actor):
        world = self.adapter.world.load()
        rendered = self.adapter.renderer.render_clip(
            {
                "generation": world["generation"],
                "camera_id": request.camera_id,
                "start_utc": utc(request.start),
                "duration": min(request.duration, 60),
                "fps": 10,
            }
        )
        clip_id = uuid4().hex
        self.folder.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(rendered["path"], self.folder / (clip_id + ".mp4"))
        data = {
            "clip_id": clip_id,
            "report_id": report["report_id"],
            "camera_id": request.camera_id,
            "start": utc(request.start),
            "requested_duration": request.duration,
            "measured_duration": rendered["measured_duration"],
            "sha256": rendered["sha256"],
            "bytes": rendered["bytes"],
            "duration_matches_request": abs(
                request.duration - rendered["measured_duration"]
            )
            < 0.5,
            "created_at": utc(),
            "source": "virtual_city_replay",
            "download_path": f"/api/v1/admin/clips/{clip_id}/download",
        }
        self.store.save_clip(data, actor)
        return data


class DemoVision:
    def __init__(self, settings):
        pass

    def status(self):
        return {
            "models_present": True,
            "device": "simulation_rules",
            "yolo_model": "시연 규칙",
            "pose_model": "도시 장면",
            "cuda_available": False,
            "loaded": True,
        }


def install_demo(app, settings):
    def world():
        return app.state.adapter.world

    def valid(gen):
        try:
            world().check(gen)
        except ValueError as exc:
            raise HTTPException(409, str(exc)) from None

    @app.get("/api/v1/demo/world")
    def get_world():
        return world().load()

    @app.patch("/api/v1/demo/player")
    def player(payload: dict):
        valid(payload.get("generation"))
        try:
            return world().save_player(payload["generation"], payload["pose"])
        except (ValueError, KeyError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.put("/api/v1/demo/controls")
    def controls(payload: dict):
        valid(payload.get("generation"))
        try:
            return world().patch_controls(
                payload["generation"],
                {k: v for k, v in payload.items() if k in ("paused", "settings")},
            )
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from None

    @app.post("/api/v1/demo/reset")
    def reset(payload: dict):
        valid(payload.get("generation"))
        if payload.get("confirm") is not True:
            raise HTTPException(422, "초기화 확인이 필요합니다.")
        with world().lock:
            old = world().load()["generation"]
            current = world().reset(old)
            with app.state.store.connect() as db:
                for table in [
                    "events",
                    "reviews",
                    "analyses",
                    "attachments",
                    "clips",
                    "jobs",
                    "audit_events",
                    "reports",
                    "demo_captures",
                    "demo_requests",
                ]:
                    db.execute(f"DELETE FROM {table}")
            root = settings.database_path.parent / "sessions" / current["generation"]
            for attr, name in [
                ("analysis_dir", "analysis"),
                ("clips_dir", "clips"),
                ("attachments_dir", "attachments"),
            ]:
                path = root / name
                path.mkdir(parents=True, exist_ok=True)
                object.__setattr__(settings, attr, path)
            app.state.analysis_dir = settings.analysis_dir
            app.state.clips.folder = settings.clips_dir
            app.state.attachments.folder = settings.attachments_dir
            from evidence import Evidence

            app.state.evidence = Evidence(
                app.state.store,
                app.state.attachments,
                app.state.clips,
                settings.analysis_dir,
            )
        # Old renderer results cannot be registered after generation changes.
        old_folder = (settings.database_path.parent / "sessions" / old).resolve()
        if old_folder.is_relative_to(
            (settings.database_path.parent / "sessions").resolve()
        ):
            shutil.rmtree(old_folder, ignore_errors=True)
        return current

    @app.post("/api/v1/demo/captures")
    async def capture(file: UploadFile = File(...), view: str = Form(...)):
        data = json.loads(view)
        valid(data.get("generation"))
        body = await file.read(100 * 1024**2 + 1)
        if len(body) > 100 * 1024**2:
            raise HTTPException(413, "자료가 너무 큽니다.")
        from attachments import sniff

        detected = sniff(body[:64], file.content_type)
        if not detected:
            raise HTTPException(415, "지원하지 않는 자료 형식입니다.")
        kind, content_type, extension = detected
        state = world().snapshot_at(data["captured_at"])
        visible = (
            [e["id"] for e in visible_incidents(data, state)]
            if kind in ("image", "video")
            else []
        )
        capture_id = uuid4().hex
        folder = (
            settings.database_path.parent / "sessions" / data["generation"] / "captures"
        )
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / (capture_id + extension)
        path.write_bytes(body)
        metadata = {
            **data,
            "id": capture_id,
            "path": str(path),
            "kind": kind,
            "content_type": content_type,
            "visible": visible,
            "filename": path.name,
        }
        with world().connect() as db:
            db.execute(
                "INSERT INTO demo_captures VALUES(?,?,?)",
                (capture_id, data["generation"], json.dumps(metadata)),
            )
        return {"capture_id": capture_id, "kind": kind}

    @app.post("/api/v1/demo/intake", status_code=201)
    def intake(payload: dict):
        valid(payload.get("generation"))
        generation = payload["generation"]
        request_id = payload.get("request_id") or uuid4().hex
        with world().lock:
            with world().connect() as db:
                row = db.execute(
                    "SELECT report_id FROM demo_requests WHERE id=? AND generation=?",
                    (request_id, generation),
                ).fetchone()
                if row:
                    return app.state.store.detail(row[0])
            values = {k: v for k, v in payload.items() if k in ReportInput.model_fields}
            values["location_kind"] = "demo"
            try:
                report = app.state.store.create_report(
                    ReportInput.model_validate(values),
                    "local-citizen",
                    "reporter",
                    analysis=None,
                )
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from None
            for capture_id in payload.get("capture_ids", []):
                with world().connect() as db:
                    row = db.execute(
                        "SELECT payload FROM demo_captures WHERE id=? AND generation=?",
                        (capture_id, generation),
                    ).fetchone()
                if row:
                    c = json.loads(row[0])
                    upload = StarletteUpload(
                        file=io.BytesIO(Path(c["path"]).read_bytes()),
                        filename=c["filename"],
                        headers={"content-type": c["content_type"]},
                    )
                    attachment = app.state.attachments.save(
                        report,
                        upload,
                        True,
                        {"role": "reporter", "subject": "local-citizen"},
                    )
                    c.update(
                        report_id=report["report_id"],
                        attachment_id=attachment["attachment_id"],
                    )
                    with world().connect() as db:
                        db.execute(
                            "UPDATE demo_captures SET payload=? WHERE id=?",
                            (json.dumps(c), capture_id),
                        )
            with world().connect() as db:
                db.execute(
                    "INSERT INTO demo_requests VALUES(?,?,?)",
                    (request_id, generation, report["report_id"]),
                )
            app.state.store.request_analysis(
                report["report_id"], AnalyzeInput(duration=6).model_dump()
            )
            return app.state.store.detail(report["report_id"])

    @app.post("/api/v1/demo/reports/{report_id}/presentation/skip")
    def skip(report_id: str, payload: dict):
        valid(payload.get("generation"))
        return {"skipped": True}

    @app.websocket("/ws/v1/demo")
    async def updates(socket: WebSocket):
        await socket.accept()
        try:
            while True:
                state = world().load()
                await socket.send_json({"type": "world_changed", "world": state})
                await asyncio.sleep(1)
        except WebSocketDisconnect:
            pass
