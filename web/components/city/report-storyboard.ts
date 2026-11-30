import type { AnalysisCamera, ReportDetail } from "@/lib/api";

export const STORY_LABELS = [
  "신고 접수",
  "반경 안 CCTV",
  "후보 영상 훑기",
  "관련성 순위",
  "선정 CCTV 집중",
  "현장 관찰",
];
export type StoryPhase =
  "report" | "radius" | "scan" | "rank" | "focus" | "observe";
export type StoryBeat = {
  phase: StoryPhase;
  label: string;
  seconds: number;
  ready: boolean;
  radius: number;
  count?: number;
};
type RankRow = Pick<
  AnalysisCamera,
  "camera_id" | "distance_m" | "event_score" | "rank_score"
>;

export function reportStory(report: ReportDetail | null) {
  const analysis = report?.analysis;
  const events = report?.events ?? [];
  const search = events.findLast((event) => event.type === "search_candidates");
  const selection = events.findLast(
    (event) => event.type === "focus_selection",
  );
  const terminal =
    report?.job.state === "completed" || report?.job.state === "failed";
  const attempts =
    analysis?.search?.attempts ??
    (search?.data.attempts as
      { radius_m: number; webcams: number }[] | undefined);
  const baseRadius = report?.radius_m || 100;
  const radius = attempts?.at(-1)?.radius_m ?? baseRadius;
  const candidates =
    analysis?.candidates ??
    (search?.data.candidates as
      { camera_id: string; distance_m: number }[] | undefined) ??
    [];
  const ranks =
    analysis?.cameras ??
    (selection?.data.ranking as RankRow[] | undefined) ??
    [];
  const chosen =
    analysis?.selected_camera_ids ??
    (selection?.data.selected_ids as string[] | undefined) ??
    [];
  const sampleFps = report?.job.params?.sample_fps ?? 1;
  const focusFps = report?.job.params?.focus_fps ?? 3;
  const beats: StoryBeat[] = [
    {
      phase: "report",
      label: STORY_LABELS[0],
      seconds: 2.6,
      ready: true,
      radius: baseRadius,
    },
    ...(attempts?.length
      ? attempts
      : [{ radius_m: baseRadius, webcams: undefined }]
    ).map((attempt, index): StoryBeat => ({
      phase: "radius",
      label: index ? "검색 반경 확대" : STORY_LABELS[1],
      seconds: 2.75,
      ready: true,
      radius: attempt.radius_m,
      count: attempt.webcams,
    })),
  ];
  if (candidates.length || !terminal) {
    beats.push(
      {
        phase: "scan",
        label: STORY_LABELS[2],
        seconds: 4,
        ready: Boolean(search || analysis || terminal),
        radius,
      },
      {
        phase: "rank",
        label: STORY_LABELS[3],
        seconds: 3.5,
        ready: Boolean(selection || terminal),
        radius,
      },
    );
  }
  if (chosen.length || !terminal)
    beats.push({
      phase: "focus",
      label: STORY_LABELS[4],
      seconds: 4,
      ready: Boolean(chosen.length),
      radius,
    });
  beats.push({
    phase: "observe",
    label: STORY_LABELS[5],
    seconds: 8,
    ready: terminal,
    radius,
  });
  return { beats, candidates, ranks, chosen, sampleFps, focusFps };
}
