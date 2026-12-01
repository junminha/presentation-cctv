import city from "../../../shared/city.json";

// Decorative surroundings so the map does not stop at the demo city's edge. They follow the city's own
// pattern (its streets continue outward, buildings sit along them) and fade with distance.
// Not part of the simulated city: no cameras, incidents or reports live here.
type P = [number, number];
const CITY_EDGE = { x0: -232, x1: 224, z0: -176, z1: 186 };
export const SURROUND_LIMIT = { x0: -390, x1: 390, z0: -330, z1: 270 };
const SHORE = 188;
function seeded(seed: number) {
  let value = seed;
  return () => {
    value = (value * 1664525 + 1013904223) % 4294967296;
    return value / 4294967296;
  };
}
const outside = (x: number, z: number, pad = 0) =>
  Math.max(CITY_EDGE.x0 - pad - x, x - CITY_EDGE.x1 - pad, CITY_EDGE.z0 - pad - z, z - CITY_EDGE.z1 - pad, 0);
const fade = (x: number, z: number) => Math.max(0.28, 1 - outside(x, z) / 210);
// A gently wavy line between two points, like the city's hand-laid streets.
function wavy(from: P, to: P, random: () => number, amplitude = 5): P[] {
  const steps = Math.max(3, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / 14));
  const phase = random() * Math.PI * 2;
  const nx = -(to[1] - from[1]), nz = to[0] - from[0], len = Math.hypot(nx, nz) || 1;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const wobble = Math.sin(t * Math.PI * 1.6 + phase) * amplitude * Math.sin(t * Math.PI);
    return [from[0] + (to[0] - from[0]) * t + (nx / len) * wobble, from[1] + (to[1] - from[1]) * t + (nz / len) * wobble] as P;
  });
}
const SURROUNDINGS = (() => {
  const random = seeded(20261201);
  const L = SURROUND_LIMIT;
  const roads: { points: P[]; kind: "arterial" | "street" }[] = [];
  // City streets carried past the edge.
  for (const [x, top] of [[-200, -148], [-115, -153], [-47, -161], [43, -147], [105, -145], [192, -153]] as const)
    roads.push({ points: wavy([x, top], [x + (random() - 0.5) * 24, L.z0], random), kind: x === -200 || x === 43 ? "arterial" : "street" });
  for (const [z, kind] of [[-150, "street"], [0, "street"], [166, "arterial"]] as const) {
    roads.push({ points: wavy([-200, z], [L.x0, z + (random() - 0.5) * 16], random, 4), kind });
    roads.push({ points: wavy([194, z], [L.x1, z + (random() - 0.5) * 16], random, 4), kind });
  }
  roads.push({ points: wavy([218, -151], [L.x1, -245], random, 3), kind: "arterial" });
  roads.push({ points: wavy([-226, 105], [-330, SHORE - 6], random, 3), kind: "arterial" });
  // An outer loop and a few cross streets, laid out like the city's.
  roads.push({ points: wavy([L.x0, -262], [L.x1, -258], random, 7), kind: "street" });
  roads.push({ points: wavy([-305, L.z0], [-312, SHORE - 4], random, 6), kind: "street" });
  roads.push({ points: wavy([300, L.z0], [306, SHORE - 4], random, 6), kind: "street" });
  roads.push({ points: wavy([-305, -75], [-200, -70], random, 3), kind: "street" });
  roads.push({ points: wavy([194, 82], [L.x1, 90], random, 3), kind: "street" });

  const buildings: { x: number; z: number; w: number; d: number; r: number; style: number; o: number }[] = [];
  const taken: P[] = [];
  const nearRoad = (x: number, z: number) =>
    roads.some((road) => road.points.some((p) => Math.hypot(p[0] - x, p[1] - z) < 8.5));
  for (const road of roads)
    for (let i = 0; i < road.points.length - 1; i++) {
      const [ax, az] = road.points[i], [bx, bz] = road.points[i + 1];
      const angle = Math.atan2(bz - az, bx - ax);
      for (const side of [-1, 1]) {
        if (random() < 0.3) continue; // the city leaves gaps between houses too
        const w = 7 + random() * 15, d = 7 + random() * 12;
        const offset = (road.kind === "arterial" ? 13 : 10) + d / 2 + random() * 5;
        const x = (ax + bx) / 2 - Math.sin(angle) * offset * side;
        const z = (az + bz) / 2 + Math.cos(angle) * offset * side;
        if (outside(x, z) < 6 || z > SHORE - 8 || x < L.x0 || x > L.x1 || z < L.z0) continue;
        if (taken.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 17) || nearRoad(x, z)) continue;
        taken.push([x, z]);
        buildings.push({ x, z, w, d, r: angle + (random() - 0.5) * 0.2, style: Math.floor(random() * 5), o: fade(x, z) });
      }
    }
  const parks = [
    { x: -350, z: -200, w: 40, d: 46, r: 0.1 },
    { x: 345, z: 30, w: 34, d: 50, r: -0.08 },
    { x: 120, z: -300, w: 52, d: 30, r: 0.05 },
  ];
  return { roads, buildings, parks };
})();
const line = (points: P[]) => points.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");

