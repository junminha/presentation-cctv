import type { Analysis } from "./api";

// Original administrator components keep their markup/styles; only demo values differ.
export const demoUi = {
  cameraEditing: false,
  mapCameraLayer: false,
  minimumRadius: 100,
  cameraDescription:
    "도시에 고정 배치된 가상 CCTV입니다. 위치와 촬영 방향은 편집할 수 없습니다.",
  cameraConsent: "가상 도시 시연 카메라로 고정되어 있습니다.",
  cameraUse: "이 카메라를 도시 시연 분석에 사용합니다.",
  syncLoading: "도시에서 카메라 상태를 가져오는 중…",
  syncError: "도시 카메라 상태를 가져오지 못했습니다.",
  agentLabel: "시연",
  frameError: "현재 장면을 만들지 못했습니다. 잠시 후 다시 눌러 주세요.",
  artifactCaption: "가상 도시의 실제 렌더 프레임 · 시연 규칙 분석",
  preserveCaption: "기록된 도시의 CCTV 재생 영상 · SHA256 기록",
  preserveEmpty: "집중 분석된 카메라의 영상 구간이 생기면 보존할 수 있습니다.",
  reviewCaption: "ⓘ 가상 도시 시연 규칙 결과 · 담당자 확인 필요",
  reviewDescription:
    "도시 상태와 기하 샘플로 분석 과정을 재현합니다. 기관 연결은 모의 전송으로 기록됩니다.",
  exitLabel: "도시 열기",
  exitPath: "/",
};

export function bindDemoAnalysis(analysis: Analysis | null): Analysis | null {
  if (!analysis?.decision || analysis.decision.linked_incident_id)
    return analysis;
  const note =
    "자동 연결된 사건 없음 · 종결하면 분석에 나온 후보 사건이 모두 해결됩니다.";
  return {
    ...analysis,
    warnings: analysis.warnings.includes(note)
      ? analysis.warnings
      : [...analysis.warnings, note],
  };
}
