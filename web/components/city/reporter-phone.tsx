"use client";
/* eslint-disable @next/next/no-img-element -- Captured photos are local data URLs. */
import { useEffect, useState, type FormEvent } from "react";
import { CityMap } from "../map/city-map";
import { api, type ReportDetail, type ReportSummary } from "@/lib/api";
import "@/styles/reporter-ui.css";
import city from "../../../shared/city.json";

// Nearest neighborhood block names the point; virtual city, so no street address exists.
function placeName([x, z]: number[]) {
  const block = city.blocks.reduce((a, b) =>
    Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a,
  );
  return `해온동 ${block.zone} 부근 (${Math.round(x)}, ${Math.round(z)})`;
}

type Shot = { capture_id: string; kind: string; preview: string };
type Props = {
  tab: string;
  setTab: (tab: string) => void;
  point: [number, number];
  player: { x: number; z: number };
  picked: boolean;
  onPoint: (x: number, z: number) => void;
  description: string;
  setDescription: (s: string) => void;
  details: string;
  setDetails: (s: string) => void;
  occurred: string;
  setOccurred: (s: string) => void;
  shots: Shot[];
  removeShot: (id: string) => void;
  photograph: () => void;
  recordVideo: () => void;
  recordAudio: () => void;
  dictate: () => void;
  recording: boolean;
  audioRecording: boolean;
  busy: boolean;
  paused: boolean;
  submit: (event: FormEvent, includeAttachments: boolean) => void;
  reports: ReportSummary[];
  selected: ReportDetail | null;
  submitted: ReportDetail | null;
  notice: string;
};
function Glyph({ name, size = 22 }: { name: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {name === "camera" ? (
        <>
          <path d="M14.5 4h-5L7 7H3v13h18V7h-4z" />
          <circle cx="12" cy="13" r="3.5" />
        </>
      ) : name === "mic" ? (
        <>
          <rect x="9" y="2" width="6" height="12" rx="3" />
          <path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8" />
        </>
      ) : name === "video" ? (
        <>
          <rect x="3" y="6" width="12" height="12" rx="2" />
          <path d="m15 10 6-4v12l-6-4" />
        </>
      ) : name === "pin" ? (
        <>
          <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" />
          <circle cx="12" cy="10" r="2.5" />
        </>
      ) : name === "send" ? (
        <>
          <path d="m22 2-7 20-4-9L2 9Z" />
          <path d="m22 2-11 11" />
        </>
      ) : name === "list" ? (
        <>
          <path d="M8 6h13M8 12h13M8 18h13M3 6h.1M3 12h.1M3 18h.1" />
        </>
      ) : name === "settings" ? (
        <>
          <path d="M4 5h16M4 12h16M4 19h16M9 2v6M16 9v6M9 16v6" />
        </>
      ) : name === "alert" ? (
        <>
          <path d="m12 3 10 18H2Z" />
          <path d="M12 9v4m0 4h.01" />
        </>
      ) : name === "call" ? (
        <path d="M22 17v3a2 2 0 0 1-2 2C10 21 3 14 2 4a2 2 0 0 1 2-2h3l2 6-3 2c2 4 4 6 8 8l2-3Z" />
      ) : name === "back" ? (
        <path d="m15 5-7 7 7 7" />
      ) : (
        <path d="m9 5 7 7-7 7" />
      )}
    </svg>
  );
}
const status = (r: ReportSummary) =>
  r.review?.closed_at
    ? "처리 완료"
    : r.review?.confirmed_at
      ? "담당자 확인"
      : r.job.state === "completed"
      ? "확인 대기"
      : r.job.state === "failed"
        ? "확인 필요"
        : "분석 중";
