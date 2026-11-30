import city from "../../../shared/city.json";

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
