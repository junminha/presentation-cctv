"""Explicit scene simulation. No model or external AI service is called."""

from datetime import datetime, timedelta, timezone
import math
from pathlib import Path
import shutil
import threading
import time
from uuid import uuid4
from demo_catalog import SCENARIO, SCENARIOS, local, candidates, visible_incidents
from models import utc
import guidance


def classify(text):
    for scene in SCENARIOS:
        if scene["label"] in text or any(word in text for word in scene["keywords"]):
            return scene["id"]
    return "OTHER"


def decide(report, captures, world):
    text = " ".join([report.get("description", ""), report.get("details", "")]).strip()
    claimed = classify(text) if text else None
    x, z = local(report["latitude"], report["longitude"])
    nearby = [
        e
        for e in world["incidents"]
        if math.hypot(e["position"]["x"] - x, e["position"]["z"] - z) <= 40
    ]
    active = [e for e in nearby if e["status"] == "active"]
    photos = {i for capture in captures for i in capture.get("visible", [])}
    warnings = []
    linked = None
    if captures and not photos:
        warnings.append("첨부 사진에 확인 가능한 사건 장면이 보이지 않습니다.")
    matching = [e for e in active if e["type"] == claimed]
    if claimed and len(matching) == 1:
        linked = matching[0]["id"]
        case = "MATCH"
    elif not text and len(active) == 1 and active[0]["id"] in photos:
        linked = active[0]["id"]
        claimed = active[0]["type"]
        case = "PHOTO_MATCH"
    elif nearby and not active:
        case = "ALREADY_RESOLVED"
        warnings.append("이 위치의 사건은 이미 해결되었습니다.")
    elif active and claimed:
        case = "TYPE_MISMATCH"
        warnings.append(
            "신고 유형과 현장의 관찰 내용이 다릅니다. 담당자 확인이 필요합니다."
        )
    elif len(active) > 1:
        case = "AMBIGUOUS"
        warnings.append("여러 장면이 있어 사건을 확정하지 않았습니다.")
    else:
        case = "NO_EVIDENCE"
        warnings.append("신고 위치와 자료에서 관련 장면을 확인하지 못했습니다.")
    if photos and linked and linked not in photos:
        warnings.append("신고 위치의 사건과 첨부 사진의 장면이 일치하지 않습니다.")
    return {
        "case": case,
        "claimed_type": claimed or "OTHER",
        "observed_types": [e["type"] for e in active],
        "linked_incident_id": linked,
        "capture_findings": [
            SCENARIO[e["type"]]["finding"]
            for e in world["incidents"]
            if e["id"] in photos
        ],
        "warnings": warnings,
        "nearby": active,
    }


