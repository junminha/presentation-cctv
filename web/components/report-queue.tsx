"use client";

import { useState } from "react";
import { bPath, type ReportSummary } from "@/lib/api";
import { ago, INCIDENT, kstTime, OUTCOME, reportStage, sourceLabel, STAGE_NAME, STAGES, type Stage } from "@/lib/labels";
import { urgentOpen, useNow } from "@/lib/urgent";
import { ConsoleTabs } from "./console-tabs";

const CONNECTION = { connecting: "연결 중", live: "실시간", offline: "재연결 중" } as const;

const stageOf = (report: ReportSummary) => reportStage(report, report.dispatches ?? 0);
// One flat list, newest first; the tabs narrow it to one stage of the operator's flow.
const FILTERS: { id: "all" | "urgent" | Stage; short: string; name: string; match: (report: ReportSummary) => boolean }[] = [
  { id: "all", short: "전체", name: "전체", match: () => true },
  { id: "urgent", short: "긴급", name: "긴급", match: (report) => report.priority === "urgent" && !report.review?.closed_at },
  ...(["judge", "connect", "handling", "analyzing", "closed"] as const).map((stage) => ({
    id: stage, short: STAGE_NAME[stage].slice(0, 2), name: STAGE_NAME[stage], match: (report: ReportSummary) => stageOf(report) === stage,
  })),
];

// The line under the place: what the stage badge alone does not say.
function detailLine(report: ReportSummary, stage: Stage) {
  if (stage === "analyzing") {
    if (report.job.state === "queued") return report.job.stage === "awaiting_worker" ? "분석 대기 (분석 프로그램 확인 필요)" : "분석 대기";
    return `${STAGES.find((row) => row.key === report.job.stage)?.label ?? "분석"} 중`;
  }
  if (stage === "judge") return (report.job.state === "completed" || report.job.state === "failed" ? OUTCOME[report.job.stage]?.label : "") || "분석 결과 확인";
  if (stage === "connect") return `확인 완료 ${kstTime(report.review?.confirmed_at).slice(0, 5)}`;
  if (stage === "handling") return `기관 연결 ${report.dispatches ?? 0}건 · 대응 기록 ${report.response_logs ?? 0}건`;
  return `종결 ${kstTime(report.review?.closed_at).slice(0, 5)}`;
}

export function ReportQueue({ reports, selectedId, connection, updatedAt, onSelect }: {
  reports: ReportSummary[];
  selectedId: string | null;
  connection: keyof typeof CONNECTION;
  // Server time of the last live snapshot; shown while reconnecting so a stale list is obvious.
  updatedAt?: string;
  onSelect: (id: string) => void;
}) {
  const now = useNow();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const match = FILTERS.find((row) => row.id === filter)!.match;
  const items = reports.filter(match).sort((a, b) => b.created_at.localeCompare(a.created_at));

  // A render helper, not a component: a component declared here would remount (and drop focus) on every snapshot.
  function item(report: ReportSummary) {
    const active = report.report_id === selectedId;
    const stage = stageOf(report);
    const closed = stage === "closed";
    const urgent = report.priority === "urgent" && !closed;
    return (
      <li key={report.report_id}>
        <button
          onClick={() => onSelect(report.report_id)}
          aria-current={active ? "true" : undefined}
          className={`queue-report stage-${stage}${active ? " queue-selected" : ""}`}
        >
          <span className="queue-top">
            {urgent && <span className={`queue-pri${urgentOpen(report) ? " raised" : ""}`}>긴급{urgentOpen(report) ? " · 미확인" : " · 확인됨"}</span>}
            {report.priority === "high" && !closed && <span className="queue-pri high">높음</span>}
            <strong>{report.incident_type ? INCIDENT[report.incident_type] ?? report.incident_type : "분류 전"}</strong>
          </span>
          <span className="queue-desc">{report.description || "위치만 보낸 신고"}</span>
          <span className="queue-detail">{detailLine(report, stage)}</span>
          <span className="queue-meta">
            <span>{kstTime(report.created_at).slice(0, 5)} · {ago(report.created_at, now)}{report.source === "demo" && ` · ${sourceLabel(report.source)}`}</span>
            <span className={`queue-stage stage-${stage}`}>{STAGE_NAME[stage]}</span>
          </span>
        </button>
      </li>
    );
  }

  return (
    <div className="report-queue">
      <div className="queue-head">
        <h2>접수된 신고</h2>
        <span className={`queue-connection ${connection === "live" ? "live" : "stale"}`}>
          ● {CONNECTION[connection]}
          {connection === "offline" && updatedAt && <> · 마지막 갱신 {kstTime(updatedAt)} ({ago(updatedAt, now)})</>}
        </span>
      </div>
      <ConsoleTabs label="신고 목록 필터" value={filter} onChange={setFilter} items={FILTERS.map((row) => {
        const count = reports.filter(row.match).length;
        return { id: row.id, name: `${row.name} ${count}건`, label: <><span>{row.short}</span><b>{count}</b></> };
      })}>
        {items.length === 0 ? (
          <p className="queue-empty">{reports.length ? "해당 상태의 신고가 없습니다." : "아직 접수된 신고가 없습니다."}</p>
        ) : <ul>{items.map(item)}</ul>}
        <a href={bPath("/api/v1/admin/exports/reports.csv")} download className="queue-export">CSV 내보내기</a>
      </ConsoleTabs>
    </div>
  );
}