function readPreferences() {
  const defaults = { image: true, audio: true, video: true };
  try {
    const saved = JSON.parse(
      localStorage.getItem("safelink.demo.reporter.preferences") || "{}",
    );
    return {
      consent: saved.consent !== false,
      captures: {
        image: saved.captures?.image !== false,
        audio: saved.captures?.audio !== false,
        video: saved.captures?.video !== false,
      },
    };
  } catch {
    return { consent: true, captures: defaults };
  }
}
export function ReporterPhone(p: Props) {
  // The phone is laid out at 360×800 and scaled as a whole, so fullscreen keeps its proportions.
  useEffect(() => {
    const fit = () =>
      document.documentElement.style.setProperty(
        "--phone-scale",
        String(Math.min((innerHeight - 125) / 800, (innerWidth * 0.4) / 360)),
      );
    fit();
    addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, []);
  const [open, setOpen] = useState(false),
    [emergency, setEmergency] = useState(false);
  const [captureKinds, setCaptureKinds] = useState(
    () => readPreferences().captures,
  );
  const [consent, setConsent] = useState(() => readPreferences().consent);
  useEffect(() => {
    try {
      localStorage.setItem(
        "safelink.demo.reporter.preferences",
        JSON.stringify({ consent, captures: captureKinds }),
      );
    } catch {}
  }, [consent, captureKinds]);
  const [draftPoint, setDraftPoint] = useState<[number, number]>(p.point);
  const [inspected, setInspected] = useState<ReportDetail | null>(null),
    [loadError, setLoadError] = useState("");
  const live = p.reports.find((r) => r.report_id === inspected?.report_id);
  const viewed = inspected
    ? {
        ...inspected,
        job: live?.job || inspected.job,
        review: live?.review || inspected.review,
      }
    : null;
  async function inspect(id: string) {
    try {
      setInspected(await api<ReportDetail>(`/api/v1/admin/reports/${id}`));
      p.setTab("detail");
      setLoadError("");
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }
  useEffect(() => {
    if (p.tab !== "detail" || !inspected?.report_id) return;
    let active = true;
    api<ReportDetail>(`/api/v1/admin/reports/${inspected.report_id}`)
      .then((r) => {
        if (active) setInspected(r);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [
    p.tab,
    inspected?.report_id,
    live?.job.state,
    live?.review?.confirmed_at,
    live?.review?.closed_at,
  ]);
  const captureOptions = [
    {
      kind: "image",
      label: "사진",
      hint: "눌러서 촬영",
      icon: "camera",
      action: p.photograph,
    },
    {
      kind: "audio",
      label: "녹음",
      hint: p.audioRecording ? "녹음 중 · 끝내기" : "눌러서 녹음",
      icon: "mic",
      action: p.recordAudio,
    },
    {
      kind: "video",
      label: "짧은 영상",
      hint: p.recording ? "촬영 중…" : "5초 촬영",
      icon: "video",
      action: p.recordVideo,
    },
  ];
  const title =
    p.tab === "report"
      ? "신고하기"
      : p.tab === "mine"
        ? "내 신고"
        : p.tab === "settings"
          ? "설정"
          : p.tab === "location"
            ? "위치 수정"
            : "신고 상세";
  return (
    <aside className="report-phone reporter-app" aria-label="시민 신고 휴대폰">
      <div className="reporter-scroll">
        {p.tab === "sent" && p.submitted ? (
          <div className="reporter-sent">
            <div className="reporter-sent-hero">
              <svg viewBox="0 0 360 250" aria-hidden>
                {[45, 80, 118, 160].map((r) => (
                  <circle
                    key={r}
                    cx={180}
                    cy={105}
                    r={r}
                    fill="none"
                    stroke="#0D7F81"
                    opacity={0.5}
                  />
                ))}
                <circle cx={180} cy={105} r={34} fill="#0D7F81" />
                <path
                  d="m165 104 11 11 19-22"
                  fill="none"
                  stroke="white"
                  strokeWidth={4}
                />
              </svg>
              <h2>신고가 접수됐어요</h2>
              <p>
                신고번호 <b>{p.submitted.report_id.slice(0, 6)}</b>
              </p>
            </div>
            <div className="reporter-sent-sheet">
              <p>
                위치가 담당자에게 전달됐어요. 진행 상황은 내 신고에서 볼 수
                있어요.
              </p>
              <button
                className="reporter-send"
                onClick={() => inspect(p.submitted!.report_id)}
              >
                내 신고 상태 보기
              </button>
              <button
                className="reporter-secondary"
                onClick={() => p.setTab("report")}
              >
                처음 화면으로
              </button>
            </div>
          </div>
        ) : p.tab === "report" ? (
          <form
            id="citizen-report"
            onSubmit={(event) => p.submit(event, consent)}
          >
            <div className="reporter-hero">
              <CityMap
                dark
                followPlayer
                player={{ x: p.point[0], z: p.point[1] }}
                selectedPoint={{ x: p.point[0], z: p.point[1] }}
                radius={100}
              />
              <div className="reporter-top">
                <h2>{title}</h2>
                <button
                  type="button"
                  aria-label="신고 앱 설정"
                  onClick={() => p.setTab("settings")}
                >
                  <Glyph name="settings" />
                </button>
              </div>
              <span className="reporter-map-caption">
                반경 100m 안 CCTV 탐색
              </span>
              <div className="reporter-place">
                <Glyph name="pin" />
                <div>
                  <b>
                    {placeName(p.point)}
                  </b>
                  <small>
                    {p.picked ? "지도에서 고친 위치" : "현재 위치 자동 확인"}
                  </small>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDraftPoint(p.point);
                    p.setTab("location");
                  }}
                >
                  위치 수정
                </button>
              </div>
            </div>
            <div className="reporter-sheet">
              <div className="reporter-sos">
                <Glyph name="alert" size={18} />
                <span>생명이 위험하면 먼저 전화</span>
                {["112", "119"].map((n) => (
                  <button
                    type="button"
                    key={n}
                    onClick={() => setEmergency(true)}
                  >
                    <Glyph name="call" size={13} />
                    {n}
                  </button>
                ))}
              </div>
              {emergency && (
                <p className="reporter-note">
                  시연 화면입니다. 실제 전화는 연결하지 않습니다.
                </p>
              )}
              <div className="reporter-details">
                <div className="reporter-details-top">
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpen((v) => !v)}
                  >
                    <b>상황 자세히 적기</b>
                    <small>무슨 일 · 상세 위치 · 언제 — 모두 선택</small>
                  </button>
                  <button
                    type="button"
                    className="reporter-speak"
                    onClick={() => {
                      setOpen(true);
                      p.dictate();
                    }}
                  >
                    <Glyph name="mic" size={16} />
                    말로 입력
                  </button>
                  <button
                    type="button"
                    aria-label="상황 입력 펼치기"
                    onClick={() => setOpen((v) => !v)}
                  >
                    {open ? "⌃" : "⌄"}
                  </button>
                </div>
                {open && (
                  <div className="reporter-fields">
                    <label>
                      무슨 일인가요 <span>선택</span>
                      <textarea
                        placeholder="예: 정문 안쪽 복도에 사람이 쓰러져 있어요"
                        value={p.description}
                        onChange={(e) => p.setDescription(e.target.value)}
                        maxLength={4000}
                        rows={3}
                      />
                    </label>
                    <label>
                      상세 위치 <span>선택</span>
                      <input
                        placeholder="예: 공학관 2층 엘리베이터 앞"
                        value={p.details}
                        onChange={(e) => p.setDetails(e.target.value)}
                        maxLength={1000}
                      />
                    </label>
                    <label>
                      언제 일어났나요 <span>선택</span>
                    </label>
                    <div className="reporter-chips">
                      {[
                        ["방금", 0],
                        ["10분 전", 10],
                        ["30분 전", 30],
                        ["1시간 넘게", 60],
                      ].map(([name, minutes]) => (
                        <button
                          type="button"
                          key={name}
                          onClick={() => {
                            const at = new Date(
                              Date.now() - Number(minutes) * 60000,
                            );
                            p.setOccurred(
                              new Date(
                                at.getTime() - at.getTimezoneOffset() * 60000,
                              )
                                .toISOString()
                                .slice(0, 19),
                            );
                          }}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                    <input
                      aria-label="발생 시각"
                      type="datetime-local"
                      step={1}
                      value={p.occurred}
                      onChange={(e) => p.setOccurred(e.target.value)}
                    />
                  </div>
                )}
              </div>
              <div className="reporter-attachments-title">
                <span>함께 보낼 자료</span>
                <small>필요한 것만 눌러서 찍어요</small>
              </div>
              <div className="reporter-captures">
                {captureOptions
                  .filter(
                    (c) =>
                      consent &&
                      captureKinds[c.kind as keyof typeof captureKinds],
                  )
                  .map((c) => {
                    const attached = p.shots.some((s) => s.kind === c.kind);
                    return (
                      <button
                        type="button"
                        key={c.kind}
                        aria-label={c.kind === "audio" ? "음성 녹음" : c.label}
                        className={attached ? "attached" : ""}
                        onClick={c.action}
                        disabled={c.kind === "video" && p.recording}
                      >
                        <span>
                          <Glyph name={c.icon} size={25} />
                          <i>{attached ? "✓" : "+"}</i>
                        </span>
                        <b>{c.label}</b>
                        <small>
                          {attached ? "첨부됨 · 다시 촬영" : c.hint}
                        </small>
                      </button>
                    );
                  })}
              </div>
              {!consent && (
                <p className="reporter-note">
                  첨부 자료 사용에 동의하지 않아 위치와 적은 내용만 보내요.
                </p>
              )}
              {consent && p.shots.length > 0 && (
                <div className="reporter-shots">
                  {p.shots.map((s) => (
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
                        onClick={() => p.removeShot(s.capture_id)}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </form>
        ) : (
          <>
            <header className="reporter-page-title">
              {p.tab !== "mine" && (
                <button
                  aria-label="뒤로"
                  onClick={() =>
                    p.setTab(
                      p.tab === "settings" || p.tab === "location"
                        ? "report"
                        : "mine",
                    )
                  }
                >
                  <Glyph name="back" />
                </button>
              )}
              <h2>{title}</h2>
            </header>
            {p.tab === "location" ? (
              <div className="reporter-location">
                <p>지도를 움직여 핀을 사건 위치에 맞춰 주세요.</p>
                <CityMap
                  dark
                  centerPin
                  radius={100}
                  selectedPoint={{ x: draftPoint[0], z: draftPoint[1] }}
                  player={p.player}
                  onPick={(x, z) => setDraftPoint([x, z])}
                />
                <div className="reporter-location-dock">
                  <b>
                    {placeName(draftPoint)}
                  </b>
                  <button
                    className="reporter-send"
                    onClick={() => {
                      p.onPoint(...draftPoint);
                      p.setTab("report");
                    }}
                  >
                    이 위치 사용
                  </button>
                </div>
              </div>
            ) : p.tab === "mine" ? (
              <div className="reporter-report-list">
                <p>내가 보낸 신고만 보여요</p>
                {!p.reports.length ? (
                  <p>
                    아직 보낸 신고가 없어요. 신고하기 탭에서 위치만으로도 바로
                    신고할 수 있어요.
                  </p>
                ) : (
                  p.reports.map((r) => (
                    <button
                      key={r.report_id}
                      onClick={() => inspect(r.report_id)}
                    >
                      <i />
                      <div>
                        <header>
                          <time>
                            {new Date(r.created_at).toLocaleTimeString(
                              "ko-KR",
                              { hour: "2-digit", minute: "2-digit" },
                            )}
                          </time>
                          <span>{status(r)}</span>
                        </header>
                        <b>{r.description || "적지 않음 · 위치로만 신고"}</b>
                        <small>해온동 · 신고 {r.report_id.slice(0, 6)}</small>
                      </div>
                      <Glyph name="right" size={18} />
                    </button>
                  ))
                )}
              </div>
            ) : p.tab === "settings" ? (
              <div className="reporter-settings">
                <h3>첨부 자료</h3>
                <p>상황 확인에 쓸 자료를 직접 선택해요.</p>
                <label>
                  첨부 자료 사용에 동의
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                </label>
                {captureOptions.map((c) => (
                  <label key={c.kind}>
                    {c.label} 버튼 표시
                    <input
                      type="checkbox"
                      checked={
                        captureKinds[c.kind as keyof typeof captureKinds]
                      }
                      onChange={(e) =>
                        setCaptureKinds({
                          ...captureKinds,
                          [c.kind]: e.target.checked,
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            ) : (
              viewed && (
                <div className="reporter-report-detail">
                  <span className="reporter-status-pill">{status(viewed)}</span>
                  <h3>{viewed.description || "위치로만 신고"}</h3>
                  <p>{viewed.details}</p>
                  <ol>
                    {["접수", "CCTV 확인", "담당자 확인", "처리 완료"].map(
                      (step, i) => (
                        <li
                          key={step}
                          className={
                            viewed.review?.closed_at ||
                            (i < 3 && viewed.review?.confirmed_at) ||
                            (i < 2 && viewed.job.state === "completed")
                              ? "done"
                              : ""
                          }
                        >
                          {step}
                        </li>
                      ),
                    )}
                  </ol>
                  <h4>신고 내용</h4>
                  <p>
                    {viewed.analysis?.summary?.recommended_next_step ||
                      "신고를 접수했어요. 처리 상황이 바뀌면 이 화면에서 확인할 수 있어요."}
                  </p>
                </div>
              )
            )}
          </>
        )}
        {p.notice && (
          <p className="reporter-notice" role="status">
            {p.notice}
          </p>
        )}
        {loadError && (
          <p className="reporter-notice reporter-error">{loadError}</p>
        )}
        {p.selected?.job.state === "failed" && (
          <p className="reporter-notice reporter-error">
            {p.selected.job.error}
          </p>
        )}
      </div>
      {p.tab === "report" && (
        <div className="reporter-dock">
          <div className="reporter-manifest">
            <span>보낼 내용</span>
            <b>
              <Glyph name="pin" size={13} />
              위치
            </b>
            {captureOptions
              .filter((c) => consent && p.shots.some((s) => s.kind === c.kind))
              .map((c) => (
                <b key={c.kind}>
                  <Glyph name={c.icon} size={13} />
                  {c.label}
                </b>
              ))}
          </div>
          <button
            form="citizen-report"
            className="reporter-send"
            disabled={p.busy || p.paused || p.recording || p.audioRecording}
          >
            {p.busy
              ? "신고 접수 중…"
              : p.paused
                ? "도시 일시정지 중"
                : "신고 보내기"}
          </button>
          <p>아무것도 적지 않아도 위치로 바로 신고돼요</p>
        </div>
      )}
      {(p.tab === "report" || p.tab === "mine") && (
        <nav className="reporter-tabs" aria-label="신고 앱 메뉴">
          {[
            { tab: "report", name: "신고하기", icon: "send" },
            { tab: "mine", name: "내 신고", icon: "list" },
          ].map((item) => (
            <button
              role="tab"
              aria-selected={p.tab === item.tab}
              key={item.tab}
              onClick={() => p.setTab(item.tab)}
            >
              <span>
                <Glyph name={item.icon} size={23} />
              </span>
              {item.name}
            </button>
          ))}
        </nav>
      )}
    </aside>
  );
}