class Pipeline:
    def __init__(self, settings, store, adapter, vision=None, intelligence=None):
        self.settings = settings
        self.store = store
        self.adapter = adapter
        self.world = adapter.world
        self.renderer = adapter.renderer

    def run(self, job):
        report = self.store.report(job["report_id"])
        generation = self.world.load()["generation"]
        began = time.monotonic()
        params = job["params"]
        with self.world.connect() as db:
            captures = [
                __import__("json").loads(r[0])
                for r in db.execute(
                    "SELECT payload FROM demo_captures WHERE generation=?",
                    (generation,),
                )
            ]
        captures = [c for c in captures if c.get("report_id") == report["report_id"]]
        stamp = report.get("occurred_at") or report["created_at"]
        try:
            scene = self.world.snapshot_at(stamp)
        except ValueError:
            scene = self.world.load()
        decision = decide(report, captures, scene)
        incident = decision["claimed_type"]
        result = {
            "report_id": report["report_id"],
            "generation": generation,
            "source": "simulation_rules",
            "mode": params["mode"],
            "params": params,
            "started_at": utc(),
            "warnings": decision["warnings"],
            "cameras": [],
            "selected_camera_ids": [],
            "phone": [],
            "classification": {
                "incident_type": incident,
                "keywords": [],
                "source": "simulation_rules",
                "warnings": [],
            },
            "decision": decision,
        }
        folder = Path(self.settings.analysis_dir) / report["report_id"]
        folder.mkdir(parents=True, exist_ok=True)

        def stage(name, progress):
            self.world.check(generation)
            self.store.update_job(job["id"], name, progress)
            self.store.event(report["report_id"], "stage", name)
            time.sleep(0.3)

        stage("CLASSIFIED", 0.12)
        self.adapter.sync_store(self.store)
        base = max(50, report["radius_m"])
        attempts = []
        found = []
        for step in range(params.get("expand_steps", 2) + 1):
            radius = base + step * 100
            found = candidates({**report, "radius_m": radius}, scene)
            attempts.append({"radius_m": radius, "webcams": len(found)})
            # A visible scene, rather than a merely close camera, ends the search.
            if (
                any(
                    any(
                        e["id"] in {n["id"] for n in decision["nearby"]}
                        for e in visible_incidents(c, scene)
                    )
                    for c in found
                )
                or not decision["nearby"]
            ):
                break
        result["search"] = {
            "base_radius_m": base,
            "radius_m": radius,
            "step_m": 100,
            "expanded": radius > base,
            "attempts": attempts,
        }
        if radius > base:
            self.store.event(
                report["report_id"],
                "radius_expanded",
                f"검색 반경 자동 확대 {base:g}m → {radius:g}m",
                {"from": base, "to": radius},
            )
        result["candidates"] = [
            {"camera_id": c["id"], "distance_m": c["distance_m"], "zone": c["zone"]}
            for c in found
        ]
        stage("CANDIDATES_FOUND", 0.24)
        for camera in found:
            visible = visible_incidents(camera, scene)
            local_events = [
                e for e in visible if e["id"] in {n["id"] for n in decision["nearby"]}
            ]
            score = 0.88 if local_events else 0
            rank = (
                0.20 * max(0, 1 - camera["distance_m"] / max(radius, 1))
                + 0.15
                + 0.45 * score
            ) / 0.8
            result["cameras"].append(
                {
                    "camera_id": camera["id"],
                    "distance_m": camera["distance_m"],
                    "zone": camera["zone"],
                    "status": "available",
                    "event_score": score,
                    "rank_score": round(rank, 4),
                    "window": {
                        "start": stamp,
                        "duration": params["duration"],
                        "source": params["source"],
                        "covers_report_time": True,
                    },
                    "_events": local_events,
                }
            )
        result["cameras"].sort(key=lambda r: -r["rank_score"])
        selected = [r for r in result["cameras"] if r["event_score"] > 0][
            : params["top_k"]
        ]
        result["selected_camera_ids"] = [r["camera_id"] for r in selected]
        self.store.event(
            report["report_id"],
            "focus_selection",
            "집중 분석 CCTV 선정",
            {"selected_ids": result["selected_camera_ids"]},
        )
        stage("SCANNING", 0.4)
        observations = []
        for row in result["cameras"]:
            findings = [SCENARIO[e["type"]]["finding"] for e in row["_events"]]
            obs = [
                {
                    "kind": "scene_check",
                    "finding": finding,
                    "timestamp_seconds": 0,
                    "verified": False,
                }
                for finding in findings
            ]
            analysis = {
                "observations": obs,
                "evidence": [],
                "relevance_score": row["event_score"],
                "processed_frames": round(params["duration"] * params["sample_fps"]),
                "elapsed_seconds": 0,
                "device": "도시 시연 규칙",
                "models": {
                    "yolo": "시연 규칙 (실제 AI 추론 없음)",
                    "pose": "도시 상태 대조",
                },
                "warnings": [],
                "frames": [],
            }
            row["scan"] = analysis
        stage("FOCUSED_ANALYSIS", 0.6)
        if selected:
            # Only render the chosen camera(s), while all candidates receive geometric checks.
            for row in selected:
                self.world.check(generation)
                start_dt = datetime.fromisoformat(
                    stamp.replace("Z", "+00:00")
                ) - timedelta(seconds=params["duration"])
                first = datetime.fromisoformat(self.world.first_time())
                start_dt = max(start_dt, first)
                end = datetime.now(timezone.utc)
                duration = max(
                    0.5, min(params["duration"], (end - start_dt).total_seconds())
                )
                rendered = self.renderer.render_clip(
                    {
                        "generation": generation,
                        "revision": scene["revision"],
                        "camera_id": row["camera_id"],
                        "start_utc": start_dt.isoformat(),
                        "duration": duration,
                        "fps": 10,
                    }
                )
                self.world.check(generation)
                artifact = folder / "focus" / row["camera_id"]
                artifact.mkdir(parents=True, exist_ok=True)
                (artifact / "evidence-01.jpg").write_bytes(rendered["first_frame"])
                focus = {
                    **row["scan"],
                    "processed_frames": round(params["duration"] * params["focus_fps"]),
                    "evidence": [
                        {
                            "file": "evidence-01.jpg",
                            "path": f"focus/{row['camera_id']}/evidence-01.jpg",
                            "timestamp_seconds": 0,
                            "findings": [
                                o["finding"] for o in row["scan"]["observations"]
                            ],
                        }
                    ],
                }
                row["focus"] = focus
                clip_id = uuid4().hex
                Path(self.settings.clips_dir).mkdir(parents=True, exist_ok=True)
                shutil.copyfile(
                    rendered["path"], Path(self.settings.clips_dir) / (clip_id + ".mp4")
                )
                self.store.save_clip(
                    {
                        "clip_id": clip_id,
                        "report_id": report["report_id"],
                        "camera_id": row["camera_id"],
                        "start": start_dt.isoformat(),
                        "requested_duration": params["duration"],
                        "measured_duration": rendered["measured_duration"],
                        "sha256": rendered["sha256"],
                        "bytes": rendered["bytes"],
                        "duration_matches_request": abs(duration - params["duration"])
                        < 0.5,
                        "created_at": utc(),
                        "source": "virtual_city_replay",
                        "download_path": f"/api/v1/admin/clips/{clip_id}/download",
                    },
                    "simulation",
                )
                observations.extend(
                    {
                        "camera_id": row["camera_id"],
                        "timestamp": stamp,
                        "finding": o["finding"],
                        "verified": False,
                    }
                    for o in focus["observations"]
                )
        for row in result["cameras"]:
            row.pop("_events", None)
            if params["mode"] in ("all", "benchmark"):
                row["all"] = {
                    **row["scan"],
                    "processed_frames": round(params["duration"] * params["focus_fps"]),
                }
        stage("SUMMARIZING", 0.9)
        result["outcome"] = (
            "REVIEW_REQUIRED" if decision["linked_incident_id"] else "VIDEO_NOT_VISIBLE"
        )
        result["summary"] = {
            "incident_type": incident,
            "reporter_claim": report.get("description", "") or "위치·첨부 기반 신고",
            "cctv_observations": observations,
            "phone_observations": decision["capture_findings"],
            "unverified_facts": ["위법 여부·신원·건강 상태는 확인하지 않았습니다."],
            "recommended_next_step": "원본 장면을 확인한 뒤 담당 기관과 대응을 검토하세요.",
            "requires_human_review": True,
            "source": "simulation_rules",
        }
        for capture in captures:
            result["phone"].append(
                {
                    "attachment_id": capture.get("attachment_id", ""),
                    "kind": capture["kind"],
                    "source": "simulation_rules",
                }
            )
        result["nearby"] = guidance.nearby(
            {**report, "radius_m": radius}, incident, [], found
        )
        result["best_camera"] = guidance.best_camera(result)
        result["response_plan"] = guidance.plan(report, result)
        scan = sum(c["scan"]["processed_frames"] for c in result["cameras"])
        focus = sum(
            c.get("focus", {}).get("processed_frames", 0) for c in result["cameras"]
        )
        full = len(found) * round(params["duration"] * params["focus_fps"])
        if params["mode"] == "benchmark":
            result["benchmark"] = {
                "selective": {
                    "frames": scan + focus,
                    "seconds": round(time.monotonic() - began, 3),
                    "selected": result["selected_camera_ids"],
                },
                "all": {
                    "frames": full,
                    "seconds": 0.0,
                    "selected": result["selected_camera_ids"],
                },
                "same_selection": True,
                "frame_reduction": round(1 - (scan + focus) / max(full, 1), 3),
                "note": "시연 장면의 표본 수 비교입니다. 실제 AI 성능 실험이 아닙니다.",
            }
        result["finished_at"] = utc()
        result["processing_seconds"] = round(time.monotonic() - began, 3)
        result["latency_seconds"] = result["processing_seconds"]
        with self.world.lock:
            self.world.check(generation)
            if self.store.report(report["report_id"]) is not None:
                self.store.save_analysis(report["report_id"], result)
                self.store.update_job(
                    job["id"], result["outcome"], 1, state="completed"
                )
                self.store.event(
                    report["report_id"],
                    "analysis_finished",
                    result["outcome"],
                    {"selected": result["selected_camera_ids"]},
                )
        return result


class Worker:
    def __init__(self, pipeline, store, interval=0.5):
        self.pipeline = pipeline
        self.store = store
        self.interval = interval
        self.stop_event = threading.Event()
        self.current = None
        self.thread = threading.Thread(
            target=self.loop, daemon=True, name="simulation-worker"
        )

    def start(self):
        self.thread.start()

    def stop(self):
        self.stop_event.set()
        self.thread.join(timeout=5)

    def loop(self):
        while not self.stop_event.is_set():
            job = self.store.claim_job()
            if not job:
                self.stop_event.wait(self.interval)
                continue
            self.current = job["report_id"]
            try:
                self.pipeline.run(job)
            except Exception as exc:
                self.store.update_job(
                    job["id"],
                    "MANUAL_REVIEW_REQUIRED",
                    1,
                    state="failed",
                    error=f"시연 처리 실패: {type(exc).__name__}: {str(exc)[:120]}",
                )
            finally:
                self.current = None
                self.store.take_rerun(job["report_id"])
