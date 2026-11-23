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
}: {
  player?: Point;
  points?: Point[];
  cameras?: Point[];
  selectedPoint?: Point | null;
  onPick?: (x: number, z: number) => void;
  onSelect?: (id: string) => void;
  radius?: number;
}) {
  const [zoom, setZoom] = useState(1);
  return (
    <div className="city-map-wrap">
      <svg
        role="img"
        aria-label="해온동 도시 지도"
        viewBox={`${-250 / zoom} ${-210 / zoom} ${500 / zoom} ${420 / zoom}`}
        onClick={(e) => {
          if (!onPick) return;
          const p = e.currentTarget.createSVGPoint();
          p.x = e.clientX;
          p.y = e.clientY;
          const t = p.matrixTransform(
            e.currentTarget.getScreenCTM()!.inverse(),
          );
          onPick(t.x, t.y);
        }}
        style={{ cursor: onPick ? "crosshair" : "default" }}
      >
        <rect x={-250} y={-210} width={500} height={420} fill="#E8EDF1" />
        {city.blocks.map((b, i) => (
          <rect
            key={i}
            x={b.x - 33}
            y={b.z - 33}
            width={66}
            height={66}
            rx={2}
            fill={i > 15 ? "#cedfd4" : "#f6f8f7"}
          />
        ))}
        {city.roads_x.map((x) => (
          <path key={x} d={`M${x} -190V190`} stroke="#b2bec4" strokeWidth={9} />
        ))}
        {city.roads_z.map((z) => (
          <path key={z} d={`M-235 ${z}H235`} stroke="#b2bec4" strokeWidth={9} />
        ))}
        {city.buildings.map((b, i) => (
          <rect
            key={i}
            x={b.x - b.w / 2}
            y={b.z - b.d / 2}
            width={b.w}
            height={b.d}
            fill="#81969f"
            stroke="#FAFCFD"
            strokeWidth={1}
          />
        ))}
        {city.zones.map((z, i) => (
          <text
            key={z}
            x={(i - 2) * 78}
            y={-180}
            fontSize={10}
            fill="#19384A"
            textAnchor="middle"
          >
            {z}
          </text>
        ))}
        {cameras.map((p, i) => (
          <g key={i}>
            <rect
              x={p.x - 3}
              y={p.z - 3}
              width={6}
              height={6}
              fill="#147D88"
              transform={`rotate(45 ${p.x} ${p.z})`}
            />
            <title>{p.label || p.id}</title>
          </g>
        ))}
        {selectedPoint && radius > 0 && (
          <circle
            cx={selectedPoint.x}
            cy={selectedPoint.z}
            r={radius}
            fill="#C65A16"
            fillOpacity={0.08}
            stroke="#C65A16"
            strokeDasharray="5 3"
          />
        )}
        {points.map((p, i) => (
          <g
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
              fill="#B93047"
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
              r={7}
              fill="#19384A"
              stroke="white"
              strokeWidth={3}
            />
            <title>내 위치</title>
          </g>
        )}
        {selectedPoint && (
          <path
            d={`M${selectedPoint.x - 7} ${selectedPoint.z}h14m-7-7v14`}
            stroke="#C65A16"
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
