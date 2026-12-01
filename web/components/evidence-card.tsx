"use client";

import { forwardRef } from "react";
import type { Analysis, ReportSummary } from "@/lib/api";
import { OUTCOME } from "@/lib/labels";
import { Ranking, StageTrack } from "./report-panel";

// Candidate cameras and their evidence frames, shown on the map next to the report so the operator
// can look at them while writing to an agency in the side panel.
export const EvidenceCard = forwardRef<HTMLElement, { live: ReportSummary; analysis: Analysis | null; running: boolean }>(
  function EvidenceCard({ live, analysis, running }, ref) {
    const label = running ? "분석 중" : analysis ? OUTCOME[analysis.outcome]?.label || "분석 완료" : "분석 결과 없음";
    return (
      <section ref={ref} id="evidence-card" tabIndex={-1} aria-label="CCTV 근거" className="evidence-card">
        <details open>
          <summary><strong>CCTV 근거</strong><span>{label}</span></summary>
          {running ? (
            <>
              <StageTrack live={live} />
              <p className="evidence-card-note">분석이 끝나면 후보 카메라와 근거 장면이 여기에 나옵니다.</p>
            </>
          ) : analysis && analysis.cameras.length > 0 ? (
            <>
              <p className="evidence-card-note">{analysis.mode === "selective" ? "관련 카메라만 자세히" : analysis.mode === "all" ? "모든 카메라 자세히" : "두 방식 비교"} · {analysis.params.source === "live" ? "지금 화면" : "신고 시각 녹화"} {analysis.params.duration}초</p>
              <Ranking cameras={analysis.cameras} selected={analysis.selected_camera_ids} reportId={live.report_id} />
            </>
          ) : (
            <p className="evidence-card-note">{analysis ? "반경 안에서 분석한 카메라가 없습니다." : "이번 분석에 사용할 수 있는 결과가 없습니다."}</p>
          )}
          <p className="evidence-card-note">AI가 고른 후보입니다. 원본을 직접 확인하세요.</p>
        </details>
      </section>
    );
  },
);
