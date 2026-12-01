"""City-state simulation: real geometric samples, never a paid AI inference."""

from datetime import datetime, timedelta
import json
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
    return None


def decide(report, captures, world):
    text = " ".join([report.get("description", ""), report.get("details", "")]).strip()
    claimed = classify(text) if text else None
    x, z = local(report["latitude"], report["longitude"])
    photos = {i for capture in captures for i in capture.get("visible", [])}
    nearby = [
        e
        for e in world["incidents"]
        if math.hypot(e["position"]["x"] - x, e["position"]["z"] - z) <= 40
    ]
    active = [
        e
        for e in world["incidents"]
        if e["status"] == "active" and (e in nearby or e["id"] in photos)
    ]
    warnings, linked, group = [], None, []
    if captures and not photos:
        warnings.append("첨부 사진에 확인 가능한 사건 장면이 보이지 않습니다.")
    photo_events = [e for e in active if e["id"] in photos]
    matching = [e for e in (photo_events if photos else active) if e["type"] == claimed]
    # The report does not single out one scene but several were detected: they all belong to this report.
    several = (
        matching if claimed and len(matching) > 1
        else photo_events if len(photo_events) > 1 and not matching
        else active if not claimed and len(active) > 1
        else []
    )
    if several:
        group, case = [e["id"] for e in several], "MULTIPLE"
        warnings.append(
            f"신고 설명만으로 상황을 하나로 정할 수 없어, 감지된 상황 {len(several)}건을 이 신고 하나로 함께 처리합니다."
        )
    elif claimed and len(matching) == 1:
        linked, case = matching[0]["id"], "MATCH"
    elif not text and len(photo_events) == 1:
        linked, claimed, case = (
            photo_events[0]["id"],
            photo_events[0]["type"],
            "PHOTO_MATCH",
        )
    elif nearby and not any(e["status"] == "active" for e in nearby):
        case = "ALREADY_RESOLVED"
        warnings.append("이 위치의 사건은 이미 해결되었습니다.")
    elif active and claimed:
        case = "TYPE_MISMATCH"
        warnings.append(
            "신고 유형과 현장 관찰 내용이 다릅니다. 담당자 확인이 필요합니다."
        )
    elif not text and len(active) == 1:
        case = "LOCATION_MATCH"
        warnings.append(
            "위치에서 관찰 장면을 찾았습니다. 신고 유형과 사건 연결은 담당자 확인이 필요합니다."
        )
    else:
        case = "NO_EVIDENCE"
        warnings.append("신고 내용과 자료만으로 사건을 특정하지 못했습니다.")
    observed = several or photo_events or active
    group = group or ([linked] if linked else [])
    return dict(
        photo_based=bool(photos),
        case=case,
        claimed_type=claimed or (several[0]["type"] if several else "OTHER"),
        observed_types=[e["type"] for e in observed],
        linked_incident_id=group[0] if group else None,
        linked_incident_ids=group,
        capture_findings=[
            SCENARIO[e["type"]]["finding"]
            for e in world["incidents"]
            if e["id"] in photos
        ],
        warnings=warnings,
        nearby=observed,
    )


def from_cameras(report, decision, seen):
    """Like the original pipeline: the report is matched against what the CCTV in the search radius
    actually show. `seen` are the active scenes visible from those cameras."""
    if decision.get("photo_based"):
        return decision  # the attached photo already showed which scene this is
    text = " ".join([report.get("description", ""), report.get("details", "")]).strip()
    claimed = classify(text) if text else None
    same = [e for e in seen if claimed and e["type"] == claimed]
    warnings, group = [], []
    if same:
        group = same
        case = "MATCH" if len(same) == 1 else "MULTIPLE"
        if len(same) > 1:
            warnings.append(f"반경 안 CCTV에서 신고와 같은 상황 {len(same)}건이 보여 이 신고 하나로 함께 처리합니다.")
    elif claimed and seen:
        case = "TYPE_MISMATCH"
        warnings.append("반경 안 CCTV에 신고 내용과 다른 상황만 보입니다. 담당자 확인이 필요합니다.")
    elif not claimed and seen:
        group = seen
        case = "LOCATION_MATCH" if len(seen) == 1 else "MULTIPLE"
        warnings.append(
            "신고 설명만으로 상황을 정할 수 없어, 반경 안 CCTV에 보인 "
            + ("상황으로 연결했습니다." if len(seen) == 1 else f"상황 {len(seen)}건을 이 신고 하나로 함께 처리합니다.")
        )
    elif decision["case"] == "ALREADY_RESOLVED":
        return decision
    else:
        case = "NO_EVIDENCE"
        warnings.append("반경 안 CCTV에서 신고 내용과 같은 장면을 찾지 못했습니다.")
    return dict(
        photo_based=False,
        case=case,
        claimed_type=claimed or (group[0]["type"] if group else "OTHER"),
        observed_types=[e["type"] for e in (group or seen)],
        linked_incident_id=group[0]["id"] if group else None,
        linked_incident_ids=[e["id"] for e in group],
        capture_findings=decision.get("capture_findings", []),
        warnings=[w for w in decision["warnings"] if "첨부" in w] + warnings,
        nearby=group or seen,
    )


