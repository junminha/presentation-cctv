"use client";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  createContext,
  useContext,
  type MutableRefObject,
} from "react";
import { useFrame } from "@react-three/fiber";
import { Instances, Instance } from "@react-three/drei";
import * as THREE from "three";
import city from "../../../shared/city.json";
import { LegacyCityWorld } from "./legacy-city-world";
import type { World, Incident } from "@/lib/city-types";
const BoxBatch = createContext(false);

function Box({
  p,
  s,
  c,
  rot = 0,
}: {
  p: [number, number, number];
  s: [number, number, number];
  c: string;
  rot?: number;
}) {
  const batched = useContext(BoxBatch);
  if (batched)
    return <Instance position={p} scale={s} rotation-y={rot} color={c} />;
  return (
    <mesh position={p} rotation-y={rot} castShadow receiveShadow>
      <boxGeometry args={s} />
      <meshLambertMaterial color={c} />
    </mesh>
  );
}
// Live city: per-frame clock from the scene. /render has none and stays on the exact snapshot tick.
export const LiveTick = createContext<MutableRefObject<number> | null>(null);
const SnapshotTick = createContext(0);
function useMotion(apply: (t: number) => void) {
  const live = useContext(LiveTick);
  const tick = useContext(SnapshotTick);
  useLayoutEffect(() => apply(live ? live.current : tick));
  useFrame(() => {
    if (live) apply(live.current);
  });
}
export type Stride = { phase: number; amount: number };
function Limb({
  limb,
  p,
  s,
  c,
}: {
  limb: MutableRefObject<THREE.Group | null>;
  p: [number, number, number];
  s: [number, number, number];
  c: string;
}) {
  // Pivot at the joint (top of the limb) so swings read as shoulders and hips.
  return (
    <group ref={limb} position={p}>
      <mesh position={[0, -s[1] / 2, 0]} castShadow>
        <boxGeometry args={s} />
        <meshLambertMaterial color={c} />
      </mesh>
    </group>
  );
}
function Human({
  x = 0,
  z = 0,
  lying = false,
  color = "#CE6D44",
  motion,
  offset = 0,
  stride,
}: {
  x?: number;
  z?: number;
  lying?: boolean;
  color?: string;
  motion?: "threat" | "smoke";
  offset?: number;
  stride?: MutableRefObject<Stride>;
}) {
  const body = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const legL = useRef<THREE.Group>(null);
  const legR = useRef<THREE.Group>(null);
  useMotion((t) => {
    if (!body.current || !armL.current || !armR.current || !legL.current || !legR.current)
      return;
    if (motion === "threat") {
      // Non-graphic argument: alternating raised, pointing arms and a tense bob.
      const a = t * 4.2 + offset;
      armL.current.rotation.x = -1.25 - Math.max(0, Math.sin(a)) * 0.5;
      armR.current.rotation.x = -0.5 - Math.max(0, Math.sin(a + Math.PI)) * 0.9;
      body.current.position.y = 0.14 + Math.abs(Math.sin(a)) * 0.05;
      return;
    }
    if (motion === "smoke") {
      // Hand to mouth every few seconds, resting in between.
      const lift = Math.max(0, Math.sin(t * 0.9 + offset)) ** 0.6;
      armR.current.rotation.x = -2.05 * lift;
      armR.current.rotation.z = -0.55 * lift;
      return;
    }
    const step = stride?.current;
    const swing = step ? Math.sin(step.phase) * 0.55 * step.amount : 0;
    armL.current.rotation.x = swing;
    armR.current.rotation.x = -swing;
    legL.current.rotation.x = -swing;
    legR.current.rotation.x = swing;
  });
  return (
    <BoxBatch.Provider value={false}>
      <group
        ref={body}
        position={[x, lying ? 0.32 : 0.14, z]}
        rotation-z={lying ? Math.PI / 2 : 0}
      >
        <mesh position={[0, 1.67, 0]} castShadow>
          <sphereGeometry args={[0.24, 12, 10]} />
          <meshStandardMaterial color="#d1a481" />
        </mesh>
        <mesh position={[0, 1.7, -0.02]}>
          <sphereGeometry args={[0.25, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshLambertMaterial color="#2d2a28" />
        </mesh>
        <Box p={[0, 1.07, 0]} s={[0.54, 0.66, 0.32]} c={color} />
        <Limb limb={armL} p={[-0.36, 1.38, 0]} s={[0.16, 0.64, 0.18]} c={color} />
        <Limb limb={armR} p={[0.36, 1.38, 0]} s={[0.16, 0.64, 0.18]} c={color} />
        <Limb limb={legL} p={[-0.14, 0.76, 0]} s={[0.21, 0.76, 0.24]} c="#263E50" />
        <Limb limb={legR} p={[0.14, 0.76, 0]} s={[0.21, 0.76, 0.24]} c="#263E50" />
      </group>
    </BoxBatch.Provider>
  );
}
// Rising, fading puffs: each loops 0..1 and the wrap happens while fully transparent.
function Puffs({
  count,
  speed,
  base,
  colors,
  size,
  sway,
}: {
  count: number;
  speed: number;
  base: [number, number, number];
  colors: string[];
  size: number;
  sway: number;
}) {
  const puffs = useRef<(THREE.Mesh | null)[]>([]);
  useMotion((t) => {
    puffs.current.forEach((mesh, i) => {
      if (!mesh) return;
      const life = (((t * speed + i / count) % 1) + 1) % 1;
      mesh.position.set(
        base[0] + Math.sin(t * 1.7 + i * 2.1) * sway * life,
        base[1] + life * 2.6,
        base[2],
      );
      mesh.scale.setScalar(size * (0.5 + life * 1.3));
      (mesh.material as THREE.MeshLambertMaterial).opacity =
        Math.sin(life * Math.PI) * 0.7;
    });
  });
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <mesh
          key={i}
          ref={(m) => {
            puffs.current[i] = m;
          }}
        >
          <icosahedronGeometry args={[1, 1]} />
          <meshLambertMaterial
            color={colors[i % colors.length]}
            transparent
            depthWrite={false}
          />
        </mesh>
      ))}
    </>
  );
}
const FLAMES: [number, number, string][] = [
  [0, 0, "#DB693C"],
  [0.35, 0.2, "#EC8F3E"],
  [-0.32, 0.18, "#F4BD53"],
  [0.05, -0.33, "#EC8F3E"],
  [0.02, 0.05, "#FFE08A"],
];
function Flames() {
  const flames = useRef<(THREE.Mesh | null)[]>([]);
  useMotion((t) => {
    flames.current.forEach((mesh, i) => {
      if (!mesh) return;
      const flicker =
        1 + Math.sin(t * 11 + i * 1.9) * 0.22 + Math.sin(t * 17 + i * 3.1) * 0.12;
      const height = (i === 0 ? 1.7 : 1.05) * flicker;
      mesh.scale.set(i === 0 ? 1.25 : 0.9, height, i === 0 ? 1.25 : 0.9);
      mesh.position.y = 0.8 + height / 2;
      mesh.rotation.y = t * (0.8 + i * 0.4);
    });
  });
  return (
    <>
      {FLAMES.map(([fx, fz, color], i) => (
        <mesh
          key={i}
          ref={(m) => {
            flames.current[i] = m;
          }}
          position={[fx, 1.05, fz]}
        >
          <coneGeometry args={[0.34, 1, 6]} />
          <meshBasicMaterial color={color} transparent opacity={0.9} />
        </mesh>
      ))}
    </>
  );
}
function Tree({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <Box p={[0, 1.7, 0]} s={[0.45, 3.4, 0.45]} c="#826F59" />
      <mesh position={[0, 4.7, 0]} castShadow>
        <icosahedronGeometry args={[2.6, 0]} />
        <meshStandardMaterial color="#7D9E8D" />
      </mesh>
      <mesh position={[0.8, 5.7, 0]}>
        <icosahedronGeometry args={[1.7, 0]} />
        <meshStandardMaterial color="#9BB49C" />
      </mesh>
    </group>
  );
}
function IncidentModel({ event }: { event: Incident }) {
  const { x, z } = event.position;
  const t = event.type,
    resolved = event.status === "resolved";
  if (resolved)
    return (
      <group position={[x, 0, z]}>
        <mesh rotation-x={-Math.PI / 2} position-y={0.19}>
          <ringGeometry args={[1.1, 1.25, 32]} />
          <meshBasicMaterial color="#147D88" transparent opacity={0.6} />
        </mesh>
        {t === "FALL_SUSPECTED" && <Human color="#147D88" />}
      </group>
    );
  return (
    <group position={[x, 0, z]}>
      {t === "FALL_SUSPECTED" && (
        <>
          <Human lying />
          <Box p={[1.1, 0.04, 0]} s={[2, 0.06, 1.3]} c="#e5d5bd" />
        </>
      )}
      {t === "VEHICLE_OBSTRUCTION" && (
        <group rotation-y={0.6}>
          <Box p={[0, 0.85, 0]} s={[2.2, 1.2, 4.3]} c="#D5A44E" />
          <Box p={[0, 1.7, -0.2]} s={[1.85, 0.7, 2.1]} c="#3D6375" />
          {[-1.1, 1.1].map((a) =>
            [-1.3, 1.3].map((b) => (
              <mesh
                key={`${a}${b}`}
                position={[a, 0.4, b]}
                rotation-z={Math.PI / 2}
              >
                <cylinderGeometry args={[0.42, 0.42, 0.25, 12]} />
                <meshStandardMaterial color="#253D47" />
              </mesh>
            )),
          )}
        </group>
      )}
      {t === "ABANDONED_OBJECT" && (
        <>
          <Box p={[0, 0.65, 0]} s={[1, 0.95, 0.55]} c="#844F43" />
          <Box p={[0.9, 0.4, 0.5]} s={[0.8, 0.8, 0.8]} c="#bd9b6b" />
          <mesh position={[0, 1.25, 0]}>
            <torusGeometry args={[0.2, 0.05, 6, 12, Math.PI]} />
            <meshStandardMaterial color="#19384A" />
          </mesh>
        </>
      )}
      {t === "ILLEGAL_DUMPING" &&
        [-1, 0, 1].map((a, i) => (
          <group key={a} position={[a * 0.8, 0.5, (i % 2) * 0.7]}>
            <mesh castShadow>
              <dodecahedronGeometry args={[0.65, 0]} />
              <meshStandardMaterial color={i % 2 ? "#65745B" : "#404F51"} />
            </mesh>
            <Box p={[0, 0.62, 0]} s={[0.12, 0.25, 0.12]} c="#89927b" />
          </group>
        ))}
      {t === "SMOKING" && (
        <>
          <Human color="#737D94" motion="smoke" />
          <Puffs
            count={4}
            speed={0.3}
            base={[0.08, 1.6, 0.38]}
            colors={["#c3ccd1"]}
            size={0.16}
            sway={0.35}
          />
        </>
      )}
      {t === "POTHOLE" && (
        <>
          <mesh position={[0, 0.19, 0]} rotation-x={-Math.PI / 2}>
            <circleGeometry args={[1.5, 9]} />
            <meshStandardMaterial color="#3a464d" />
          </mesh>
          {[-1, 1].map((i) => (
            <Box
              key={i}
              p={[i * 1.5, 0.15, 0.3]}
              s={[0.6, 0.25, 0.5]}
              c="#87949b"
              rot={i * 0.6}
            />
          ))}
          <Box p={[2.4, 0.65, 0]} s={[0.12, 1.3, 0.12]} c="#C65A16" />
        </>
      )}
      {t === "VANDALISM" && (
        <>
          <Box p={[-0.8, 0.7, 0]} s={[1.4, 0.2, 0.8]} c="#8b6d50" rot={0.28} />
          <Box p={[0.6, 0.23, 0.2]} s={[1, 0.18, 0.8]} c="#8b6d50" rot={-0.3} />
          <Box p={[-1, 0.35, 0]} s={[0.15, 0.7, 0.6]} c="#465e63" />
          <Box p={[0.8, 0.3, 0]} s={[0.15, 0.6, 0.6]} c="#465e63" />
        </>
      )}
      {t === "FIRE_SMOKE" && (
        <>
          <Box p={[0, 0.4, 0]} s={[1.4, 0.8, 1.3]} c="#6F594C" />
          <Flames />
          <Puffs
            count={6}
            speed={0.22}
            base={[0, 2.3, 0]}
            colors={["#9aa6ab", "#b3bdc1", "#87949A"]}
            size={0.75}
            sway={1.1}
          />
        </>
      )}
      {t === "SAFETY_THREAT" && (
        <>
          <group position={[-0.7, 0, 0]} rotation-y={Math.PI / 2}>
            <Human color="#B35859" motion="threat" />
          </group>
          <group position={[0.7, 0, 0]} rotation-y={-Math.PI / 2}>
            <Human color="#426C85" motion="threat" offset={2} />
          </group>
        </>
      )}
      {t === "OTHER" && (
        <mesh
          position={[0, 0.19, 0]}
          rotation-x={-Math.PI / 2}
          scale={[1.5, 1, 1]}
        >
          <circleGeometry args={[1.3, 12]} />
          <meshStandardMaterial color="#73A7BA" roughness={0.15} />
        </mesh>
      )}
    </group>
  );
}
export function CityWorld(props: {
  snapshot: World;
  atTick: number;
  hideCameraId?: string;
}) {
  return props.snapshot.city_version === "1.0" ? (
    <LegacyCityWorld {...props} />
  ) : (
    <ModernCityWorld {...props} />
  );
}
function ModernCityWorld({
  snapshot,
  atTick,
  hideCameraId,
}: {
  snapshot: World;
  atTick: number;
  hideCameraId?: string;
}) {
  const sign = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 128;
    const c = canvas.getContext("2d")!;
    c.fillStyle = "#19384A";
    c.fillRect(0, 0, 512, 128);
    c.fillStyle = "#FAFCFD";
    c.font = "bold 56px sans-serif";
    c.textAlign = "center";
    c.fillText("해온동  HAEON", 256, 86);
    return new THREE.CanvasTexture(canvas);
  }, []);
  return (
    <SnapshotTick.Provider value={atTick}>
      <color attach="background" args={["#DCE8EE"]} />
      <fog attach="fog" args={["#DCE8EE", 160, 650]} />
      <ambientLight intensity={0.8} />
      <hemisphereLight args={["#e4f1ff", "#b7baa8", 0.9]} />
      <directionalLight
        position={[-70, 100, 35]}
        intensity={1.8}
        castShadow
        shadow-bias={-0.001}
        shadow-normalBias={0.35}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-260}
        shadow-camera-right={260}
        shadow-camera-top={220}
        shadow-camera-bottom={-220}
        shadow-camera-far={450}
      />
      <BoxBatch.Provider value={true}>
        <Instances
          key={`${snapshot.generation}:${snapshot.revision}:${hideCameraId || "main"}`}
          frames={1}
          limit={6000}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshLambertMaterial />
          <group>
            <Box p={[0, -0.55, 0]} s={[480, 1, 400]} c="#acbbc1" />
            <Box p={[0, -1.1, 0]} s={[492, 0.2, 412]} c="#19384A" />
            <Box p={[0, -0.25, 223]} s={[1300, 0.2, 70]} c="#80B0C0" />
            {city.parks.map((park) => (
              <Park key={park.name} park={park} />
            ))}
            {city.roads.map((road) => (
              <Road key={road.id} road={road} />
            ))}
            {city.buildings.map((building, i) => (
              <Building key={i} b={building} />
            ))}
            {city.trees.map((tree, i) => (
              <Tree key={i} x={tree.x} z={tree.z} />
            ))}
            {city.landmarks.map((place) => (
              <Landmark key={place.name} place={place} />
            ))}
            {snapshot.cameras
              .filter((c) => c.id !== hideCameraId)
              .map((c) => (
                <group key={c.id} position={[c.x, 0, c.z]} rotation-y={c.yaw}>
                  <Box p={[0, 3.2, 0]} s={[0.22, 6.4, 0.22]} c="#617781" />
                  <Box p={[0, 6.5, 0.55]} s={[0.35, 0.22, 1.2]} c="#617781" />
                  <Box p={[0, 6.8, 1]} s={[0.65, 0.45, 1]} c="#f2f3ef" />
                  <Box p={[0, 6.8, 1.52]} s={[0.3, 0.27, 0.05]} c="#19384A" />
                </group>
              ))}
            {snapshot.incidents.map((event) => (
              <IncidentModel key={event.id} event={event} />
            ))}
            <group position={[-193, 0, -158]}>
              <Box p={[0, 2.4, 0]} s={[0.25, 4.8, 0.25]} c="#19384A" />
              <mesh position={[0, 4.3, 0]}>
                <planeGeometry args={[12, 3]} />
                <meshBasicMaterial map={sign} side={THREE.DoubleSide} />
              </mesh>
            </group>
          </group>
        </Instances>
      </BoxBatch.Provider>
    </SnapshotTick.Provider>
  );
}
type RoadData = (typeof city.roads)[number];
type BuildingData = (typeof city.buildings)[number];
function roadGeometry(road: RoadData, width: number) {
  const vertices: number[] = [],
    indices: number[] = [];
  const points = road.points,
    n = points.length,
    closed = points[0].x === points[n - 1].x && points[0].z === points[n - 1].z;
  points.forEach((p, i) => {
    const prev = points[i === 0 && closed ? n - 2 : Math.max(0, i - 1)],
      next = points[i === n - 1 && closed ? 1 : Math.min(n - 1, i + 1)];
    const dx = next.x - prev.x,
      dz = next.z - prev.z,
      length = Math.hypot(dx, dz) || 1;
    const nx = ((-dz / length) * width) / 2,
      nz = ((dx / length) * width) / 2;
    vertices.push(p.x + nx, 0, p.z + nz, p.x - nx, 0, p.z - nz);
    if (i < n - 1) {
      const j = i * 2;
      indices.push(j, j + 2, j + 1, j + 2, j + 3, j + 1);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(vertices, 3),
  );
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
function Road({ road }: { road: RoadData }) {
  const [curb, asphalt] = useMemo(
    () => [
      roadGeometry(road, road.width + 2.3),
      roadGeometry(road, road.width),
    ],
    [road],
  );
  useEffect(
    () => () => {
      curb.dispose();
      asphalt.dispose();
    },
    [curb, asphalt],
  );
  return (
    <group>
      <mesh geometry={curb} position-y={0.065} receiveShadow>
        <meshLambertMaterial color="#d5d6ce" />
      </mesh>
      <mesh
        geometry={asphalt}
        position-y={
          road.kind === "arterial"
            ? 0.109
            : road.kind === "street"
              ? 0.106
              : 0.103
        }
        receiveShadow
      >
        <meshLambertMaterial
          color={road.kind === "alley" ? "#aaa99d" : "#879197"}
        />
      </mesh>
      {road.points.slice(1).map((end, i) => {
        const start = road.points[i],
          dx = end.x - start.x,
          dz = end.z - start.z,
          length = Math.hypot(dx, dz),
          rotation = Math.atan2(dx, dz);
        return (
          <group key={i}>
            {road.kind === "arterial" && i % 2 === 0 && (
              <Box
                p={[(start.x + end.x) / 2, 0.123, (start.z + end.z) / 2]}
                s={[0.16, 0.015, Math.min(3, length)]}
                c="#f2e8c8"
                rot={rotation}
              />
            )}
          </group>
        );
      })}
    </group>
  );
}
function Building({ b }: { b: BuildingData }) {
  const colors = ["#dfc5a8", "#d9d4c4", "#c5d5d9", "#d7dcdf", "#e4d5bd"];
  const accents = ["#A45F43", "#5F8279", "#547D91", "#6A8397", "#C08C57"];
  const rows = Math.floor(b.h / (b.kind === "apartment" ? 3.5 : 4));
  return (
    <group position={[b.x, 0, b.z]} rotation-y={b.rotation}>
      <Box p={[0, b.h / 2, 0]} s={[b.w, b.h, b.d]} c={colors[b.style]} />
      <Box
        p={[0, b.h + 0.18, 0]}
        s={[b.w + 0.6, 0.36, b.d + 0.6]}
        c={b.roof === "pitched" ? "#a86d52" : "#e3e5dc"}
      />
      {b.roof === "pitched" && (
        <mesh
          position={[0, b.h + 2, 0]}
          rotation-y={Math.PI / 4}
          scale={[b.w / Math.SQRT2, 4, b.d / Math.SQRT2]}
          castShadow
        >
          <coneGeometry args={[1, 1, 4]} />
          <meshLambertMaterial
            color={["#9B6E57", "#777F71", "#AE8F6D", "#966F65"][b.accent]}
          />
        </mesh>
      )}
      {Array.from({ length: rows }, (_, i) => (
        <group key={i}>
          <Box
            p={[
              0,
              i * (b.kind === "apartment" ? 3.5 : 4) + 2.5,
              -b.d / 2 - 0.05,
            ]}
            s={[b.w * 0.78, 1.25, 0.12]}
            c={b.kind === "office" ? "#678F9F" : "#72909B"}
          />
          <Box
            p={[
              -b.w / 2 - 0.05,
              i * (b.kind === "apartment" ? 3.5 : 4) + 2.5,
              0,
            ]}
            s={[0.12, 1.25, b.d * 0.65]}
            c="#7D969C"
          />
          {b.kind === "apartment" && (
            <Box
              p={[0, i * 3.5 + 1.65, -b.d / 2 - 0.5]}
              s={[b.w + 0.5, 0.15, 1.1]}
              c="#e7e7dd"
            />
          )}
        </group>
      ))}
      <Box
        p={[0, 1.35, -b.d / 2 - 0.12]}
        s={[Math.min(b.w * 0.45, 4), 2.6, 0.2]}
        c={accents[b.style]}
      />
      {(b.kind === "shop" || b.kind === "cafe") && (
        <>
          <Box
            p={[0, 2.9, -b.d / 2 - 1.1]}
            s={[b.w + 1, 0.3, 2.6]}
            c={["#9E674F", "#607D6D", "#B39055", "#557E86"][b.accent]}
          />
          <Box
            p={[0, 3.5, -b.d / 2 - 0.2]}
            s={[b.w * 0.9, 0.8, 0.25]}
            c="#f1e8d6"
          />
        </>
      )}
      {b.kind === "office" && (
        <Box
          p={[b.w * 0.22, b.h / 2, -b.d / 2 - 0.1]}
          s={[1, b.h, 0.2]}
          c="#31566C"
        />
      )}
    </group>
  );
}
function Park({ park }: { park: (typeof city.parks)[number] }) {
  const shape = useMemo(() => {
    const s = new THREE.Shape();
    park.points.forEach((p, i) => {
      if (i) s.lineTo(p[0], -p[1]);
      else s.moveTo(p[0], -p[1]);
    });
    s.closePath();
    return s;
  }, [park]);
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={0.025} receiveShadow>
      <shapeGeometry args={[shape]} />
      <meshLambertMaterial
        color={park.kind === "park" ? "#a0b698" : "#d9cdb7"}
      />
    </mesh>
  );
}
function Landmark({ place }: { place: (typeof city.landmarks)[number] }) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 64;
    const c = canvas.getContext("2d")!;
    c.fillStyle = "#f3eddf";
    c.fillRect(0, 0, 256, 64);
    c.fillStyle = "#334f58";
    c.font = "bold 30px sans-serif";
    c.textAlign = "center";
    c.fillText(place.name, 128, 43);
    return new THREE.CanvasTexture(canvas);
  }, [place.name]);
  return (
    <group position={[place.x, 0, place.z]}>
      <Box p={[0, 1.5, 0]} s={[0.18, 3, 0.18]} c="#667A76" />
      <mesh position={[0, 3.2, 0]}>
        <planeGeometry args={[7, 1.75]} />
        <meshBasicMaterial map={texture} side={THREE.DoubleSide} />
      </mesh>
      {place.kind === "square" && (
        <>
          <Box p={[0, 0.45, 7]} s={[6, 0.9, 6]} c="#839FA0" />
          <mesh position={[0, 0.96, 7]} rotation-x={-Math.PI / 2}>
            <circleGeometry args={[2.4, 24]} />
            <meshBasicMaterial color="#8EB9C4" />
          </mesh>
        </>
      )}
      {place.kind === "market" &&
        [-8, 8].map((x) => (
          <group key={x}>
            <Box p={[x, 1, 4]} s={[4, 2, 2.4]} c="#d5ba8b" />
            <Box
              p={[x, 2.3, 4]}
              s={[4.8, 0.3, 3.2]}
              c={x < 0 ? "#9F6652" : "#5E8479"}
            />
          </group>
        ))}
      {place.kind === "mall" && (
        <>
          <Box p={[8, 0.2, 5]} s={[13, 0.25, 9]} c="#72818a" />
          {[0, 1, 2].map((i) => (
            <Box
              key={i}
              p={[4 + i * 4, 0.35, 5]}
              s={[0.1, 0.03, 7]}
              c="#e5dfc9"
            />
          ))}
        </>
      )}
    </group>
  );
}
export { Human };