export function CityMapArtwork({ dark }: { dark: boolean }) {
  return (
    <>
      <rect
        x={-600}
        y={-500}
        width={1200}
        height={1000}
        fill={dark ? "#172b28" : "#f2f0e8"}
      />
      {SURROUNDINGS.parks.map((p, i) => (
        <rect key={i} x={p.x - p.w / 2} y={p.z - p.d / 2} width={p.w} height={p.d}
          transform={`rotate(${(p.r * 180) / Math.PI} ${p.x} ${p.z})`}
          fill={dark ? "#243d2c" : "#cce2bc"} stroke={dark ? "#3b4b34" : "#c6d1b5"} strokeWidth={1}
          opacity={fade(p.x, p.z)} />
      ))}
      {SURROUNDINGS.roads.map((r, i) => (
        <g key={i}>
          <path d={line(r.points)} stroke={dark ? "#6b705b" : "#c6c1b5"} strokeWidth={(r.kind === "arterial" ? 11 : 7) + 1.8}
            fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <path d={line(r.points)}
            stroke={dark ? (r.kind === "arterial" ? "#595a40" : "#384436") : r.kind === "arterial" ? "#fff4c5" : "#ffffff"}
            strokeWidth={r.kind === "arterial" ? 11 : 7} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      ))}
      {SURROUNDINGS.buildings.map((b, i) => (
        <rect key={i} x={b.x - b.w / 2} y={b.z - b.d / 2} width={b.w} height={b.d}
          transform={`rotate(${(b.r * 180) / Math.PI} ${b.x} ${b.z})`}
          fill={dark ? "#38423a" : ["#dbd2c4", "#ded6cb", "#d4d6d8", "#ced4d7", "#ddd0c0"][b.style]}
          stroke={dark ? "#64715e" : "#b6b2a7"} strokeWidth={0.7} opacity={b.o} />
      ))}
      <path
        d="M-600 197 Q-100 176 600 206V500H-600Z"
        fill={dark ? "#143940" : "#abd4e2"}
      />
      {city.parks.map((p) => (
        <polygon
          key={p.name}
          points={p.points.map((v) => v.join(",")).join(" ")}
          fill={dark ? "#243d2c" : p.kind === "park" ? "#cce2bc" : "#e8e3d6"}
          stroke={dark ? "#3b4b34" : "#c6d1b5"}
          strokeWidth={1}
        />
      ))}
      {city.roads.map((r) => {
        const d = r.points
          .map((p, i) => `${i ? "L" : "M"}${p.x} ${p.z}`)
          .join(" ");
        return (
          <g key={r.id}>
            <path
              d={d}
              stroke={dark ? "#6b705b" : "#c6c1b5"}
              strokeWidth={r.width + 1.8}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={d}
              stroke={
                dark
                  ? r.kind === "arterial"
                    ? "#595a40"
                    : "#384436"
                  : r.kind === "arterial"
                    ? "#fff4c5"
                    : "#ffffff"
              }
              strokeWidth={r.width}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        );
      })}
      {city.buildings.map((b, i) => (
        <rect
          key={i}
          x={b.x - b.w / 2}
          y={b.z - b.d / 2}
          width={b.w}
          height={b.d}
          transform={`rotate(${(-b.rotation * 180) / Math.PI} ${b.x} ${b.z})`}
          fill={
            dark
              ? "#38423a"
              : ["#dbd2c4", "#ded6cb", "#d4d6d8", "#ced4d7", "#ddd0c0"][b.style]
          }
          stroke={dark ? "#64715e" : "#b6b2a7"}
          strokeWidth={0.7}
        />
      ))}
      {city.landmarks.map((p) => (
        <text
          key={p.name}
          x={p.x}
          y={p.z}
          fontSize={9}
          fontWeight={600}
          fill={dark ? "#b9c6b3" : "#4c6651"}
          textAnchor="middle"
          paintOrder="stroke"
          stroke={dark ? "#172b28" : "#f2f0e8"}
          strokeWidth={2}
        >
          {p.name}
        </text>
      ))}
      {city.roads
        .filter((r) => r.kind === "arterial")
        .map((r) => {
          const p = r.points[Math.floor(r.points.length * 0.6)];
          return (
            <text
              key={r.id}
              x={p.x}
              y={p.z - 4}
              fill={dark ? "#adbba8" : "#6b685e"}
              textAnchor="middle"
              fontSize={7}
            >
              {r.name}
            </text>
          );
        })}
    </>
  );
}
