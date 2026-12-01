"use client";
import { CityMap } from "./map/city-map";
import { fromGeo, toGeo } from "@/lib/city-types";
import { relevanceLabel } from "@/lib/labels";
import type {
  ReportSummary,
  Camera,
  AnalysisCamera,
  PublicRecommendation,
} from "@/lib/api";
import "@/styles/city.css";
export type MapProps = {
  reports: ReportSummary[];
  cameras: Camera[];
  selected: ReportSummary | null;
  ranking: AnalysisCamera[];
  draft: [number, number] | null;
  picking: boolean;
  showPublic: boolean;
  onPick: (point: [number, number]) => void;
  onSelect: (reportId: string) => void;
  onPublicCount?: (count: { shown: number; total: number } | null) => void;
  recommended?: PublicRecommendation[];
  // Pixels covered by panels floating over the map; the selected report is fitted into the rest.
  inset?: { left: number; right: number };
};
export default function ChartMap(props: MapProps) {
  const point = (latitude: number, longitude: number) => {
    const [x, z] = fromGeo(latitude, longitude);
    return { x, z };
  };
  const chosen = props.draft
    ? point(...props.draft)
    : props.selected
      ? {
          ...point(props.selected.latitude, props.selected.longitude),
          id: props.selected.report_id,
        }
      : null;
  const recommendationRanks = new Map(
    props.recommended?.map((entry, index) => [
      entry.id,
      { ...entry, rank: index + 1 },
    ]),
  );
  const rankedCameras = props.selected
    ? props.ranking.flatMap((row) => {
        const camera = props.cameras.find(
          (entry) => entry.id === row.camera_id,
        );
        if (!camera || camera.latitude === null || camera.longitude === null)
          return [];
        const recommendation = recommendationRanks.get(camera.id);
        return [
          {
            ...point(camera.latitude, camera.longitude),
            id: camera.id,
            label: `${camera.id} · ${camera.name || camera.zone || "가상 CCTV"}`,
            rank: recommendation?.rank,
            chosen: props.selected!.selected_camera_ids.includes(camera.id),
            details: [
              ...new Set([
                `신고 지점에서 ${Math.round(row.distance_m)}m`,
                ...(row.rank_score === undefined
                  ? []
                  : [`관련도 ${relevanceLabel(row.rank_score)}`]),
                ...(recommendation?.reasons ?? []),
              ]),
            ],
          },
        ];
      })
    : [];
  return (
    <div
      className="h-full min-h-[350px]"
      style={{ height: "100%", position: "relative" }}
    >
      <CityMap
        points={props.reports.map((r) => ({
          ...point(r.latitude, r.longitude),
          id: r.report_id,
          label: r.description,
        }))}
        selectedPoint={chosen}
        fitReport={Boolean(props.selected && !props.draft)}
        inset={props.inset}
        fullExtent
        radius={props.selected?.radius_m || 0}
        rankedCameras={rankedCameras}
        onPick={props.picking ? (x, z) => props.onPick(toGeo(x, z)) : undefined}
        onSelect={props.onSelect}
      />
    </div>
  );
}
