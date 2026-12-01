import city from "../../../shared/city.json";

// Decorative surroundings so the map does not stop at the demo city's edge. Drawn like the city itself:
// its streets carry on outward and meet other streets or the map edge, buildings line them, and the
// whole ring fades with distance. Not part of the simulated city: no cameras, incidents or reports.
type P = [number, number];
type Kind = "arterial" | "street" | "alley";
const CITY_EDGE = { x0: -232, x1: 224, z0: -176, z1: 186 };
export const SURROUND_LIMIT = { x0: -390, x1: 390, z0: -330, z1: 270 };
const WIDTH: Record<Kind, number> = { arterial: 11, street: 7, alley: 4.5 };
function seeded(seed: number) {
  let value = seed;
  return () => {
    value = (value * 1664525 + 1013904223) % 4294967296;
    return value / 4294967296;
  };
}
const outside = (x: number, z: number) =>
  Math.max(CITY_EDGE.x0 - x, x - CITY_EDGE.x1, CITY_EDGE.z0 - z, z - CITY_EDGE.z1, 0);
const fade = (x: number, z: number) => Math.max(0.35, 1 - outside(x, z) / 240);
// Catmull-Rom through a few control points: long, even curves like a surveyed street.
function smooth(control: P[], perSpan = 10): P[] {
  const pts = [control[0], ...control, control[control.length - 1]];
  const out: P[] = [];
  for (let i = 1; i < pts.length - 2; i++)
    for (let k = 0; k < perSpan; k++) {
      const t = k / perSpan, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(pts[i - 1][0], pts[i][0], pts[i + 1][0], pts[i + 2][0]), f(pts[i - 1][1], pts[i][1], pts[i + 1][1], pts[i + 2][1])]);
    }
  out.push(control[control.length - 1]);
  return out;
}
const COAST = (x: number) => 167 + (x < 0 ? (-x - 190) * 0.03 : (x - 195) * 0.02);
const L = SURROUND_LIMIT;
const ROAD_PLAN: { kind: Kind; control: P[] }[] = [
  // Coast road (the city's 해안 순환로) and the streets that leave the city's edges.
  { kind: "arterial", control: [[-190, 167], [-300, COAST(-300)], [L.x0, COAST(L.x0)]] },
  { kind: "arterial", control: [[195, 162], [300, COAST(300)], [L.x1, COAST(L.x1)]] },
  { kind: "arterial", control: [[-200, -148], [-203, -240], [-207, L.z0]] },
  { kind: "street", control: [[-115, -153], [-117, -262], [-121, L.z0]] },
  { kind: "street", control: [[-47, -161], [-45, -262], [-42, L.z0]] },
  { kind: "arterial", control: [[43, -147], [41, -262], [37, L.z0]] },
  { kind: "street", control: [[105, -145], [108, -262], [111, L.z0]] },
  { kind: "street", control: [[192, -153], [196, -262], [201, L.z0]] },
  { kind: "street", control: [[-200, -148], [-305, -146], [L.x0, -142]] },
  { kind: "street", control: [[192, -153], [300, -157], [L.x1, -160]] },
  { kind: "street", control: [[-190, 3], [-305, 5], [L.x0, 8]] },
  { kind: "street", control: [[199, -3], [300, -1], [L.x1, 2]] },
  { kind: "street", control: [[199, -65], [300, -62], [L.x1, -58]] },
  { kind: "arterial", control: [[218, -151], [300, -198], [L.x1, -250]] },
  { kind: "arterial", control: [[-226, 105], [-283, 138], [-332, COAST(-332)]] },
  // Outer streets, each ending on another street or the map edge.
  { kind: "street", control: [[L.x0, -262], [-200, -264], [0, -261], [200, -263], [L.x1, -262]] },
  { kind: "street", control: [[-305, L.z0], [-305, -146], [-307, 5], [-306, COAST(-306)]] },
  { kind: "street", control: [[300, L.z0], [300, -157], [301, -1], [303, COAST(303)]] },
  { kind: "alley", control: [[-305, -75], [-250, -73], [-197, -70]] },
  { kind: "alley", control: [[192, 85], [245, 87], [300, 88]] },
  { kind: "alley", control: [[-305, 85], [-250, 83], [-196, 82]] },
  { kind: "alley", control: [[-117, -262], [-80, -212], [-45, -205]] },
  { kind: "alley", control: [[108, -262], [150, -215], [196, -210]] },
];
const SURROUNDINGS = (() => {
  const random = seeded(20261201);
  const roads = ROAD_PLAN.map((road) => ({ kind: road.kind, points: smooth(road.control) }));
  const clearOfRoads = (x: number, z: number, radius: number) =>
    roads.every((road) => road.points.every(([px, pz]) => Math.hypot(px - x, pz - z) > radius + WIDTH[road.kind] / 2));
  const buildings: { x: number; z: number; w: number; d: number; r: number; style: number; o: number }[] = [];
  const placed: { x: number; z: number; size: number }[] = [];
  for (const road of roads) {
    if (road.kind === "alley") continue;
    for (const side of [-1, 1]) {
      let travelled = random() * 10;
      for (let i = 0; i < road.points.length - 1; i++) {
        const [ax, az] = road.points[i], [bx, bz] = road.points[i + 1];
        const length = Math.hypot(bx - ax, bz - az);
        travelled -= length;
        if (travelled > 0) continue;
        // A house facing the street, set back evenly; frontage and depth vary like the city's.
        const w = 9 + random() * 13, d = 8 + random() * 10;
        travelled = w + 4 + random() * 9;
        if (random() < 0.22) continue;
        const angle = Math.atan2(bz - az, bx - ax);
        const setback = WIDTH[road.kind] / 2 + 3 + d / 2;
        const x = ax - Math.sin(angle) * setback * side;
        const z = az + Math.cos(angle) * setback * side;
        const size = Math.hypot(w, d) / 2;
        if (outside(x, z) < size + 4 || z > COAST(x) - 10 || x < L.x0 - 10 || x > L.x1 + 10 || z < L.z0 - 10) continue;
        if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.size + size + 2)) continue;
        if (!clearOfRoads(x, z, Math.min(w, d) / 2 + 1)) continue;
        placed.push({ x, z, size });
        buildings.push({ x, z, w, d, r: angle, style: Math.floor(random() * 5), o: fade(x, z) });
      }
    }
  }
  const parks = [
    { x: -350, z: -205, w: 44, d: 48, r: 0.02 },
    { x: 348, z: -80, w: 40, d: 44, r: -0.03 },
    { x: -75, z: -300, w: 50, d: 34, r: 0.01 },
  ].filter((p) => clearOfRoads(p.x, p.z, Math.min(p.w, p.d) / 2));
  // Parks stay open ground.
  const open = buildings.filter((b) =>
    parks.every((p) => Math.abs(b.x - p.x) > p.w / 2 + 10 || Math.abs(b.z - p.z) > p.d / 2 + 10),
  );
  return { roads, buildings: open, parks };
})();
const line = (points: P[]) => points.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
// Every street, city and surroundings, drawn as one network: all casings first, then the fills,
// so crossings merge instead of one street's edge cutting across another.
const NETWORK: { d: string; kind: Kind; width: number }[] = [
  ...SURROUNDINGS.roads.map((r) => ({ d: line(r.points), kind: r.kind, width: WIDTH[r.kind] })),
  ...city.roads.map((r) => ({
    d: r.points.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.z}`).join(" "),
    kind: r.kind as Kind,
    width: r.width,
  })),
];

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
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {NETWORK.map((r, i) => (
          <path key={`c${i}`} d={r.d} stroke={dark ? "#6b705b" : "#c6c1b5"} strokeWidth={r.width + 1.8} />
        ))}
        {NETWORK.filter((r) => r.kind !== "arterial").map((r, i) => (
          <path key={`s${i}`} d={r.d} stroke={dark ? "#384436" : "#ffffff"} strokeWidth={r.width} />
        ))}
        {NETWORK.filter((r) => r.kind === "arterial").map((r, i) => (
          <path key={`a${i}`} d={r.d} stroke={dark ? "#595a40" : "#fff4c5"} strokeWidth={r.width} />
        ))}
      </g>
      {SURROUNDINGS.buildings.map((b, i) => (
        <rect key={i} x={b.x - b.w / 2} y={b.z - b.d / 2} width={b.w} height={b.d}
          transform={`rotate(${(b.r * 180) / Math.PI} ${b.x} ${b.z})`}
          fill={dark ? "#38423a" : ["#dbd2c4", "#ded6cb", "#d4d6d8", "#ced4d7", "#ddd0c0"][b.style]}
          stroke={dark ? "#64715e" : "#b6b2a7"} strokeWidth={0.7} opacity={b.o} />
      ))}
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
