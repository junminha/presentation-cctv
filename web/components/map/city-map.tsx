"use client";
import city from "../../../shared/city.json";
import { useState } from "react";

type Point = { x: number; z: number; id?: string; label?: string };
export function CityMap({
  player,
  points = [],
  cameras = [],
  selectedPoint,
  onPick,
  onSelect,
  radius = 0,
  dark = false,
  followPlayer = false,
}: {
  player?: Point;
  points?: Point[];
  cameras?: Point[];
  selectedPoint?: Point | null;
  onPick?: (x: number, z: number) => void;
  onSelect?: (id: string) => void;
  radius?: number;
  dark?: boolean;
  followPlayer?: boolean;
}) {
  const [zoom, setZoom] = useState(followPlayer ? 1.65 : 1);
  const cx = followPlayer ? player?.x || 0 : 0,
    cz = followPlayer ? player?.z || 0 : 0;
  return (
    <div className={`city-map-wrap${dark ? " city-map-dark" : ""}`}>
      <svg
        role="img"
        aria-label="해온동 도시 지도"
        viewBox={`${cx - 250 / zoom} ${cz - 210 / zoom} ${500 / zoom} ${420 / zoom}`}
        onClick={(e) => {
          if (!onPick) return;
          const p = e.currentTarget.createSVGPoint();
          p.x = e.clientX;
          p.y = e.clientY;
          const q = p.matrixTransform(
            e.currentTarget.getScreenCTM()!.inverse(),
          );
          onPick(q.x, q.y);
        }}
        style={{ cursor: onPick ? "crosshair" : "default" }}
      >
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
                : ["#dbd2c4", "#ded6cb", "#d4d6d8", "#ced4d7", "#ddd0c0"][
                    b.style
                  ]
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
        {cameras.map((p, i) => (
          <g key={p.id || i} data-marker="camera">
            <circle
              cx={p.x}
              cy={p.z}
              r={3}
              fill="#0D7F81"
              stroke="white"
              strokeWidth={1}
            />
            <title>{p.label || p.id}</title>
          </g>
        ))}
        {selectedPoint && radius > 0 && (
          <circle
            cx={selectedPoint.x}
            cy={selectedPoint.z}
            r={radius}
            fill="#C4470A"
            fillOpacity={dark ? 0.08 : 0.04}
            stroke="#C4470A"
            strokeWidth={1.5}
            strokeDasharray="5 3"
          />
        )}
        {points.map((p, i) => (
          <g
            data-marker="report"
            key={p.id || i}
            onClick={(e) => {
              e.stopPropagation();
              if (p.id) onSelect?.(p.id);
            }}
            style={{ cursor: "pointer" }}
          >
            <circle
              cx={p.x}
              cy={p.z}
              r={5}
              fill="#e2580b"
              stroke="white"
              strokeWidth={2}
            />
            <title>{p.label || "접수된 신고"}</title>
          </g>
        ))}
        {player && (
          <g>
            <circle
              cx={player.x}
              cy={player.z}
              r={dark ? 6 : 7}
              fill={dark ? "#C4470A" : "#0F2A3D"}
              stroke="white"
              strokeWidth={3}
            />
            <title>내 위치</title>
          </g>
        )}
        {selectedPoint && !dark && (
          <path
            data-marker="pick"
            d={`M${selectedPoint.x - 7} ${selectedPoint.z}h14m-7-7v14`}
            stroke="#e2580b"
            strokeWidth={2}
          />
        )}
      </svg>
      <div className="map-zoom">
        <button
          aria-label="지도 축소"
          onClick={() => setZoom((z) => Math.max(1, z - 0.5))}
        >
          −
        </button>
        <button
          aria-label="지도 확대"
          onClick={() => setZoom((z) => Math.min(3, z + 0.5))}
        >
          ＋
        </button>
      </div>
      <span className="map-north">N ↑</span>
    </div>
  );
}
