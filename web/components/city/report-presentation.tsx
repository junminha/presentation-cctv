/* eslint-disable @next/next/no-img-element -- A saved CCTV frame keeps its original pixels. */
import { useEffect, useRef, useState, type RefObject } from "react";
import { bPath, type ReportDetail } from "@/lib/api";
import { OUTCOME } from "@/lib/labels";
import {
  STORY_LABELS,
  type StoryBeat,
  type reportStory,
} from "./report-storyboard";

const STEP = {
  report: 0,
  radius: 1,
  scan: 2,
  rank: 3,
  focus: 4,
  observe: 5,
} as const;

export function ReportPresentation({
  report,
  beat,
  story,
  paused,
  queued,
  onSkip,
  feed,
  showingFeed,
}: {
  report: ReportDetail | null;
  beat: StoryBeat;
  story: ReturnType<typeof reportStory>;
  paused: boolean;
  queued: number;
  onSkip: () => void;
  feed: RefObject<HTMLImageElement | null>;
  showingFeed: boolean;
}) {
  const { phase, radius, count } = beat;
  const analysis = report?.analysis;
  // Every selected CCTV that caught the scene, shown in turn during "현장 관찰".
  const evidences =
    analysis?.cameras.filter((camera) => camera.focus?.evidence.length) ?? [];
  const [pick, setPick] = useState(0);
  const evidence = evidences[pick % Math.max(1, evidences.length)];
  const frame = evidence?.focus?.evidence[0];
  const image =
    frame?.path &&
    bPath(`/api/v1/admin/reports/${report?.report_id}/artifacts/${frame.path}`);
  const clip =
    evidence?.focus?.clip_id &&
    bPath(`/api/v1/admin/clips/${evidence.focus.clip_id}/view`);
  const observation = analysis?.summary?.cctv_observations[0]?.finding;
  const playback = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = playback.current;
    if (!video) return;
    if (paused) video.pause();
    else void video.play().catch(() => {});
  }, [paused, phase, clip]);
  useEffect(() => {
    if (paused || phase !== "observe" || evidences.length < 2) return;
    const timer = setInterval(() => setPick((value) => value + 1), 5000);
    return () => clearInterval(timer);
  }, [paused, phase, evidences.length, pick]);

  const message = {
    report: "시민 앱에서 보낸 위치와 내용이 접수됐습니다.",
    radius:
      count === undefined
        ? `신고 지점을 중심으로 ${radius}m 안을 찾습니다.`
        : `반경 ${radius}m에서 후보 CCTV ${count}대를 찾았습니다.`,
    scan: `후보 ${story.candidates.length}대의 시연 장면을 ${story.sampleFps}FPS로 번갈아 훑습니다.`,
    rank: "거리·신고 시각·장면 관련성을 함께 비교합니다.",
    focus: `${story.chosen.join(", ")} 시점을 ${story.focusFps}FPS로 집중 확인합니다.`,
    observe:
      observation ??
      analysis?.warnings[0] ??
      (report?.job.error || "CCTV에서 관련 장면을 확인하지 못했습니다."),
  }[phase];
  // Focus waits for the server to save one evidence clip per chosen CCTV; say so instead of looking stuck.
  const analysing = report?.job.state === "running" || report?.job.state === "queued";
  const clipsTotal = story.chosen.length;
  const clipsDone =
    report?.job.stage === "FOCUSED_ANALYSIS"
      ? Math.min(clipsTotal, Math.max(0, Math.round(((report.job.progress - 0.6) / 0.3) * clipsTotal)))
      : report?.job.stage === "SUMMARIZING"
        ? clipsTotal
        : 0;
  const waiting =
    phase === "focus" && analysing && clipsTotal > 0
      ? clipsDone < clipsTotal
        ? `선정 CCTV 증거 영상 저장 중 · ${clipsDone}/${clipsTotal}대 완료`
        : "증거 영상 저장 완료 · 결과 정리 중"
      : null;

  return (
    <>
      <section
        className="presentation-panel storyboard-panel"
        aria-live="polite"
      >
        <div className="storyboard-heading">
          <span className="eyebrow">신고가 고르는 CCTV</span>
          <button className="quiet-button" onClick={onSkip}>
            연출 건너뛰기
          </button>
        </div>
        <h2 data-stage={phase}>{beat.label}</h2>
        <p className="storyboard-message">{message}</p>
        {waiting && (
          <p className="storyboard-wait" role="status">
            {waiting}
          </p>
        )}
        {report?.description && <blockquote>“{report.description}”</blockquote>}
        <ol>
          {STORY_LABELS.map((label, index) => (
            <li
              key={label}
              className={
                index === STEP[phase]
                  ? "current"
                  : index < STEP[phase]
                    ? "done"
                    : ""
              }
            >
              <span>{index + 1}</span>
              {label}
            </li>
          ))}
        </ol>
        {phase === "rank" && story.ranks.length > 0 && (
          <table className="storyboard-ranking">
            <thead>
              <tr>
                <th>CCTV</th>
                <th>거리</th>
                <th>관련성</th>
                <th>순위</th>
              </tr>
            </thead>
            <tbody>
              {story.ranks.slice(0, 6).map((camera, index) => (
                <tr
                  key={camera.camera_id}
                  className={
                    story.chosen.includes(camera.camera_id)
                      ? "chosen"
                      : undefined
                  }
                >
                  <th scope="row">{camera.camera_id}</th>
                  <td>{Math.round(camera.distance_m)}m</td>
                  <td>{camera.event_score?.toFixed(2) ?? "—"}</td>
                  <td>{index + 1}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {phase === "observe" && (
          <small>
            {analysis?.outcome ? OUTCOME[analysis.outcome]?.label : null}
            {observation
              ? " · 영상에 보이는 단서이며 담당자 확인이 필요합니다."
              : ""}
          </small>
        )}
        {paused && <small>일시정지 중</small>}
        {queued > 0 && <small>다음 신고 {queued}건 대기</small>}
      </section>
      {showingFeed && (
        <figure className="storyboard-feed" key={phase}>
          <span className="storyboard-feed-badge">
            ● 시연 CCTV · 현재 도시 모형
          </span>
          {/* An image, not a canvas: updating a 2D canvas over the 3D view left a white patch on some GPUs. */}
          <img ref={feed} width={480} height={270} alt="가상 CCTV 관찰 화면" />
          <figcaption>
            <b data-feed-camera>
              {phase === "focus"
                ? story.chosen[0]
                : story.candidates[0]?.camera_id}
            </b>
            <span>
              {phase === "focus"
                ? `${story.focusFps}FPS · 집중 관찰`
                : `${story.sampleFps}FPS · 후보 순환`}
            </span>
          </figcaption>
        </figure>
      )}
      {phase === "observe" && image && (
        <figure className="storyboard-feed presentation-evidence">
          <span className="storyboard-feed-badge">● 저장된 CCTV 장면</span>
          {clip ? (
            <video
              ref={playback}
              aria-label="선정 CCTV 녹화 영상"
              src={clip}
              poster={image}
              muted
              loop
              playsInline
              controls
            />
          ) : (
            <img src={image} alt="선정 CCTV의 실제 도시 관찰 프레임" />
          )}
          <figcaption>
            <b>{evidence?.camera_id}</b>
            {evidences.length > 1 ? (
              <span className="evidence-picks">
                {evidences.map((camera, index) => (
                  <button
                    key={camera.camera_id}
                    type="button"
                    aria-pressed={camera === evidence}
                    onClick={() => setPick(index)}
                  >
                    {camera.camera_id}
                  </button>
                ))}
              </span>
            ) : (
              <span>신고 시각의 가상 CCTV 구간</span>
            )}
          </figcaption>
        </figure>
      )}
    </>
  );
}
