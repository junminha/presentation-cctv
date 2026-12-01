"""Persistent deterministic world, UTC history and generation boundary."""

import copy
from contextlib import contextmanager, nullcontext
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import random
import secrets
import sqlite3
import threading
import time
from uuid import uuid4
from demo_catalog import CITY, SCENARIOS, blocked


def now():
    return datetime.now(timezone.utc).isoformat()


def seconds(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()


def generate_world(seed):
    rng = random.Random(seed)
    types = [s["id"] for s in SCENARIOS] * 2
    rng.shuffle(types)
    incidents = []
    for cell in range(20):
        anchor = rng.choice([a for a in CITY["anchors"] if a["cell"] == cell])
        incidents.append(
            {
                "id": f"incident-{cell:02d}",
                "type": types[cell],
                "anchor_id": anchor["id"],
                "zone": anchor["zone"],
                "status": "active",
                "position": {"x": anchor["x"], "y": 0, "z": anchor["z"]},
                "variant": anchor["variant"],
                "created_revision": 0,
            }
        )
    return {
        "session_id": uuid4().hex,
        "generation": uuid4().hex,
        "revision": 0,
        "seed": seed,
        "city_version": CITY["version"],
        "tick": 0.0,
        "paused": False,
        "settings": {
            "sound": False,
            "help": True,
            "minimap": True,
            "automatic": True,
            "quality": "auto",
            "sensitivity": 0.16,
        },
        "player": {
            "x": -185.0,
            "y": 1.7,
            "z": -3.0,
            "yaw": 2.8,
            "pitch": 0.0,
            "view": "first",
        },
        "incidents": incidents,
        "cameras": CITY["cameras"],
    }


class WorldStore:
    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.lock = threading.RLock()
        with self.connect() as db:
            db.executescript(
                "CREATE TABLE IF NOT EXISTS world_state(id INTEGER PRIMARY KEY,payload TEXT); CREATE TABLE IF NOT EXISTS world_events(at_utc TEXT,generation TEXT,revision INTEGER,payload TEXT); CREATE TABLE IF NOT EXISTS recording_spans(start TEXT,end TEXT,generation TEXT); CREATE TABLE IF NOT EXISTS demo_captures(id TEXT PRIMARY KEY,generation TEXT,payload TEXT); CREATE TABLE IF NOT EXISTS demo_requests(id TEXT PRIMARY KEY,generation TEXT,report_id TEXT);"
            )
            row = db.execute("SELECT payload FROM world_state WHERE id=1").fetchone()
            self.state = (
                json.loads(row[0]) if row else generate_world(secrets.randbelow(2**31))
            )
            if self.state.get("city_version") != CITY["version"]:
                self.state["city_version"] = CITY["version"]
                self.state["cameras"] = copy.deepcopy(CITY["cameras"])
                pose = self.state["player"]

                def free(point):
                    return all(
                        not blocked(
                            {"x": point["x"] + dx, "z": point["z"] + dz},
                            {"x": point["x"] + dx, "z": point["z"] + dz},
                        )
                        for dx, dz in (
                            (0, 0),
                            (0.6, 0.6),
                            (0.6, -0.6),
                            (-0.6, 0.6),
                            (-0.6, -0.6),
                        )
                    )

                if not free(pose):
                    street = min(
                        (p for r in CITY["roads"] for p in r["points"] if free(p)),
                        key=lambda p: (p["x"] - pose["x"]) ** 2
                        + (p["z"] - pose["z"]) ** 2,
                    )
                    pose.update(x=street["x"], z=street["z"])
                self.state["revision"] += 1
            db.execute(
                "UPDATE recording_spans SET end=? WHERE end IS NULL",
                (self.state.get("at_utc", now()),),
            )
            db.execute(
                "INSERT INTO recording_spans VALUES(?,NULL,?)",
                (now(), self.state["generation"]),
            )
            self.last = time.monotonic()
            self._persist(db, history=True)

    @contextmanager
    def connect(self):
        db = sqlite3.connect(self.path, timeout=30)
        db.execute("PRAGMA journal_mode=WAL")
        try:
            yield db
            db.commit()
        except BaseException:
            db.rollback()
            raise
        finally:
            db.close()

    def _advance(self):
        current = time.monotonic()
        if not self.state["paused"]:
            self.state["tick"] += current - self.last
        self.last = current

    def _persist(self, db, history=False):
        self.state["at_utc"] = now()
        data = json.dumps(self.state, ensure_ascii=False)
        db.execute("INSERT OR REPLACE INTO world_state VALUES (1,?)", (data,))
        if history:
            db.execute(
                "INSERT INTO world_events VALUES(?,?,?,?)",
                (
                    self.state["at_utc"],
                    self.state["generation"],
                    self.state["revision"],
                    data,
                ),
            )

    def check(self, generation):
        if generation != self.state["generation"]:
            raise ValueError("도시가 초기화되었습니다. 새 상태를 불러오세요.")

    def load(self):
        with self.lock:
            self._advance()
            with self.connect() as db:
                self._persist(db)
            return copy.deepcopy(self.state)

    def patch_controls(self, generation, patch):
        with self.lock:
            self.check(generation)
            self._advance()
            if "paused" in patch:
                self.state["paused"] = bool(patch["paused"])
            if "settings" in patch:
                for key, value in patch["settings"].items():
                    if key not in self.state["settings"]:
                        raise ValueError("알 수 없는 설정")
                    if key == "sensitivity" and not 0.03 <= float(value) <= 0.5:
                        raise ValueError("감도 범위 오류")
                    if key == "quality" and value not in [
                        "auto",
                        "high",
                        "medium",
                        "low",
                    ]:
                        raise ValueError("화질 범위 오류")
                    self.state["settings"][key] = value
            self.state["revision"] += 1
            with self.connect() as db:
                self._persist(db, history=True)
            return copy.deepcopy(self.state)

    def save_player(self, generation, pose):
        with self.lock:
            self.check(generation)
            if not all(
                isinstance(pose.get(k), (int, float)) and math.isfinite(pose[k])
                for k in ["x", "z", "yaw", "pitch"]
            ):
                raise ValueError("잘못된 위치")
            if abs(pose["x"]) > 235 or abs(pose["z"]) > 190:
                raise ValueError("도시 밖 위치")
            self._advance()
            self.state["player"] = {**pose, "y": 1.7}
            with self.connect() as db:
                self._persist(db)
            return copy.deepcopy(self.state["player"])

    def reset(self, generation):
        with self.lock:
            self.check(generation)
            settings = copy.deepcopy(self.state["settings"])
            self.state = generate_world(secrets.randbelow(2**31))
            self.state["settings"] = settings
            self.last = time.monotonic()
            with self.connect() as db:
                tables = {
                    row[0]
                    for row in db.execute(
                        "SELECT name FROM sqlite_master WHERE type='table'"
                    )
                }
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
                    "world_events",
                    "recording_spans",
                ]:
                    if table in tables:
                        db.execute(f"DELETE FROM {table}")
                db.execute(
                    "UPDATE recording_spans SET end=? WHERE end IS NULL", (now(),)
                )
                db.execute(
                    "INSERT INTO recording_spans VALUES(?,NULL,?)",
                    (now(), self.state["generation"]),
                )
                self._persist(db, history=True)
            return copy.deepcopy(self.state)

    def resolve(self, report_id, incident_id, generation, connection=None):
        with self.lock:
            self.check(generation)
            self._advance()
            for event in self.state["incidents"]:
                if event["id"] == incident_id and event["status"] == "active":
                    event["status"] = "resolved"
                    event["resolved_revision"] = self.state["revision"] + 1
            self.state["revision"] += 1
            with (
                nullcontext(connection) if connection is not None else self.connect()
            ) as db:
                self._persist(db, history=True)
            return copy.deepcopy(self.state)

    def complete_report(self, store, report_id, actor, note, incident_ids, generation):
        with self.lock:
            self.check(generation)
            before = copy.deepcopy(self.state)
            last = self.last
            try:
                with self.connect() as db:
                    db.row_factory = sqlite3.Row
                    answer = store.review(
                        report_id, "close", actor, note, connection=db
                    )
                    for incident_id in incident_ids:
                        self.resolve(report_id, incident_id, generation, connection=db)
                return answer
            except BaseException:
                self.state = before
                self.last = last
                raise

    def recording_ranges(self, start, end):
        left, right = seconds(start), seconds(end)
        result = []
        with self.lock, self.connect() as db:
            for a, b in db.execute(
                "SELECT start,end FROM recording_spans WHERE generation=? ORDER BY start",
                (self.state["generation"],),
            ):
                begin, finish = max(left, seconds(a)), min(right, seconds(b or now()))
                if finish > begin:
                    result.append(
                        {
                            "start": datetime.fromtimestamp(
                                begin, timezone.utc
                            ).isoformat(),
                            "duration": finish - begin,
                        }
                    )
        return result

    def available_window(self, end, duration):
        self.snapshot_at(end)
        finish = seconds(end)
        ranges = self.recording_ranges(
            datetime.fromtimestamp(finish - duration, timezone.utc).isoformat(), end
        )
        if (
            not ranges
            or abs(seconds(ranges[-1]["start"]) + ranges[-1]["duration"] - finish)
            > 0.03
        ):
            raise ValueError("해당 시각의 녹화 구간이 없습니다.")
        window = ranges[-1]
        first = seconds(self.first_time())
        if seconds(window["start"]) < first:
            window = {"start": self.first_time(), "duration": finish - first}
        if window["duration"] < 0.1:
            raise ValueError("녹화가 준비 중입니다. 잠시 후 다시 신고하세요.")
        return window

    def snapshot_at(self, at_utc, revision=None):
        with self.lock, self.connect() as db:
            instant = seconds(at_utc)
            spans = db.execute(
                "SELECT start,end FROM recording_spans WHERE generation=?",
                (self.state["generation"],),
            ).fetchall()
            if not any(
                seconds(a) - 0.02 <= instant <= seconds(b or now()) + 0.02
                for a, b in spans
            ):
                raise ValueError("녹화가 가동되지 않은 시각입니다.")
            rows = db.execute(
                "SELECT at_utc,payload FROM world_events WHERE generation=? ORDER BY rowid",
                (self.state["generation"],),
            ).fetchall()
            eligible = [r for r in rows if seconds(r[0]) <= seconds(at_utc)]
            if not eligible:
                raise ValueError("도시가 시작되기 전 시각입니다.")
            stamp, payload = eligible[-1]
            state = json.loads(payload)
            if revision is not None:
                chosen = [
                    r for r in eligible if json.loads(r[1])["revision"] <= revision
                ]
                if chosen:
                    stamp, payload = chosen[-1]
                    state = json.loads(payload)
            if not state["paused"]:
                state["tick"] += max(0, seconds(at_utc) - seconds(stamp))
            state["at_utc"] = at_utc
            return state

    def first_time(self):
        with self.connect() as db:
            return db.execute(
                "SELECT at_utc FROM world_events WHERE generation=? ORDER BY rowid LIMIT 1",
                (self.state["generation"],),
            ).fetchone()[0]

    def close(self):
        with self.lock, self.connect() as db:
            self._advance()
            self._persist(db)
            db.execute("UPDATE recording_spans SET end=? WHERE end IS NULL", (now(),))
