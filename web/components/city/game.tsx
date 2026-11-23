"use client";
/* eslint-disable @next/next/no-img-element -- Photos use data URLs and authenticated evidence URLs, without image optimization. */
import { useEffect, useRef, useState, useCallback } from "react";
import { CityScene } from "./city-scene";
import { CityMap } from "../map/city-map";
import { api, bPath, type ReportSummary, type ReportDetail } from "@/lib/api";
import { bootstrap, demoApi, getWorld } from "@/lib/demo-api";
import { toGeo, fromGeo, type World, type Pose } from "@/lib/city-types";
import scenarios from "../../../shared/scenarios.json";
import "@/styles/city.css";

const STAGES = [
  "신고 접수",
  "내용 분류",
  "주변 CCTV 탐색",
  "관련 장면 탐색",
  "집중 분석",
  "관제 결과",
];
const stageIndex = (stage: string) =>
  stage === "CLASSIFIED"
    ? 1
    : stage === "CANDIDATES_FOUND"
      ? 2
      : stage === "SCANNING"
        ? 3
        : stage === "FOCUSED_ANALYSIS"
          ? 4
          : stage === "SUMMARIZING"
            ? 5
            : stage?.includes("CANDIDATE") || stage?.includes("REQUIRED")
              ? 5
              : 0;
const label = (type: string) =>
  scenarios.find((s) => s.id === type)?.label || "확인 중";