def close_targets(decision):
    """Closing means the admin handled the scene shown to them: the linked incident plus every candidate."""
    ids = [decision.get("linked_incident_id"), *(decision.get("linked_incident_ids") or [])] + [
        e["id"] for e in decision.get("nearby") or []
    ]
    return list(dict.fromkeys(i for i in ids if i))


def sample_camera(camera, timeline, targets):
    began = time.perf_counter()
    observations, seen = [], set()
    for offset, snapshot in timeline:
        for event in visible_incidents(camera, snapshot):
            if event["id"] not in targets:
                continue
            seen.add(event["id"])
            observations.append(
                dict(
                    kind="scene_check",
                    finding=SCENARIO[event["type"]]["finding"],
                    timestamp_seconds=round(offset, 3),
                    verified=False,
                )
            )
    return (
        dict(
            observations=observations,
            evidence=[],
            relevance_score=0.88 if seen else 0,
            processed_frames=len(timeline),
            elapsed_seconds=time.perf_counter() - began,
            device="도시 상태의 기하 계산",
            models={"yolo": "시연 규칙 (AI 추론 없음)", "pose": "도시 장면 대조"},
            warnings=[],
            frames=[],
        ),
        seen,
    )


class Pipeline:
    def __init__(self, settings, store, adapter, vision=None, intelligence=None):
        self.settings, self.store, self.adapter = settings, store, adapter
        self.world, self.renderer = adapter.world, adapter.renderer

    def run(self, job):
        report = self.store.report(job["report_id"])
        generation = self.world.load()["generation"]
        began, params = time.monotonic(), job["params"]
        stamp = report.get("occurred_at") or report["created_at"]
        result = dict(
            report_id=report["report_id"],
            generation=generation,
            source="simulation_rules",
            mode=params["mode"],
            params=params,
            started_at=utc(),
            warnings=[],
            cameras=[],
            selected_camera_ids=[],
            phone=[],
        )

        def finish(outcome):
            result.update(
                outcome=outcome,
                finished_at=utc(),
                processing_seconds=round(time.monotonic() - began, 3),
            )
            requested = job.get("requested_at") or result["started_at"]
            result["latency_seconds"] = max(
                0,
                (
                    datetime.fromisoformat(result["finished_at"].replace("Z", "+00:00"))
                    - datetime.fromisoformat(requested.replace("Z", "+00:00"))
                ).total_seconds(),
            )
            with self.world.lock:
                self.world.check(generation)
                if self.store.report(report["report_id"]) is not None:
                    self.store.save_analysis(report["report_id"], result)
                    self.store.update_job(job["id"], outcome, 1, state="completed")
                    self.store.event(
                        report["report_id"],
                        "analysis_finished",
                        outcome,
                        {"selected": result["selected_camera_ids"]},
                    )
            return result

        try:
            scene = self.world.snapshot_at(stamp)
            window = self.world.available_window(stamp, params["duration"])
            if window["duration"] < 0.5:
                raise ValueError("녹화가 준비 중입니다. 잠시 후 다시 분석해 주세요.")
        except ValueError as exc:
            result.update(
                warnings=[str(exc)],
                decision={"case": "RECORDING_UNAVAILABLE", "linked_incident_id": None},
                summary=dict(
                    incident_type="OTHER",
                    reporter_claim=report.get("description", ""),
                    cctv_observations=[],
                    phone_observations=[],
                    unverified_facts=[str(exc)],
                    recommended_next_step="유효한 녹화 시각을 선택하고 다시 분석해 주세요.",
                    requires_human_review=True,
                    source="simulation_rules",
                ),
            )
            return finish("RECORDING_UNAVAILABLE")
        with self.world.connect() as db:
            captures = [
                json.loads(r[0])
                for r in db.execute(
                    "SELECT payload FROM demo_captures WHERE generation=?",
                    (generation,),
                )
            ]
        captures = [c for c in captures if c.get("report_id") == report["report_id"]]
        for capture in captures:
            if capture["kind"] != "image" or capture.get("photo_framing"):
                continue
            try:
                shot = self.world.snapshot_at(
                    capture["captured_at"], capture.get("revision")
                )
            except ValueError:
                capture["visible"] = []
            else:
                capture["visible"] = [
                    event["id"] for event in visible_incidents(capture, shot)
                ]
        decision = decide(report, captures, scene)
        incident = decision["claimed_type"]
        result.update(
            decision=decision,
            warnings=decision["warnings"],
            classification=dict(
                incident_type=incident,
                keywords=[],
                source="simulation_rules",
                warnings=[],
            ),
        )

        def stage(name, progress):
            with self.world.lock:
                self.world.check(generation)
                self.store.update_job(job["id"], name, progress)
                self.store.event(report["report_id"], "stage", name)
            time.sleep(0.3)

        def event(*args):
            with self.world.lock:
                self.world.check(generation)
                self.store.event(*args)

        stage("CLASSIFIED", 0.12)
        self.adapter.sync_store(self.store)
        base, attempts, found = report["radius_m"], [], []
        text = " ".join([report.get("description", ""), report.get("details", "")]).strip()
        claimed = classify(text) if text else None
        photo_ids = set(decision.get("linked_incident_ids") or []) or {e["id"] for e in decision["nearby"]}

        def wanted(event):
            # Search the cameras for the reported situation (or, from a photo, that photo's scene).
            if decision.get("photo_based"):
                return event["id"] in photo_ids
            return not claimed or event["type"] == claimed

        seen = []
        for step in range(params.get("expand_steps", 2) + 1):
            radius = base + step * 100
            found = candidates({**report, "radius_m": radius}, scene)
            attempts.append(dict(radius_m=radius, webcams=len(found)))
            seen = list({e["id"]: e for c in found for e in visible_incidents(c, scene)}.values())
            if any(wanted(e) for e in seen):
                break
        decision = from_cameras(report, decision, seen)
        incident = decision["claimed_type"]
        result.update(decision=decision, warnings=decision["warnings"])
        result["classification"]["incident_type"] = incident
        linked = decision.get("linked_incident_ids") or []
        # Only the scenes this report is about are followed up (a photo with no settled scene: its subjects).
        targets = set(linked) if linked or not decision.get("photo_based") else {e["id"] for e in decision["nearby"]}
        result["search"] = dict(
            base_radius_m=base,
            radius_m=radius,
            step_m=100,
            expanded=radius > base,
            attempts=attempts,
        )
        if radius > base:
            event(
                report["report_id"],
                "radius_expanded",
                f"검색 반경 자동 확대 {base:g}m → {radius:g}m",
                {"from": base, "to": radius},
            )
        result["candidates"] = [
            dict(camera_id=c["id"], distance_m=c["distance_m"], zone=c["zone"])
            for c in found
        ]
        event(
            report["report_id"],
            "search_candidates",
            "검색 반경과 후보 CCTV 확인",
            {"attempts": attempts, "candidates": result["candidates"]},
        )
        stage("CANDIDATES_FOUND", 0.24)

        def timeline(fps):
            start = datetime.fromisoformat(window["start"].replace("Z", "+00:00"))
            offsets = [
                min(window["duration"], i / fps)
                for i in range(max(1, math.ceil(window["duration"] * fps)))
            ] + [window["duration"]]
            return [
                (
                    offset,
                    self.world.snapshot_at(
                        (start + timedelta(seconds=offset)).isoformat()
                    ),
                )
                for offset in offsets
            ]

        scan_timeline, focus_timeline = timeline(params["sample_fps"]), timeline(
            params["focus_fps"]
        )
        camera_by_id = {c["id"]: c for c in found}

        def rank(camera, analysis):
            return round(
                (
                    0.20 * max(0, 1 - camera["distance_m"] / radius)
                    + 0.15
                    + 0.45 * analysis["relevance_score"]
                )
                / 0.8,
                4,
            )

        for camera in found:
            analysis, seen = sample_camera(camera, scan_timeline, targets)
            result["cameras"].append(
                dict(
                    camera_id=camera["id"],
                    distance_m=camera["distance_m"],
                    zone=camera["zone"],
                    status="available",
                    event_score=analysis["relevance_score"],
                    rank_score=rank(camera, analysis),
                    window={
                        **window,
                        "source": params["source"],
                        "covers_report_time": True,
                    },
                    scan=analysis,
                    _seen=seen,
                )
            )
        result["cameras"].sort(key=lambda r: -r["rank_score"])
        # Every grouped scene gets its best camera first, then the next-ranked cameras fill up to top_k.
        seeing = [r for r in result["cameras"] if r["event_score"] > 0]
        selected, covered = [], set()
        for row in seeing:
            if row["_seen"] - covered:
                selected.append(row)
                covered |= row["_seen"]
        selected += [r for r in seeing if r not in selected][: max(0, params["top_k"] - len(selected))]
        selected.sort(key=lambda r: -r["rank_score"])
        if params["mode"] in ("all", "benchmark"):
            independently_ranked = []
            for row in result["cameras"]:
                analysis, seen = sample_camera(
                    camera_by_id[row["camera_id"]], focus_timeline, targets
                )
                row["all"] = analysis
                independently_ranked.append(
                    (
                        rank(camera_by_id[row["camera_id"]], analysis),
                        row["camera_id"],
                        analysis["relevance_score"],
                    )
                )
            independently_ranked.sort(
                key=lambda r: (
                    -r[0],
                    next(i for i, c in enumerate(found) if c["id"] == r[1]),
                )
            )
            all_ids = [r[1] for r in independently_ranked if r[2] > 0][
                : params["top_k"]
            ]
            if params["mode"] == "all":
                selected = [
                    next(r for r in result["cameras"] if r["camera_id"] == cid)
                    for cid in all_ids
                ]
        result["selected_camera_ids"] = [r["camera_id"] for r in selected]
        event(
            report["report_id"],
            "focus_selection",
            "집중 분석 CCTV 선정",
            {
                "selected_ids": result["selected_camera_ids"],
                "ranking": [
                    {
                        key: row[key]
                        for key in (
                            "camera_id",
                            "distance_m",
                            "event_score",
                            "rank_score",
                        )
                    }
                    for row in result["cameras"]
                ],
            },
        )
        stage("SCANNING", 0.4)
        stage("FOCUSED_ANALYSIS", 0.6)
        observations, selected_seen = [], set()
        folder = Path(self.settings.analysis_dir) / report["report_id"]
        for done, row in enumerate(selected, 1):
            focus, seen = sample_camera(
                camera_by_id[row["camera_id"]], focus_timeline, targets
            )
            selected_seen.update(seen)
            rendered = self.renderer.render_clip(
                dict(
                    generation=generation,
                    revision=scene["revision"],
                    camera_id=row["camera_id"],
                    start_utc=window["start"],
                    duration=window["duration"],
                    fps=10,
                )
            )
            with self.world.lock:
                self.world.check(generation)
                artifact = folder / "focus" / row["camera_id"]
                artifact.mkdir(parents=True, exist_ok=True)
                (artifact / "evidence-01.jpg").write_bytes(rendered["first_frame"])
                focus["evidence"] = [
                    dict(
                        file="evidence-01.jpg",
                        path=f"focus/{row['camera_id']}/evidence-01.jpg",
                        timestamp_seconds=0,
                        findings=list(
                            dict.fromkeys(o["finding"] for o in focus["observations"])
                        ),
                    )
                ]
                row["focus"] = focus
                clip_id = uuid4().hex
                focus["clip_id"] = clip_id
                Path(self.settings.clips_dir).mkdir(parents=True, exist_ok=True)
                shutil.copyfile(
                    rendered["path"], Path(self.settings.clips_dir) / (clip_id + ".mp4")
                )
                self.store.save_clip(
                    dict(
                        clip_id=clip_id,
                        report_id=report["report_id"],
                        camera_id=row["camera_id"],
                        start=window["start"],
                        requested_duration=window["duration"],
                        measured_duration=rendered["measured_duration"],
                        sha256=rendered["sha256"],
                        bytes=rendered["bytes"],
                        duration_matches_request=abs(
                            window["duration"] - rendered["measured_duration"]
                        )
                        < 0.5,
                        created_at=utc(),
                        source="virtual_city_replay",
                        download_path=f"/api/v1/admin/clips/{clip_id}/download",
                    ),
                    "simulation",
                )
            observations.extend(
                dict(
                    camera_id=row["camera_id"],
                    timestamp=stamp,
                    finding=f,
                    verified=False,
                )
                for f in dict.fromkeys(o["finding"] for o in focus["observations"])
            )
            # Clips are saved one camera at a time; the city presentation shows how many are done.
            with self.world.lock:
                self.world.check(generation)
                self.store.update_job(job["id"], "FOCUSED_ANALYSIS", 0.6 + 0.3 * done / len(selected))
        kept = [i for i in decision.get("linked_incident_ids") or [] if i in selected_seen]
        decision["linked_incident_ids"] = kept
        decision["linked_incident_id"] = kept[0] if kept else None
        for row in result["cameras"]:
            row.pop("_seen", None)
        stage("SUMMARIZING", 0.9)
        result["summary"] = dict(
            incident_type=incident,
            reporter_claim=report.get("description", "") or "위치·첨부 기반 신고",
            cctv_observations=observations,
            phone_observations=decision["capture_findings"],
            unverified_facts=["범죄 여부·신원·건강 상태를 확정하지 않았습니다."],
            recommended_next_step="원본 장면을 확인한 뒤 담당 기관과 대응을 검토하세요.",
            requires_human_review=True,
            source="simulation_rules",
        )
        result["phone"] = [
            dict(
                attachment_id=c.get("attachment_id", ""),
                kind=c["kind"],
                source="simulation_rules",
            )
            for c in captures
        ]
        result["nearby"] = guidance.nearby(
            {**report, "radius_m": radius}, incident, [], found
        )
        result["best_camera"] = guidance.best_camera(result)
        result["response_plan"] = guidance.plan(report, result)
        if params["mode"] == "benchmark":
            scan = sum(c["scan"]["processed_frames"] for c in result["cameras"])
            focus = sum(
                c.get("focus", {}).get("processed_frames", 0) for c in result["cameras"]
            )
            full = sum(c["all"]["processed_frames"] for c in result["cameras"])
            result["benchmark"] = dict(
                selective=dict(
                    frames=scan + focus,
                    seconds=sum(
                        c["scan"]["elapsed_seconds"]
                        + c.get("focus", {}).get("elapsed_seconds", 0)
                        for c in result["cameras"]
                    ),
                    selected=result["selected_camera_ids"],
                ),
                all=dict(
                    frames=full,
                    seconds=sum(c["all"]["elapsed_seconds"] for c in result["cameras"]),
                    selected=all_ids,
                ),
                same_selection=result["selected_camera_ids"] == all_ids,
                frame_reduction=round(1 - (scan + focus) / full, 3) if full else None,
                note="동일 녹화 구간을 실제로 순회한 도시 기하 샘플 수·계산 시간입니다. AI 추론·영상 인코딩 시간은 포함하지 않습니다.",
            )
        return finish("REVIEW_REQUIRED" if observations else "VIDEO_NOT_VISIBLE")


class Worker:
    def __init__(self, pipeline, store, interval=0.5):
        self.pipeline, self.store, self.interval = pipeline, store, interval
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
                with self.pipeline.world.lock:
                    self.store.take_rerun(job["report_id"])
