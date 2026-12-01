"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import city from "../../../shared/city.json";
import { CityScene } from "./city-scene";
import { ReportPresentation } from "./report-presentation";
import { reportStory } from "./report-storyboard";
import { ReporterPhone } from "./reporter-phone";
import { CityMap } from "../map/city-map";
import { api, bPath, type ReportSummary, type ReportDetail } from "@/lib/api";
import { bootstrap, demoApi, getWorld } from "@/lib/demo-api";
import { toGeo, fromGeo, type World, type Pose } from "@/lib/city-types";
import "@/styles/city.css";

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
// Nearest neighborhood block, the same naming the reporter phone uses.
function zoneAt(x: number, z: number) {
  return city.blocks.reduce((a, b) =>
    Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a,
  ).zone;
}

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
    [storyStep, setStoryStep] = useState(0),
    [phoneTab, setPhoneTab] = useState("report"),
    [picked, setPicked] = useState<[number, number] | null>(null),
    [pickLocation, setPickLocation] = useState(false),
    [recording, setRecording] = useState(false);
  const [audioRecording, setAudioRecording] = useState(false);
  const [lastIntake, setLastIntake] = useState<ReportDetail | null>(null);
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
  const storyboard = reportStory(presented);
  const beat = storyboard.beats[storyStep] ?? storyboard.beats.at(-1)!;
  const nextBeatReady = storyboard.beats[storyStep + 1]?.ready;
  const feedCanvas = useRef<HTMLImageElement>(null);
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
      setLastIntake(null);
      selectedId.current = null;
      setPresentation(false);
      setStoryStep(0);
      setElapsed(0);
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
    if (worldRef.current?.paused && !w.paused)
      setPresented(latestDetail.current);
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
        // The backend listens only on this computer; other computers rely on the 1.8 s poll below.
        if (!["127.0.0.1", "localhost"].includes(location.hostname)) return;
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
          "button,input,select,textarea,a[href],[tabindex]:not([tabindex='-1'])",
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
    // A beat's clock starts once its data is in (현장 관찰 waits here for the saved clips).
    if (!presentation || world?.paused || !beat.ready) return;
    const timer = setInterval(
      () => setElapsed((v) => Math.min(v + 0.25, beat.seconds)),
      250,
    );
    return () => clearInterval(timer);
  }, [presentation, world?.paused, beat.seconds, beat.ready]);
  const finishPresentation = useCallback(() => {
    const next = presentationQueue.current.shift();
    setQueuedCount(presentationQueue.current.length);
    if (next) {
      selectedId.current = next.report_id;
      receiveDetail(next);
      setPresented(next);
      setStoryStep(0);
      setElapsed(0);
    } else setPresentation(false);
  }, [receiveDetail]);
  useEffect(() => {
    if (!presentation || world?.paused || elapsed < beat.seconds) return;
    const advance = window.setTimeout(() => {
      if (beat.phase === "observe") finishPresentation();
      // The CCTV focus animation ends on time however many cameras were chosen; observe then waits for results.
      else if (nextBeatReady || beat.phase === "focus") {
        setStoryStep((step) => step + 1);
        setElapsed(0);
      }
    }, 0);
    return () => window.clearTimeout(advance);
  }, [
    presentation,
    world?.paused,
    elapsed,
    beat.seconds,
    beat.phase,
    nextBeatReady,
    finishPresentation,
  ]);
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
        try {
          await register(new Blob(pieces, { type: rec.mimeType }), "audio", "");
          setNotice(
            "음성을 첨부했습니다. 내용을 글로 적으면 분석에 함께 반영됩니다.",
          );
        } catch (e) {
          setNotice((e as Error).message);
        } finally {
          microphone.current = null;
          setAudioRecording(false);
        }
      };
      rec.start();
      setAudioRecording(true);
      setNotice("녹음 중 · 다시 누르면 끝납니다.");
      setTimeout(() => {
        if (rec.state === "recording") rec.stop();
      }, 15000);
    } catch {
      setNotice("마이크 사용을 허용하거나 내용을 직접 입력해 주세요.");
    }
  }
  async function submit(e: React.FormEvent, includeAttachments = true) {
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
        capture_ids: includeAttachments ? shots.map((s) => s.capture_id) : [],
      });
      if (generation.current !== submittedGeneration) return;
      setLastIntake(report);
      setPhoneTab("sent");
      if (presentation && world.settings.automatic) {
        presentationQueue.current.push(report);
        setQueuedCount(presentationQueue.current.length);
      } else {
        selectedId.current = report.report_id;
        receiveDetail(report);
        setPresented(report);
        setStoryStep(0);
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
  const candidateIds = new Set(
    storyboard.candidates
      .filter((candidate) => candidate.distance_m <= beat.radius)
      .map((candidate) => candidate.camera_id),
  );
  const visibleCameras = world.cameras.filter((camera) =>
    candidateIds.has(camera.id),
  );
  const scanning = beat.phase === "scan" || beat.phase === "rank";
  const channels = scanning
    ? visibleCameras
    : beat.phase === "focus"
      ? visibleCameras.filter((camera) => storyboard.chosen.includes(camera.id))
      : [];
  const incident = world.incidents.find(
    (event) => event.id === visual?.analysis?.decision?.linked_incident_id,
  );
  const shot = {
    phase: beat.phase,
    radius: beat.radius,
    cameras: visibleCameras,
    chosen:
      beat.phase === "rank" || beat.phase === "focus" ? storyboard.chosen : [],
    incident: incident?.position,
    reportText: visual?.description ?? "",
    feed: channels.length
      ? {
          channels,
          // Every channel gets shown within the beat, however many there are.
          fps: Math.max(
            scanning ? storyboard.sampleFps : storyboard.focusFps,
            channels.length / beat.seconds,
          ),
          output: feedCanvas,
        }
      : undefined,
  };
  return (
    <main className="game-shell">
      <div className="game-canvas">
        <CityScene
          world={world}
          pose={pose}
          mode={mode}
          onPose={savePose}
          focusPoint={focus}
          story={presentation ? shot : undefined}
        />
      </div>
      <header className="game-topbar">
        <div className="game-place">
          <div className="game-wordmark">
            <span className="brand-compass">S</span>SafeLink
          </div>
          {/* Styled after a Korean road-name plate: where the walker is now. */}
          <span className="place-sign" aria-label={`현재 위치 해온동 ${zoneAt(world.player.x, world.player.z)}`}>
            해온동 <b>{zoneAt(world.player.x, world.player.z)}</b>
          </span>
          {world.paused && <span className="paused-flag">일시정지</span>}
        </div>
        <nav className="game-tools" aria-label="도시 탐험 메뉴">
          <a href="/admin" target="_blank" rel="noreferrer">
            관리자 화면 <span aria-hidden="true">↗</span>
          </a>
          <a href="/admin/live" target="_blank" rel="noreferrer">
            분석 로그 <span aria-hidden="true">↗</span>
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
            onClick={() => {
              document.exitPointerLock?.();
              setSettingsOpen(true);
            }}
          >
            <Icon name="settings" /> 설정
          </button>
        </nav>
      </header>
      {!presentation && !mapOpen && world.settings.help && (
        <aside className="explore-hint" aria-label="조작 안내">
          <p>거리를 걸으며 문제를 찾고, 오른쪽 휴대폰으로 신고하세요.</p>
          <dl>
            <dt>
              <kbd>W</kbd>
              <kbd>A</kbd>
              <kbd>S</kbd>
              <kbd>D</kbd>
            </dt>
            <dd>걷기</dd>
            <dt>마우스</dt>
            <dd>둘러보기 (화면을 한 번 클릭)</dd>
            <dt>
              <kbd>우클릭</kbd>
            </dt>
            <dd>마우스 풀기 · 휴대폰 조작</dd>
            <dt>
              <kbd>M</kbd>
            </dt>
            <dd>지도</dd>
            <dt>
              <kbd>V</kbd>
            </dt>
            <dd>1인칭 · 3인칭 전환</dd>
          </dl>
        </aside>
      )}
      {!presentation && (
        <div className="crosshair" aria-hidden="true">
          ＋
        </div>
      )}
      {world.settings.minimap && !mapOpen && !presentation && (
        <aside className="mini-map">
          <CityMap
            cityOnly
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
            <Icon name="map" /> 지도 크게 보기 <kbd>M</kbd>
          </button>
        </aside>
      )}
      {presentation && (
        <ReportPresentation
          report={presented}
          beat={beat}
          story={storyboard}
          paused={world.paused}
          queued={queuedCount}
          feed={feedCanvas}
          showingFeed={channels.length > 0}
          onSkip={() => {
            if (presented)
              void demoApi(
                `reports/${presented.report_id}/presentation/skip`,
                "POST",
                { generation: world.generation },
              ).catch(() => {});
            finishPresentation();
          }}
        />
      )}
      <ReporterPhone
        key={world.generation}
        tab={phoneTab}
        setTab={setPhoneTab}
        point={currentPoint as [number, number]}
        player={world.player}
        picked={Boolean(picked)}
        onPoint={(x, z) => setPicked([x, z])}
        description={description}
        setDescription={setDescription}
        details={details}
        setDetails={setDetails}
        occurred={occurred}
        setOccurred={setOccurred}
        shots={shots}
        removeShot={(id) =>
          setShots((items) => items.filter((x) => x.capture_id !== id))
        }
        photograph={photograph}
        recordVideo={recordVideo}
        recordAudio={recordAudio}
        dictate={dictate}
        recording={recording}
        audioRecording={audioRecording}
        busy={busy}
        paused={world.paused}
        submit={submit}
        reports={reports}
        selected={selected}
        submitted={lastIntake}
        notice={notice}
      />
      <footer className="game-footer">
        <span>가상 도시 시연 · 실제 장소와 사람이 아닙니다</span>
        <span>접수된 신고 {reports.length}건</span>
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
              <h2>{pickLocation ? "신고 위치를 선택하세요" : "해온동 지도"}</h2>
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
              <h2>설정</h2>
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
