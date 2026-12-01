"use client";

import dynamic from "next/dynamic";

export type MapPoint = { x: number; z: number; id?: string; label?: string };

export type CityMapProps = {
  player?: MapPoint;
  points?: MapPoint[];
  cameras?: MapPoint[];
  rankedCameras?: (MapPoint & {
    rank?: number;
    chosen: boolean;
    details?: string[];
  })[];
  selectedPoint?: MapPoint | null;
  fitReport?: boolean;
  // Pixels covered by panels floating over the map; the selected report is fitted into the rest.
  inset?: { left: number; right: number };
  onPick?: (x: number, z: number) => void;
  onSelect?: (id: string) => void;
  radius?: number;
  dark?: boolean;
  followPlayer?: boolean;
  centerPin?: boolean;
  // Only the 3D city (the mini map): no panning into the drawn surroundings.
  cityOnly?: boolean;
  // Admin map: zoom out as far as the whole drawn map instead of stopping at the 3D city.
  fullExtent?: boolean;
};

export const CityMap = dynamic<CityMapProps>(
  () => import("./leaflet-city-map"),
  {
    ssr: false,
    loading: () => <div className="city-map-wrap" aria-busy="true" />,
  },
);
