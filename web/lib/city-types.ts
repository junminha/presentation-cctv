export type Pose = {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  view: "first" | "third";
};
export type Incident = {
  id: string;
  type: string;
  status: "active" | "resolved";
  zone: string;
  variant: number;
  position: { x: number; y: number; z: number };
};
export type CityCamera = {
  id: string;
  name: string;
  zone: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  fov: number;
  range: number;
};
export type World = {
  city_version?: string;
  generation: string;
  revision: number;
  seed: number;
  tick: number;
  at_utc: string;
  paused: boolean;
  player: Pose;
  incidents: Incident[];
  cameras: CityCamera[];
  settings: {
    sound: boolean;
    help: boolean;
    minimap: boolean;
    automatic: boolean;
    quality: string;
    sensitivity: number;
  };
};
export const LAT = 35.1336,
  LNG = 129.103;
export const toGeo = (x: number, z: number): [number, number] => [
  LAT - z / 111320,
  LNG + x / (111320 * Math.cos((LAT * Math.PI) / 180)),
];
export const fromGeo = (lat: number, lng: number): [number, number] => [
  (lng - LNG) * 111320 * Math.cos((LAT * Math.PI) / 180),
  (LAT - lat) * 111320,
];