function Icon({ name }: { name: string }) {
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden="true"
    >
      {name === "camera" ? (
        <>
          <path d="M3 7h5l2-3h4l2 3h5v13H3z" />
          <circle cx="12" cy="13" r="4" />
        </>
      ) : name === "map" ? (
        <>
          <path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16" />
        </>
      ) : name === "settings" ? (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v4m0 12v4M2 12h4m12 0h4M5 5l3 3m8 8 3 3M5 19l3-3m8-8 3-3" />
        </>
      ) : (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="m8 12 3 3 5-6" />
        </>
      )}
    </svg>
  );
}
type Shot = { capture_id: string; kind: string; preview: string };
export default function Game() {
  const [world, setWorld] = useState<World | null>(null),
    [error, setError] = useState(""),
    [mapOpen, setMapOpen] = useState(false),
    [settingsOpen, setSettingsOpen] = useState(false),
    [overview, setOverview] = useState(false);
  const [description, setDescription] = useState(""),
    [details, setDetails] = useState(""),
    [occurred, setOccurred] = useState(""),
    [shots, setShots] = useState<Shot[]>([]),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [reports, setReports] = useState<ReportSummary[]>([]),
    [selected, setSelected] = useState<ReportDetail | null>(null),
    [presentation, setPresentation] = useState(false),
    [elapsed, setElapsed] = useState(0),
    [phoneTab, setPhoneTab] = useState("report"),
    [picked, setPicked] = useState<[number, number] | null>(null),
    [pickLocation, setPickLocation] = useState(false),
    [recording, setRecording] = useState(false);
  const pose = useRef<Pose>({
    x: -185,
    y: 1.7,
    z: -3,
    yaw: 2.8,
    pitch: 0,
    view: "first",
  });
  const generation = useRef("");
  const selectedId = useRef<string | null>(null);
  const presentationQueue = useRef<ReportDetail[]>([]);
  const [queuedCount, setQueuedCount] = useState(0);
  const [presented, setPresented] = useState<ReportDetail | null>(null);
  const latestDetail = useRef<ReportDetail | null>(null);
  const worldRef = useRef<World | null>(null);
  const microphone = useRef<MediaRecorder | null>(null);
  const receiveDetail = useCallback((detail: ReportDetail) => {
    latestDetail.current = detail;
    setSelected(detail);
    if (!worldRef.current?.paused) setPresented(detail);
  }, []);
  const applyWorld = useCallback((w: World) => {
    if (worldRef.current && w.at_utc < worldRef.current.at_utc) return;
    if (generation.current !== w.generation) {
      generation.current = w.generation;
      pose.current = { ...w.player };
      setShots([]);
      setSelected(null);
      selectedId.current = null;
      setPresentation(false);
      presentationQueue.current = [];
      setQueuedCount(0);
      latestDetail.current = null;
      setPresented(null);
      setPicked(null);
      setDescription("");
      setDetails("");
      setOccurred("");
      setOverview(false);
      setPhoneTab("report");
    }
    if (worldRef.current?.paused && !w.paused) setPresented(latestDetail.current);
    worldRef.current = w;
    setWorld(w);
  }, []);
  useEffect(() => {
    let socket: WebSocket | undefined,
      stopped = false;
    async function start() {
      try {
        await bootstrap();
        const w = await getWorld();
        if (stopped) return;
        applyWorld(w);
        socket = new WebSocket("ws://127.0.0.1:4311/ws/v1/demo");
        socket.onmessage = (e) => {
          if (!stopped) applyWorld(JSON.parse(e.data).world);
        };
        socket.onerror = () => setNotice("도시 연결을 다시 확인하고 있습니다.");
      } catch (e) {
        setError((e as Error).message);
      }
    }
    start();
    const poll = setInterval(async () => {
      try {
        const [w, r] = await Promise.all([
          getWorld(),
          api<{ reports: ReportSummary[] }>("/api/v1/admin/reports"),
        ]);
        if (!stopped) {
          applyWorld(w);
          setReports(r.reports);
          if (selectedId.current) {
            const id = selectedId.current,
              gen = generation.current;
            const detail = await api<ReportDetail>(
              `/api/v1/admin/reports/${id}`,
            );
            if (generation.current === gen && selectedId.current === id)
              receiveDetail(detail);
          }
        }
      } catch {}
    }, 1800);
    return () => {
      stopped = true;
      socket?.close();
      clearInterval(poll);
      if (microphone.current?.state === "recording") microphone.current.stop();
    };
  }, [applyWorld, receiveDetail]);
  useEffect(() => {
    function down(e: KeyboardEvent) {
      if ((e.target as HTMLElement)?.closest("input,textarea,select")) return;
      if (e.code === "KeyM") {
        document.exitPointerLock?.();
        setMapOpen((v) => !v);
        e.preventDefault();
      }
      if (e.code === "Escape") {
        document.exitPointerLock?.();
        setMapOpen(false);
        setSettingsOpen(false);
      }
    }
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, []);
  useEffect(() => {
    if (!mapOpen && !settingsOpen) return;
    document.exitPointerLock?.();
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const previous = document.activeElement as HTMLElement | null;
    const focusable = () =>
      Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          "button,input,select,textarea,a[href]",
        ) || [],
      ).filter((e) => !e.hasAttribute("disabled"));
    focusable()[0]?.focus();
    const trap = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const items = focusable();
      if (!items.length) return;
      const first = items[0],
        last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", trap);
    return () => {
      document.removeEventListener("keydown", trap);
      previous?.focus();
    };
  }, [mapOpen, settingsOpen]);
  useEffect(() => {
    if (!presentation || world?.paused) return;
    const timer = setInterval(() => setElapsed((v) => v + 1), 1000);
    return () => clearInterval(timer);
  }, [presentation, world?.paused]);
  const finishPresentation = useCallback(() => {
    const next = presentationQueue.current.shift();
    setQueuedCount(presentationQueue.current.length);
    if (next) {
      selectedId.current = next.report_id;
      receiveDetail(next);
      setPresented(next);
      setElapsed(0);
    } else setPresentation(false);
  }, [receiveDetail]);
  useEffect(() => {
    if (presentation && !world?.paused && elapsed >= 20 &&
        (presented?.job.state === "completed" || presented?.job.state === "failed"))
      finishPresentation();
  }, [presentation, elapsed, presented, world?.paused, finishPresentation]);
  const savePose = useCallback((p: Pose) => {
    if (worldRef.current)
      demoApi("player", "PATCH", {
        generation: worldRef.current.generation,
        pose: p,
      }).catch(() => {});
  }, []);
  async function updateControls(patch: unknown) {
    if (!world) return;
    try {
      applyWorld(
        await demoApi<World>("controls", "PUT", {
          generation: world.generation,
          ...(patch as object),
        }),
      );
    } catch (e) {
      setNotice((e as Error).message);
    }
  }
  async function register(blob: Blob, kind: string, preview: string) {
    if (!world) return;
    const submittedGeneration = world.generation;
    const form = new FormData();
    form.append(
      "file",
      blob,
      kind === "image"
        ? "도시-사진.jpg"
        : kind === "audio"
          ? "현장-녹음.webm"
          : "도시-영상.webm",
    );
    form.append(
      "view",
      JSON.stringify({
        generation: world.generation,
        captured_at: new Date().toISOString(),
        revision: world.revision,
        tick: world.tick,
        pose: pose.current,
        fov: 107.5,
        width: 640,
        height: 360,
      }),
    );
    const response = await fetch(bPath("/api/v1/demo/captures"), {
      method: "POST",
      body: form,
    });
    const value = await response.json();
    if (!response.ok)
      throw new Error(
        typeof value.detail === "string"
          ? value.detail
          : "촬영 자료를 저장하지 못했습니다.",
      );
    if (generation.current === submittedGeneration)
      setShots((s) => [...s, { capture_id: value.capture_id, kind, preview }]);
  }
  async function photograph() {
    try {
      document.exitPointerLock?.();
      const data = window.__demoCapture?.();
      if (!data) throw new Error("도시가 준비된 뒤 다시 촬영해 주세요.");
      await register(await (await fetch(data)).blob(), "image", data);
      setNotice("바라보던 장면을 사진으로 담았습니다.");
    } catch (e) {
      setNotice((e as Error).message);
    }
  }
  async function recordVideo() {
    if (recording) return;
    try {
      setRecording(true);
      const source = document.createElement("canvas");
      source.width = 640;
      source.height = 360;
      const drawing = source.getContext("2d")!;
      const draw = () => {
        const jpeg = window.__demoCapture?.();
        if (!jpeg) return;
        const image = new Image();
        image.onload = () => drawing.drawImage(image, 0, 0, 640, 360);
        image.src = jpeg;
      };
      draw();
      const captureTimer = setInterval(draw, 100);
      const stream = source.captureStream(10);
      const recorder = new MediaRecorder(stream, {
        mimeType: MediaRecorder.isTypeSupported("video/webm;codecs=vp8")
          ? "video/webm;codecs=vp8"
          : "video/webm",
      });
      const pieces: Blob[] = [];
      recorder.ondataavailable = (e) => pieces.push(e.data);
      recorder.onstop = async () => {
        clearInterval(captureTimer);
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(pieces, { type: "video/webm" });
        try {
          await register(blob, "video", URL.createObjectURL(blob));
          setNotice("짧은 도시 영상을 첨부했습니다.");
        } catch (e) {
          setNotice((e as Error).message);
        }
        setRecording(false);
      };
      recorder.start();
      setTimeout(() => {
        if (recorder.state !== "inactive") recorder.stop();
      }, 5000);
    } catch (e) {
      setRecording(false);
      setNotice((e as Error).message);
    }
  }
  function dictate() {
    type Recognition = {
      lang: string;
      interimResults: boolean;
      onresult: (event: {
        results: {
          [index: number]: { [index: number]: { transcript: string } };
        };
      }) => void;
      onerror: () => void;
      start: () => void;
    };
    const scope = window as unknown as {
      SpeechRecognition?: new () => Recognition;
      webkitSpeechRecognition?: new () => Recognition;
    };
    const Constructor =
      scope.SpeechRecognition || scope.webkitSpeechRecognition;
    if (!Constructor) {
      setNotice(
        "이 브라우저는 음성 입력을 지원하지 않습니다. 내용을 직접 입력해 주세요.",
      );
      return;
    }
    const recognition = new Constructor();
    recognition.lang = "ko-KR";
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      setDescription((value) =>
        (value + " " + event.results[0][0].transcript).trim(),
      );
      setNotice("인식한 내용을 확인한 뒤 신고해 주세요.");
    };
    recognition.onerror = () =>
      setNotice("음성 입력을 사용할 수 없습니다. 내용을 직접 입력해 주세요.");
    try {
      recognition.start();
      setNotice("말씀해 주세요. 브라우저가 음성을 글로 입력합니다.");
    } catch {
      recognition.onerror();
    }
  }
  async function recordAudio() {
    try {
      if (microphone.current?.state === "recording") {
        microphone.current.stop();
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      microphone.current = rec;
      const pieces: Blob[] = [];
      rec.ondataavailable = (e) => pieces.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        await register(new Blob(pieces, { type: rec.mimeType }), "audio", "");
        setNotice(
          "음성을 첨부했습니다. 내용을 글로 적으면 분석에 함께 반영됩니다.",
        );
        microphone.current = null;
      };
      rec.start();
      setNotice("녹음 중 · 다시 누르면 끝납니다.");
      setTimeout(() => {
        if (rec.state === "recording") rec.stop();
      }, 15000);
    } catch {
      setNotice("마이크 사용을 허용하거나 내용을 직접 입력해 주세요.");
    }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!world || busy) return;
    setBusy(true);
    setNotice("");
    const submittedGeneration = world.generation;
    try {
      const point = picked || [pose.current.x, pose.current.z];
      const [latitude, longitude] = toGeo(...(point as [number, number]));
      const report = await demoApi<ReportDetail>("intake", "POST", {
        generation: world.generation,
        request_id: crypto.randomUUID(),
        description,
        details,
        latitude,
        longitude,
        radius_m: 100,
        occurred_at: occurred ? new Date(occurred).toISOString() : undefined,
        capture_ids: shots.map((s) => s.capture_id),
      });
      if (generation.current !== submittedGeneration) return;
      if (presentation && world.settings.automatic) {
        presentationQueue.current.push(report);
        setQueuedCount(presentationQueue.current.length);
      } else {
        selectedId.current = report.report_id;
        receiveDetail(report);
        setPresented(report);
        setElapsed(0);
        setPresentation(world.settings.automatic);
      }
      document.exitPointerLock?.();
      setDescription("");
      setDetails("");
      setShots([]);
      setNotice("신고가 접수되었습니다. 주변 CCTV를 확인합니다.");
      if (world.settings.sound) {
        const context = new AudioContext();
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        gain.gain.value = 0.04;
        oscillator.connect(gain).connect(context.destination);
        oscillator.frequency.value = 660;
        oscillator.start();
        oscillator.stop(context.currentTime + 0.16);
      }
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function reset() {
    if (
      !world ||
      !window.confirm(
        "도시의 모든 신고·사진·영상을 삭제하고 사건을 다시 배치할까요?",
      )
    )
      return;
    try {
      applyWorld(
        await demoApi<World>("reset", "POST", {
          generation: world.generation,
          confirm: true,
        }),
      );
      setReports([]);
      setSettingsOpen(false);
      setNotice("새 도시가 준비되었습니다.");
    } catch (e) {
      setNotice((e as Error).message);
    }
  }
  if (!world)
    return (
      <main className="game-loading">
        <span className="game-wordmark">
          SafeLink<span>도시 탐험</span>
        </span>
        <p>{error || "해온동의 하루를 준비하고 있습니다."}</p>
        {error && <button onClick={() => location.reload()}>다시 연결</button>}
      </main>
    );
  const currentPoint = picked || [world.player.x, world.player.z];
  const visual = presentation ? presented : selected;
  const focus = visual
    ? {
        x: fromGeo(visual.latitude, visual.longitude)[0],
        z: fromGeo(visual.latitude, visual.longitude)[1],
      }
    : null;
  const mode = presentation
    ? "cinematic"
    : overview
      ? "overview"
      : mapOpen || settingsOpen
        ? "ui"
        : "walk";
  const stage = visual ? Math.min(visual.job.state === "completed" || visual.job.state === "failed" ? 5 : stageIndex(visual.job.stage), Math.floor(elapsed / 2)) : 0;
  const evidenceCamera = visual?.analysis?.cameras.find((c) => c.focus?.evidence?.length);
  const evidenceFrame = evidenceCamera?.focus?.evidence?.[0];
  return (
    <main className="game-shell">
      <div className="game-canvas">
        <CityScene
          world={world}
          pose={pose}
          mode={mode}
          onPose={savePose}
          focusPoint={focus}
          phase={stage}
          radius={
            visual?.analysis?.search?.radius_m ||
            Number(
              visual?.events
                ?.filter((e) => e.type === "radius_expanded")
                .at(-1)?.data.to,
            ) ||
            100
          }
          chosen={
            visual?.analysis?.selected_camera_ids ||
            (visual?.events?.find((e) => e.type === "focus_selection")?.data
              .selected_ids as string[]) ||
            []
          }
        />
      </div>
      <header className="game-topbar">
        <div className="game-wordmark">
          <span className="brand-compass">S</span>SafeLink
          <span>해온동 도시 탐험</span>
        </div>
        <div className="game-tools">
          <span className="world-time">
            {world.paused ? "도시 일시정지" : "가상 도시 시연"}
          </span>
          <a href="/admin" target="_blank" rel="noreferrer">
            관리자 화면
          </a>
          <button
            onClick={() => {
              document.exitPointerLock?.();
              setOverview((v) => !v);
            }}
          >
            {overview ? "거리로 돌아가기" : "전체 도시 보기"}
          </button>
          <button
            aria-label="설정"
            onClick={() => {
              document.exitPointerLock?.();
              setSettingsOpen(true);
            }}
          >
            <Icon name="settings" />
          </button>
        </div>
      </header>
      {!presentation && !mapOpen && world.settings.help && (
        <aside className="explore-hint">
          <span className="eyebrow">시민의 눈으로, 도시를 살피다</span>
          <h1>
            일상 속 문제를
            <br />
            발견해 주세요.
          </h1>
          <p>
            길을 따라 걸으며 주변을 살펴보세요.
            <br />
            발견한 장면은 오른쪽 휴대폰으로 신고할 수 있습니다.
          </p>
          <div className="key-guide">
            <kbd>W A S D</kbd> 이동 <kbd>마우스</kbd> 둘러보기
            <br />
            <kbd>Esc</kbd> 휴대폰 조작 <kbd>M</kbd> 지도 <kbd>V</kbd> 시점
          </div>
        </aside>
      )}
      <div className="crosshair" aria-hidden="true">
        ＋
      </div>
      {world.settings.minimap && !mapOpen && !presentation && (
        <aside className="mini-map">
          <CityMap
            player={world.player}
            cameras={world.cameras}
            points={reports.map((r) => {
              const [x, z] = fromGeo(r.latitude, r.longitude);
              return { x, z, id: r.report_id };
            })}
          />
          <button
            onClick={() => {
              document.exitPointerLock?.();
              setMapOpen(true);
            }}
          >
            <Icon name="map" /> 지도 열기 <kbd>M</kbd>
          </button>
        </aside>
      )}
      {presentation && (
        <section className="presentation-panel" aria-live="polite">
          <div className="eyebrow">신고가 관제로 이어지는 과정</div>
          <h2>{STAGES[stage]}</h2>
          <button
            className="quiet-button"
            onClick={() => {
              finishPresentation();
              demoApi(
                `reports/${selected?.report_id}/presentation/skip`,
                "POST",
                { generation: world.generation },
              ).catch(() => {});
            }}
          >
            연출 건너뛰기
          </button>
          <p>
            {visual?.description || "위치와 촬영 자료를 확인하고 있습니다."}
          </p>
          <ol>
            {STAGES.map((s, i) => (
              <li
                key={s}
                className={i === stage ? "current" : i < stage ? "done" : ""}
              >
                <span>{i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
          <div className="presentation-numbers">
            <span>
              접수 위치{" "}
              <b>
                {Math.round(focus?.x || 0)}, {Math.round(focus?.z || 0)}
              </b>
            </span>
            <span>
              검색 반경 <b>{visual?.analysis?.search?.radius_m || 100}m</b>
            </span>
            <span>
              선정 CCTV{" "}
              <b>
                {visual?.analysis?.selected_camera_ids?.join(", ") ||
                  "탐색 중"}
              </b>
            </span>
          </div>
          {stage >= 4 && (evidenceFrame ? (
            <figure className="presentation-evidence">
              <img src={bPath(`/api/v1/admin/reports/${visual?.report_id}/artifacts/${evidenceFrame.path}`)} alt="선정 CCTV의 실제 도시 관찰 프레임" />
              <figcaption>{evidenceCamera?.camera_id} · 저장한 CCTV 장면</figcaption>
            </figure>
          ) : <p>선정 CCTV의 증거 영상을 준비하고 있습니다.</p>)}
          {world.paused && <p>일시정지 중 · 재개하면 연출을 계속합니다.</p>}
          {queuedCount > 0 && <p>다음 신고 {queuedCount}건 대기</p>}

          <small>
            {selected?.job.state === "completed"
              ? "결과와 증거 영상이 저장되었습니다."
              : "증거 영상을 만드는 동안에도 연출을 건너뛸 수 있습니다."}
          </small>
        </section>
      )}
      <aside className="report-phone" aria-label="시민 신고 휴대폰">
        <div className="phone-status">
          <span>SafeLink</span>
          <span>● ▰</span>
        </div>
        <div className="phone-heading">
          <div>
            <span className="eyebrow">시민 안전 신고</span>
            <h2>지금, 여기에서.</h2>
          </div>
          <span className="phone-beacon">
            <Icon name="check" />
          </span>
        </div>
        <div className="phone-tabs">
          <button
            className={phoneTab === "report" ? "active" : ""}
            onClick={() => setPhoneTab("report")}
          >
            신고하기
          </button>
          <button
            className={phoneTab === "mine" ? "active" : ""}
            onClick={() => setPhoneTab("mine")}
          >
            내 신고 <span>{reports.length}</span>
          </button>
        </div>
        <div className="phone-content">
          {phoneTab === "report" ? (
            <form id="citizen-report" onSubmit={submit}>
              <div className="phone-location">
                <Icon name="map" />
                <div>
                  <b>{picked ? "직접 선택한 위치" : "현재 내 위치"}</b>
                  <small>
                    해온동 · {Math.round(currentPoint[0])},{" "}
                    {Math.round(currentPoint[1])}
                  </small>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    document.exitPointerLock?.();
                    setMapOpen(true);
                    setPickLocation(true);
                  }}
                >
                  수정
                </button>
              </div>
              <label>
                어떤 상황인가요?
                <textarea
                  placeholder="예: 정류장 옆에 사람이 쓰러져 있어요"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={4000}
                  rows={3}
                />
              </label>
              <button
                type="button"
                className="dictate-button"
                onClick={dictate}
              >
                말로 내용 입력
              </button>
              <label>
                위치를 더 자세히
                <input
                  placeholder="가게 이름, 주변 표지 등"
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  maxLength={1000}
                />
              </label>
              <div className="phone-attachments">
                <span>현장을 함께 보내기</span>
                <div>
                  <button type="button" onClick={photograph}>
                    <Icon name="camera" />
                    사진
                  </button>
                  <button
                    type="button"
                    onClick={recordVideo}
                    disabled={recording}
                  >
                    {recording ? "촬영 중…" : "짧은 영상"}
                  </button>
                  <button type="button" onClick={recordAudio}>
                    음성 녹음
                  </button>
                </div>
              </div>
              {shots.length > 0 && (
                <div className="shot-list">
                  {shots.map((s) => (
                    <div key={s.capture_id}>
                      {s.kind === "image" ? (
                        <img alt="직접 촬영한 도시 장면" src={s.preview} />
                      ) : s.kind === "video" ? (
                        <video src={s.preview} controls />
                      ) : (
                        <span>음성 첨부</span>
                      )}
                      <button
                        type="button"
                        aria-label="첨부 삭제"
                        onClick={() =>
                          setShots((items) =>
                            items.filter((x) => x.capture_id !== s.capture_id),
                          )
                        }
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <details className="phone-advanced">
                <summary>발생 시각 지정</summary>
                <label>
                  언제 발생했나요?
                  <input
                    type="datetime-local"
                    value={occurred}
                    onChange={(e) => setOccurred(e.target.value)}
                  />
                </label>
              </details>
              <p className="phone-footnote">
                내용을 적지 않아도 위치·사진으로 신고할 수 있어요.
              </p>
            </form>
          ) : (
            <div className="my-report-list">
              {reports.length === 0 ? (
                <p>
                  아직 보낸 신고가 없습니다.
                  <br />
                  도시에서 발견한 문제를 알려 주세요.
                </p>
              ) : (
                reports.map((r) => (
                  <button
                    key={r.report_id}
                    disabled={presentation}
                    onClick={async () => {
                      selectedId.current = r.report_id;
                      receiveDetail(
                        await api<ReportDetail>(
                          `/api/v1/admin/reports/${r.report_id}`,
                        ),
                      );
                    }}
                  >
                    <span>
                      {r.review?.closed_at
                        ? "처리 완료"
                        : r.job.state === "completed"
                          ? "담당자 확인 대기"
                          : r.job.state === "failed"
                            ? "확인 필요"
                            : "분석 중"}
                    </span>
                    <b>{r.description || "위치·첨부 신고"}</b>
                    <small>
                      {new Date(r.created_at).toLocaleTimeString("ko-KR")}
                    </small>
                  </button>
                ))
              )}
            </div>
          )}
          {notice && (
            <p className="phone-notice" role="status">
              {notice}
            </p>
          )}
          {selected?.job.state === "failed" && (
            <p className="phone-notice error">{selected.job.error}</p>
          )}
          {selected?.analysis && (
            <section className="phone-result">
              <span className="eyebrow">최근 신고 결과</span>
              <b>
                {label(
                  selected.analysis.classification?.incident_type || "OTHER",
                )}
              </b>
              <p>{selected.analysis.summary?.recommended_next_step}</p>
              <a
                href={`/admin?report=${selected.report_id}`}
                target="_blank"
                rel="noreferrer"
              >
                관리자에서 근거 확인
              </a>
            </section>
          )}
        </div>
        {phoneTab === "report" && <div className="phone-submit-footer">
          <button form="citizen-report" className="report-submit" disabled={busy || world.paused}>
            {busy ? "신고 접수 중…" : world.paused ? "도시를 재개하면 신고할 수 있어요" : "이 위치에서 신고하기"}
          </button>
        </div>}
        <div className="phone-home-indicator" />
      </aside>
      <footer className="game-footer">
        <span>
          <i /> 해온동 · 생활안전 시연
        </span>
        <span>도시를 클릭해 둘러보기 · Esc로 마우스 해제</span>
        <span>신고 {reports.length}건</span>
      </footer>
      {mapOpen && (
        <div className="game-modal-shade">
          <section
            className="game-map-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="도시 지도"
          >
            <header>
              <div>
                <span className="eyebrow">HAEON NEIGHBORHOOD</span>
                <h2>
                  {pickLocation ? "신고 위치를 선택하세요" : "해온동 지도"}
                </h2>
              </div>
              <button
                onClick={() => {
                  setMapOpen(false);
                  setPickLocation(false);
                }}
              >
                닫기 <kbd>M</kbd>
              </button>
            </header>
            <CityMap
              player={world.player}
              cameras={world.cameras}
              points={reports.map((r) => {
                const [x, z] = fromGeo(r.latitude, r.longitude);
                return { x, z, id: r.report_id, label: r.description };
              })}
              selectedPoint={picked ? { x: picked[0], z: picked[1] } : null}
              onPick={pickLocation ? (x, z) => setPicked([x, z]) : undefined}
            />
            <footer>
              <span>
                ● 내 위치　◆ CCTV　<span style={{ color: "#B93047" }}>●</span>{" "}
                접수된 신고
              </span>
              {pickLocation ? (
                <button
                  className="primary-button"
                  onClick={() => {
                    setMapOpen(false);
                    setPickLocation(false);
                  }}
                >
                  이 위치 사용
                </button>
              ) : (
                <span>아직 발견하지 않은 문제는 지도에 표시되지 않습니다.</span>
              )}
            </footer>
          </section>
        </div>
      )}
      {settingsOpen && (
        <div className="game-modal-shade">
          <section
            className="settings-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="시연 설정"
          >
            <header>
              <div>
                <span className="eyebrow">도시 탐험</span>
                <h2>설정</h2>
              </div>
              <button onClick={() => setSettingsOpen(false)}>닫기</button>
            </header>
            <button
              className="pause-button"
              onClick={() => updateControls({ paused: !world.paused })}
            >
              {world.paused ? "도시 탐험 재개" : "도시 일시정지"}
            </button>
            <p>일시정지 중에도 별도 관리자에서 조회·처리할 수 있습니다.</p>
            {(["sound", "help", "minimap", "automatic"] as const).map(
              (key, i) => (
                <label className="setting-row" key={key}>
                  {["효과음", "조작 안내", "미니맵", "신고 후 자동 연출"][i]}
                  <input
                    type="checkbox"
                    checked={world.settings[key]}
                    onChange={(e) =>
                      updateControls({ settings: { [key]: e.target.checked } })
                    }
                  />
                </label>
              ),
            )}
            <label className="setting-row">
              화질
              <select
                value={world.settings.quality}
                onChange={(e) =>
                  updateControls({ settings: { quality: e.target.value } })
                }
              >
                <option value="auto">자동</option>
                <option value="high">높음</option>
                <option value="medium">중간</option>
                <option value="low">낮음</option>
              </select>
            </label>
            <label className="setting-row">
              마우스 감도
              <input
                type="range"
                min="0.03"
                max="0.5"
                step="0.01"
                value={world.settings.sensitivity}
                onChange={(e) =>
                  updateControls({
                    settings: { sensitivity: Number(e.target.value) },
                  })
                }
              />
            </label>
            <div className="reset-section">
              <h3>새로운 시연 시작</h3>
              <p>
                모든 신고와 증거를 삭제하고 도시의 문제를 다시 배치합니다.
                새로고침은 기록을 지우지 않습니다.
              </p>
              <button className="danger-button" onClick={reset}>
                전체 초기화
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
