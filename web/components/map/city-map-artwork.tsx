import city from "../../../shared/city.json";

// Decorative surroundings so the map never ends at the demo city's edge. Not part of the simulated city:
// no cameras, incidents or reports live here.
const CITY_BOX = { x0: -244, x1: 238, z0: -192, z1: 194 };
const SHORE = 186;
const STEP = 64;
function seeded(seed: number) {
  let value = seed;
  return () => {
    value = (value * 1664525 + 1013904223) % 4294967296;
    return value / 4294967296;
  };
}
const outsideCity = (x0: number, z0: number, x1: number, z1: number) =>
  x1 < CITY_BOX.x0 || x0 > CITY_BOX.x1 || z1 < CITY_BOX.z0 || z0 > CITY_BOX.z1;
const OUTSKIRTS = (() => {
  const random = seeded(20261201);
  const lines: number[] = [];
  for (let v = -600; v <= 600; v += STEP) lines.push(v);
  const blocks: { x: number; z: number; w: number; d: number; park: boolean; style: number }[] = [];
  for (let i = 0; i < lines.length - 1; i++)
    for (let j = 0; j < lines.length - 1; j++) {
      const x0 = lines[i] + 7, x1 = lines[i + 1] - 7, z0 = lines[j] + 7, z1 = lines[j + 1] - 7;
      if (z0 < -500 || z1 > SHORE || !outsideCity(x0, z0, x1, z1)) continue;
      if (random() < 0.09) {
        blocks.push({ x: x0 + 2, z: z0 + 2, w: x1 - x0 - 4, d: z1 - z0 - 4, park: true, style: 0 });
        continue;
      }
      // Two rows of buildings facing the streets, like the city blocks.
      for (const row of [z0, (z0 + z1) / 2 + 2]) {
        let x = x0;
        while (x < x1 - 8) {
          const w = Math.min(10 + random() * 14, x1 - x);
          const d = 9 + random() * ((z1 - z0) / 2 - 12);
          if (w >= 7) blocks.push({ x, z: row, w, d, park: false, style: Math.floor(random() * 5) });
          x += w + 3 + random() * 4;
        }
      }
    }
  const streets = [
    ...lines.map((x) => `M${x} -500L${x} ${SHORE}`),
    ...lines.filter((z) => z < SHORE).map((z) => `M-600 ${z}L600 ${z}`),
  ];
  const arterials = [
    "M-200 -148L-206 -500", "M43 -147L40 -500",
    "M218 -151L600 -372", "M-226 105L-366 186",
    "M195 162L600 172", "M-190 167L-600 174",
  ];
  return { blocks, streets, arterials };
})();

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
      <g opacity={0.82}>
        {OUTSKIRTS.blocks.map((b, i) => (
          <rect
            key={i}
            x={b.x}
            y={b.z}
            width={b.w}
            height={b.d}
            fill={b.park ? (dark ? "#243d2c" : "#d6e6c8") : dark ? "#34403a" : ["#e2dacd", "#e4ddd3", "#dcdee0", "#d8dde0", "#e4d9cb"][b.style]}
            stroke={dark ? "#566352" : "#c4bfb3"}
            strokeWidth={0.6}
          />
        ))}
        {OUTSKIRTS.streets.map((d) => (
          <path key={d} d={d} stroke={dark ? "#384436" : "#ffffff"} strokeWidth={6} fill="none" />
        ))}
      </g>
      {/* The demo city sits on clear ground; the surroundings stop at its edge. */}
      <rect
        x={CITY_BOX.x0}
        y={CITY_BOX.z0}
        width={CITY_BOX.x1 - CITY_BOX.x0}
        height={CITY_BOX.z1 - CITY_BOX.z0}
        fill={dark ? "#172b28" : "#f2f0e8"}
      />
      <g opacity={0.82}>
        {OUTSKIRTS.arterials.map((d) => (
          <g key={d}>
            <path d={d} stroke={dark ? "#6b705b" : "#c6c1b5"} strokeWidth={11.8} fill="none" strokeLinecap="round" />
            <path d={d} stroke={dark ? "#595a40" : "#fff4c5"} strokeWidth={10} fill="none" strokeLinecap="round" />
          </g>
        ))}
      </g>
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
