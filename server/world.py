"""Persistent deterministic world, UTC history and generation boundary."""

import copy
from contextlib import contextmanager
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
from demo_catalog import CITY, SCENARIOS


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
                db.execute(
                    "UPDATE recording_spans SET end=? WHERE end IS NULL", (now(),)
                )
                db.execute(
                    "INSERT INTO recording_spans VALUES(?,NULL,?)",
                    (now(), self.state["generation"]),
                )
                self._persist(db, history=True)
            return copy.deepcopy(self.state)

    def resolve(self, report_id, incident_id, generation):
        with self.lock:
            self.check(generation)
            self._advance()
            for event in self.state["incidents"]:
                if event["id"] == incident_id and event["status"] == "active":
                    event["status"] = "resolved"
                    event["resolved_revision"] = self.state["revision"] + 1
            self.state["revision"] += 1
            with self.connect() as db:
                self._persist(db, history=True)
            return copy.deepcopy(self.state)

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
