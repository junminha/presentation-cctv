"use client";

import { useState } from "react";
import { bPath, type ReportSummary } from "@/lib/api";
import { ago, INCIDENT, jobLabel, kstTime, OUTCOME, reportNo, sourceLabel } from "@/lib/labels";
import { urgentOpen, useNow } from "@/lib/urgent";
import { ConsoleTabs } from "./console-tabs";

const CONNECTION = { connecting: "연결 중", live: "실시간", offline: "재연결 중" } as const;

const complete = (report: ReportSummary) => !!(report.review?.confirmed_at || report.review?.closed_at);
// "전체" is read top-down in this order, so what waits on the operator comes first.
const SECTIONS: { title: string; match: (report: ReportSummary) => boolean }[] = [
  { title: "미확인 긴급", match: urgentOpen },
  { title: "확인 후 대응 중인 긴급", match: (report) => report.priority === "urgent" && !urgentOpen(report) && !complete(report) },
  { title: "그 외 미종결", match: (report) => report.priority !== "urgent" && !complete(report) },
  { title: "확인 완료·종결", match: complete },
];

export function ReportQueue({ reports, selectedId, connection, updatedAt, onSelect }: {
  reports: ReportSummary[];
  selectedId: string | null;
  connection: keyof typeof CONNECTION;
  // Server time of the last live snapshot; shown while reconnecting so a stale list is obvious.
  updatedAt?: string;
  onSelect: (id: string) => void;
}) {
  const now = useNow();
  const [filter, setFilter] = useState<"all" | "urgent" | "processing" | "completed">("all");
  const groups = {
    all: reports,
    urgent: reports.filter((report) => report.priority === "urgent" && !complete(report)),
    processing: reports.filter((report) => !complete(report)),
    completed: reports.filter(complete),
  };
  const filtered = groups[filter];
  const sections = filter === "all"
    // Each report goes to the first section it matches, so none is listed twice.
    ? SECTIONS.map((section, index) => ({ title: section.title, items: filtered.filter((report) => SECTIONS.findIndex((row) => row.match(report)) === index) }))
      .filter((section) => section.items.length)
    : [{ title: "", items: filtered }];

  // A render helper, not a component: a component declared here would remount (and drop focus) on every snapshot.
  function item(report: ReportSummary) {
    const active = report.report_id === selectedId;
    const outcome = report.job.state === "completed" || report.job.state === "failed" ? OUTCOME[report.job.stage] : null;
    const tone = outcome?.tone === "alert" ? "text-beacon" : outcome?.tone === "warn" ? "text-amber" : "text-ink-soft";
    const closed = !!report.review?.closed_at;
    return (
      <li key={report.report_id}>
        <button
          onClick={() => onSelect(report.report_id)}
          aria-current={active ? "true" : undefined}
          className={`queue-report block w-full border-b border-rule px-4 py-3 text-left ${active ? "queue-selected bg-chart" : "hover:bg-chart"}`}
        >
          <div className="flex flex-wrap items-center gap-2">
            {report.priority === "urgent" && !closed && (
              <span className={`px-1.5 py-0.5 text-xs font-bold ${report.alert_acknowledged ? "border border-signal text-signal" : "bg-signal text-white"}`}>
                긴급{report.alert_acknowledged ? " · 확인됨" : ""}
              </span>
            )}
            {report.priority === "high" && !closed && <span className="border border-amber px-1.5 py-0.5 text-xs font-bold text-amber">높음</span>}
            <strong className="text-sm">{report.incident_type ? INCIDENT[report.incident_type] ?? report.incident_type : "분류 전"}</strong>
          </div>
          <p className="mt-1 line-clamp-2 text-sm">{report.description || "위치만 보낸 신고"}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span>접수 {ago(report.created_at, now)}</span>
            {jobLabel(report.job) && <span className={`font-medium ${tone}`}>
              {report.job.state === "running" && <span className="beacon-pulse mr-1">●</span>}
              {jobLabel(report.job)}
            </span>}
            {closed && <span className="ml-auto text-ink-soft">종결</span>}
            {report.review?.confirmed_at && !closed && <span className="ml-auto text-tide">확인 완료</span>}
          </div>
          <div className="mt-1 flex items-center gap-2 font-mono text-xs text-ink-soft">
            <span>{kstTime(report.created_at)}</span>
            <span>{reportNo(report.report_id)}</span>
            <span className="ml-auto">{sourceLabel(report.source)}</span>
          </div>
        </button>
      </li>
    );
  }

  return (
    <div className="report-queue">
      <div className="sticky top-0 z-10 border-b border-rule bg-surface px-4 pb-3 pt-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold">접수된 신고</h2>
          <span className={`text-right font-mono text-xs ${connection === "live" ? "text-tide" : "text-amber"}`}>
            ● {CONNECTION[connection]}
            {connection === "offline" && updatedAt && <> · 마지막 갱신 {kstTime(updatedAt)} ({ago(updatedAt, now)})</>}
          </span>
        </div>
      </div>
      <ConsoleTabs label="신고 목록 필터" value={filter} onChange={setFilter} items={[
        { id: "all", label: <>전체 <span className="font-mono">{groups.all.length}</span></> },
        { id: "urgent", label: <>긴급 <span className="font-mono">{groups.urgent.length}</span></> },
        { id: "processing", label: <>처리 중 <span className="font-mono">{groups.processing.length}</span></> },
        { id: "completed", label: <>완료 <span className="font-mono">{groups.completed.length}</span></> },
      ]}>
      <a href={bPath("/api/v1/admin/exports/reports.csv")} download
        className="queue-export block border border-ink px-3 py-1.5 text-center text-xs font-bold">
        CSV 내보내기
      </a>
      {filtered.length === 0 ? (
        <p className="p-4 text-sm text-ink-soft">{reports.length ? "해당 상태의 신고가 없습니다." : "아직 접수된 신고가 없습니다."}</p>
      ) : sections.map((section) => (
        <section key={section.title || "list"} aria-label={section.title || undefined}>
          {section.title && <h3 className="border-b border-rule bg-chart px-4 py-1.5 text-xs font-bold">{section.title} <span className="font-mono">{section.items.length}건</span></h3>}
          <ul>{section.items.map(item)}</ul>
        </section>
      ))}
      </ConsoleTabs>
    </div>
  );
}
