import city from "../../../shared/city.json";

// Decorative surroundings so the map does not stop at the demo city's edge. Drawn like the city itself:
// its streets carry on outward and meet other streets or the map edge, buildings line them, and the
// whole ring fades with distance. Not part of the simulated city: no cameras, incidents or reports.
type P = [number, number];
type Kind = "arterial" | "street" | "alley";
const CITY_EDGE = { x0: -232, x1: 224, z0: -176, z1: 186 };
// The drawn map is about three times the 3D city in each direction; the city itself is unchanged.
export const SURROUND_LIMIT = { x0: -720, x1: 720, z0: -560, z1: 330 };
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
const fade = (x: number, z: number) => Math.max(0.4, 1 - outside(x, z) / 420);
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
// Street plan around the city. City streets carry on outward under the same names; outer streets
// form loose blocks the size of the city's, and every street ends on another street or the map edge.
const NORTH = [-262, -385, -505]; // east-west streets north of the city
const WEST = [-305, -430, -560, -680]; // north-south streets west of the city
const EAST = [300, 425, 555, 680];
const ROAD_PLAN: { name?: string; kind: Kind; control: P[] }[] = (() => {
  const random = seeded(7177);
  const drift = (v: number, amount = 4) => v + (random() - 0.5) * amount * 2;
  const plan: { name?: string; kind: Kind; control: P[] }[] = [];
  const add = (kind: Kind, control: P[], name?: string) => plan.push({ name, kind, control });
  // Coast road, both ways to the map edge.
  add("arterial", [[-190, 167], ...WEST.map((x): P => [x, COAST(x)]), [L.x0, COAST(L.x0)]], "해안 순환로");
  add("arterial", [[195, 162], ...EAST.map((x): P => [x, COAST(x)]), [L.x1, COAST(L.x1)]], "해안 순환로");
  // City north-south streets continue north across the outer streets.
  for (const [x, z, kind, name] of [
    [-200, -148, "arterial", "해안로"], [-115, -153, "street", "시장길"], [-47, -161, "street", "마을길"],
    [43, -147, "arterial", "중앙로"], [105, -145, "street", "등대로"], [192, -153, "street", "공원로"],
  ] as const)
    add(kind, [[x, z], ...NORTH.map((nz): P => [drift(x, 3 + Math.abs(nz) / 80), nz]), [drift(x, 9), L.z0]], name);
  // City east-west streets continue to the map edge.
  for (const [z, name, west, east] of [
    [-150, "북문길", [-200, -148], [192, -153]], [3, "중앙가로", [-190, 3], [199, -3]],
  ] as const) {
    add("street", [west as unknown as P, ...WEST.map((x): P => [x, drift(z, 3)]), [L.x0, drift(z, 5)]], name);
    add("street", [east as unknown as P, ...EAST.map((x): P => [x, drift(z, 3)]), [L.x1, drift(z, 5)]], name);
  }
  add("street", [[199, -65], ...EAST.map((x): P => [x, drift(-62, 3)]), [L.x1, -58]], "등대 진입길");
  // 해온대로 runs on diagonally: north-east to the edge, south-west to the coast road.
  add("arterial", [[218, -151], [320, -210], [460, -291], [600, -372], [L.x1, -441]], "해온대로");
  add("arterial", [[-226, 105], [-283, 138], [-332, COAST(-332)]], "해온대로");
  // Outer east-west streets north of the city.
  NORTH.forEach((z, i) =>
    add("street", [[L.x0, drift(z, 4)], ...[-450, -200, 0, 200, 450].map((x): P => [x, drift(z, 4)]), [L.x1, drift(z, 4)]],
      ["솔밭로", "언덕로", "윗마을로"][i]));
  // Outer north-south streets west and east of the city, from the map edge down to the coast road.
  const crossings = [L.z0, ...[...NORTH].reverse(), -148, 3, 85];
  WEST.forEach((x, i) =>
    add("street", [...crossings.map((z): P => [drift(x, 4), z]), [x, COAST(x)]], ["서해온로", "서원로", "갯마을로", "서쪽 끝길"][i]));
  EAST.forEach((x, i) =>
    add("street", [...crossings.map((z): P => [drift(x, 4), z]), [x, COAST(x)]], ["동해온로", "동원로", "해돋이로", "동쪽 끝길"][i]));
  // Lanes between them.
  add("street", [[-196, 82], ...WEST.map((x): P => [x, drift(85, 3)]), [L.x0, 88]], "바람길");
  add("street", [[192, 85], ...EAST.map((x): P => [x, drift(88, 3)]), [L.x1, 90]], "솔바람길");
  add("alley", [[-305, -75], [-250, -73], [-197, -70]]);
  add("alley", [[-117, -262], [-80, -212], [-45, -205]]);
  add("alley", [[108, -262], [150, -215], [196, -210]]);
  for (const x of [-560, -305, 300, 555])
    add("alley", [[x, -262], [x + 60, -322], [x + 125, -385]]);
  return plan;
})();
const SURROUNDINGS = (() => {
  const random = seeded(20261201);
  const roads = ROAD_PLAN.map((road) => ({ name: road.name, kind: road.kind, points: smooth(road.control) }));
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
    { x: -365, z: -205, w: 44, d: 48, r: 0.02 },
    { x: 362, z: -80, w: 40, d: 44, r: -0.03 },
    { x: -75, z: -322, w: 50, d: 34, r: 0.01 },
    { x: 250, z: -445, w: 70, d: 40, r: 0.02 },
    { x: -495, z: 30, w: 48, d: 60, r: -0.02 },
    { x: 620, z: -200, w: 46, d: 52, r: 0.03 },
    { x: -620, z: -445, w: 60, d: 44, r: 0 },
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
const NETWORK: { d: string; kind: Kind; width: number; name?: string; points: P[] }[] = [
  ...SURROUNDINGS.roads.map((r) => ({ d: line(r.points), kind: r.kind, width: WIDTH[r.kind], name: r.name, points: r.points })),
  ...city.roads.map((r) => {
    const points = r.points.map((p) => [p.x, p.z] as P);
    return { d: line(points), kind: r.kind as Kind, width: r.width, name: r.name, points };
  }),
];
// Neighbouring areas around 해온동, named like dong labels on a printed map.
const AREA_LABELS = [
  { name: "솔밭마을", x: -160, z: -218 },
  { name: "언덕마을", x: 150, z: -222 },
  { name: "서해온", x: -368, z: -30 },
  { name: "동해온", x: 362, z: -150 },
  { name: "윗마을", x: -60, z: -445 },
  { name: "갯마을", x: -620, z: 30 },
  { name: "해돋이마을", x: 615, z: 40 },
  { name: "북서동", x: -560, z: -330 },
  { name: "북동동", x: 500, z: -470 },
];
// Street names run along the street, reading left to right (or top to bottom), like a printed map.
// Each name takes the first spot along its street that keeps clear of other names and the map edge.
function pointAt(points: P[], fraction: number): P {
  const lengths = points.slice(1).map((p, k) => Math.hypot(p[0] - points[k][0], p[1] - points[k][1]));
  let left = lengths.reduce((t, v) => t + v, 0) * fraction;
  for (let k = 0; k < lengths.length; k++) {
    if (left <= lengths[k]) {
      const t = lengths[k] ? left / lengths[k] : 0;
      return [points[k][0] + (points[k + 1][0] - points[k][0]) * t, points[k][1] + (points[k + 1][1] - points[k][1]) * t];
    }
    left -= lengths[k];
  }
  return points[points.length - 1];
}
const STREET_LABELS = (() => {
  const taken: { p: P; name: string }[] = [...city.landmarks, ...AREA_LABELS].map((l) => ({ p: [l.x, l.z] as P, name: l.name }));
  const order = NETWORK.map((r, i) => ({ ...r, i }))
    .filter((r) => r.name && r.kind !== "alley" && r.name !== "광장 둘레길")
    .sort((a, b) => (a.kind === "arterial" ? 0 : 1) - (b.kind === "arterial" ? 0 : 1) || b.points.length - a.points.length);
  const labels: { id: string; d: string; name: string; kind: Kind; at: string }[] = [];
  for (const r of order) {
    const [a, b] = [r.points[0], r.points[r.points.length - 1]];
    const reversed = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? b[0] < a[0] : b[1] < a[1];
    const points = reversed ? [...r.points].reverse() : r.points;
    for (const fraction of [0.5, 0.32, 0.68, 0.2, 0.8]) {
      const p = pointAt(points, fraction);
      const inView = p[0] > L.x0 + 45 && p[0] < L.x1 - 45 && p[1] > L.z0 + 75 && p[1] < L.z1;
      const clear = taken.every((t) => Math.hypot(t.p[0] - p[0], t.p[1] - p[1]) > (t.name === r.name ? 200 : 58));
      if (!inView || !clear) continue;
      taken.push({ p, name: r.name! });
      labels.push({ id: `city-map-street-${r.i}`, d: line(points), name: r.name!, kind: r.kind, at: `${fraction * 100}%` });
      break;
    }
  }
  return labels;
})();

export function CityMapArtwork({ dark }: { dark: boolean }) {
  return (
    <>
      <rect
        x={-800}
        y={-650}
        width={1600}
        height={1300}
        fill={dark ? "#172b28" : "#f2f0e8"}
      />
      {SURROUNDINGS.parks.map((p, i) => (
        <rect key={i} x={p.x - p.w / 2} y={p.z - p.d / 2} width={p.w} height={p.d}
          transform={`rotate(${(p.r * 180) / Math.PI} ${p.x} ${p.z})`}
          fill={dark ? "#243d2c" : "#cce2bc"} stroke={dark ? "#3b4b34" : "#c6d1b5"} strokeWidth={1}
          opacity={fade(p.x, p.z)} />
      ))}
      <path
        d="M-800 200 Q-100 176 800 212V650H-800Z"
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
          className="map-label map-label-place"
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
      <defs>
        {STREET_LABELS.map((l) => (
          <path key={l.id} id={l.id} d={l.d} />
        ))}
      </defs>
      {STREET_LABELS.map((l) => (
        <text
          key={l.id}
          className={l.kind === "arterial" ? "map-label map-label-main" : "map-label map-label-street"}
          fontSize={l.kind === "arterial" ? 6.5 : 5.5}
          fontWeight={l.kind === "arterial" ? 600 : 500}
          fill={dark ? "#c3ccb8" : "#5f5b50"}
          paintOrder="stroke"
          stroke={dark ? "#384436" : l.kind === "arterial" ? "#fff4c5" : "#ffffff"}
          strokeWidth={2}
        >
          <textPath href={`#${l.id}`} startOffset={l.at} textAnchor="middle">
            {l.name}
          </textPath>
        </text>
      ))}
      {AREA_LABELS.map((a) => (
        <text
          key={a.name}
          className="map-label map-label-area"
          x={a.x}
          y={a.z}
          fontSize={10}
          fontWeight={700}
          letterSpacing={3}
          fill={dark ? "#8f9c8a" : "#7d8a7f"}
          textAnchor="middle"
          paintOrder="stroke"
          stroke={dark ? "#172b28" : "#f2f0e8"}
          strokeWidth={2.5}
        >
          {a.name}
        </text>
      ))}
    </>
  );
}
