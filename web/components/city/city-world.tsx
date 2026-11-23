"use client";
import { useMemo, createContext, useContext } from "react";
import { Instances, Instance } from "@react-three/drei";
import * as THREE from "three";
import city from "../../../shared/city.json";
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
      <meshStandardMaterial color={c} roughness={0.85} />
    </mesh>
  );
}
function Human({
  x = 0,
  z = 0,
  lying = false,
  color = "#CE6D44",
  phase = 0,
}: {
  x?: number;
  z?: number;
  lying?: boolean;
  color?: string;
  phase?: number;
}) {
  return (
    <BoxBatch.Provider value={false}>
      <group
        position={[x, lying ? 0.5 : 0.14, z]}
        rotation-z={lying ? Math.PI / 2 : 0}
      >
        <mesh position={[0, 1.65, 0]} castShadow>
          <sphereGeometry args={[0.25, 10, 8]} />
          <meshStandardMaterial color="#d1a481" />
        </mesh>
        <Box p={[0, 1.08, 0]} s={[0.56, 0.7, 0.35]} c={color} />
        <Box p={[-0.17, 0.38, 0]} s={[0.22, 0.76, 0.25]} c="#263E50" />
        <Box p={[0.17, 0.38, 0]} s={[0.22, 0.76, 0.25]} c="#263E50" />
        <group rotation-z={Math.sin(phase) * 0.35}>
          <Box p={[-0.4, 1.05, 0]} s={[0.18, 0.68, 0.2]} c={color} />
        </group>
        <Box p={[0.4, 1.05, 0]} s={[0.18, 0.68, 0.2]} c={color} />
      </group>
    </BoxBatch.Provider>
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
function IncidentModel({ event, tick }: { event: Incident; tick: number }) {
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
          <Human color="#737D94" />
          {[0, 1, 2].map((i) => (
            <mesh
              key={i}
              position={[
                0.45 + Math.sin(tick + i) * 0.2,
                1.8 + i * 0.4 + (tick % 1) * 0.2,
                0.25,
              ]}
            >
              <sphereGeometry args={[0.12 + i * 0.09, 8, 6]} />
              <meshStandardMaterial
                color="#bbc6cc"
                transparent
                opacity={0.65 - i * 0.1}
              />
            </mesh>
          ))}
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
          {[0, 1, 2, 3].map((i) => (
            <mesh
              key={i}
              position={[
                Math.sin(tick * 3 + i) * 0.25,
                1 + i * 0.7 + ((tick * 0.7) % 1),
                0,
              ]}
              scale={[1, 1.5, 1]}
            >
              <icosahedronGeometry args={[i < 2 ? 0.6 : 0.7 + i * 0.12, 0]} />
              <meshStandardMaterial
                color={i < 2 ? (i ? "#F4BD53" : "#DB693C") : "#87949A"}
                transparent
                opacity={i < 2 ? 0.95 : 0.55}
              />
            </mesh>
          ))}
        </>
      )}
      {t === "SAFETY_THREAT" && (
        <>
          <Human x={-0.65} color="#B35859" phase={tick * 5} />
          <group rotation-y={Math.PI}>
            <Human x={-0.65} color="#426C85" phase={tick * 5 + 2} />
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
export function CityWorld({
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
    <>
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
          limit={2500}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial roughness={0.85} />
          <group>
            <Box p={[0, -0.55, 0]} s={[480, 1, 400]} c="#acbbc1" />
            <Box p={[0, -1.1, 0]} s={[492, 0.2, 412]} c="#19384A" />
            <Box p={[0, -0.25, 223]} s={[1300, 0.2, 70]} c="#80B0C0" />
            {city.blocks.map((b, i) => (
              <group key={i}>
                <Box
                  p={[b.x, 0.05, b.z]}
                  s={[66, 0.18, 66]}
                  c={i > 15 ? "#d0dcd0" : "#d6dcda"}
                />
                <Box
                  p={[b.x - 23, 0.08, b.z - 23]}
                  s={[17, 0.1, 19]}
                  c="#e8ded0"
                />
              </group>
            ))}
            {city.roads_x.map((x) => (
              <group key={x}>
                <Box p={[x, 0.02, 0]} s={[10, 0.03, 378]} c="#829098" />
                {Array.from({ length: 38 }, (_, i) => (
                  <Box
                    key={i}
                    p={[x, 0.05, i * 10 - 185]}
                    s={[0.18, 0.015, 3]}
                    c="#EAE6DA"
                  />
                ))}
              </group>
            ))}
            {city.roads_z.map((z) => (
              <group key={z}>
                <Box p={[0, 0.025, z]} s={[470, 0.03, 10]} c="#829098" />
                {Array.from({ length: 45 }, (_, i) => (
                  <Box
                    key={i}
                    p={[i * 10 - 225, 0.05, z]}
                    s={[3, 0.015, 0.18]}
                    c="#EAE6DA"
                  />
                ))}
              </group>
            ))}
            {city.buildings.map((b, i) => (
              <group key={i} position={[b.x, 0, b.z]}>
                <Box
                  p={[0, b.h / 2, 0]}
                  s={[b.w, b.h, b.d]}
                  c={["#E8ECE9", "#C3D0CF", "#E4D8C9", "#B9CAD2"][b.style]}
                />
                <Box
                  p={[0, b.h + 0.22, 0]}
                  s={[b.w + 1, 0.5, b.d + 1]}
                  c="#eef1ed"
                />
                {Array.from({ length: Math.floor(b.h / 4) }, (_, j) => (
                  <group key={j}>
                    <Box
                      p={[0, j * 4 + 3, -10.06]}
                      s={[15, 1.8, 0.12]}
                      c="#6F919F"
                    />
                    <Box
                      p={[-10.06, j * 4 + 3, 0]}
                      s={[0.12, 1.8, 15]}
                      c="#6F919F"
                    />
                  </group>
                ))}
                <Box
                  p={[0, 1.5, -10.2]}
                  s={[17, 2.6, 0.3]}
                  c={["#147D88", "#B26D50", "#D0A252", "#48697A"][b.style]}
                />
              </group>
            ))}
            {city.blocks.map((b, i) => (
              <group key={i}>
                <Tree x={b.x - 25} z={b.z + 25} />
                <Tree x={b.x + 26} z={b.z + 25} />
                <Box
                  p={[b.x - 22, 0.65, b.z + 11]}
                  s={[3.6, 0.22, 1]}
                  c="#987B5D"
                />
                <Box
                  p={[b.x - 22, 1.15, b.z + 11.5]}
                  s={[3.6, 0.75, 0.15]}
                  c="#987B5D"
                />
              </group>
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
              <IncidentModel key={event.id} event={event} tick={atTick} />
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
    </>
  );
}
export { Human };
