"use client";
/* eslint-disable react-hooks/immutability -- R3F cameras and the shared pose ref use imperative frame updates. */
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Line, Html } from "@react-three/drei";
import { useEffect, useRef, useState, type MutableRefObject } from "react";
import * as THREE from "three";
import city from "../../../shared/city.json";
import type { Pose, World } from "@/lib/city-types";
import { CityWorld, Human } from "./city-world";

declare global {
  interface Window {
    __demoCapture?: () => string;
    __demoRender?: (input: unknown) => Promise<string>;
    __renderAck?: number;
  }
}
function Controller({
  world,
  pose,
  mode,
  onPose,
  focusPoint,
}: {
  world: World;
  pose: MutableRefObject<Pose>;
  mode: string;
  onPose: (p: Pose) => void;
  focusPoint?: { x: number; z: number } | null;
}) {
  const { camera, gl, scene } = useThree();
  useEffect(() => {
    // R3F preserves an existing camera when Canvas camera options change.
    camera.near = mode === "overview" || mode === "cinematic" ? 1 : 0.1;
    camera.updateProjectionMatrix();
  }, [camera, mode]);
  const keys = useRef(new Set<string>());
  const elapsed = useRef(0);
  const tick = useRef(world.tick);
  useEffect(() => {
    tick.current = world.tick;
  }, [world.tick]);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (
        (e.target as HTMLElement)?.closest(
          "input,textarea,select,button,[role=dialog]",
        )
      )
        return;
      keys.current.add(e.code);
      if (e.code === "KeyV") {
        pose.current.view = pose.current.view === "first" ? "third" : "first";
        onPose({ ...pose.current });
      }
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.code);
    const clear = () => keys.current.clear();
    const lockChanged = () => {
      if (document.pointerLockElement !== gl.domElement) clear();
    };
    const move = (e: MouseEvent) => {
      if (
        document.pointerLockElement !== gl.domElement ||
        world.paused ||
        mode !== "walk"
      )
        return;
      pose.current.yaw -=
        (e.movementX * world.settings.sensitivity * Math.PI) / 180;
      pose.current.pitch = Math.max(
        -1.1,
        Math.min(
          1.1,
          pose.current.pitch -
            (e.movementY * world.settings.sensitivity * Math.PI) / 180,
        ),
      );
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    document.addEventListener("pointerlockchange", lockChanged);
    document.addEventListener("mousemove", move);
    window.__demoCapture = () => {
      const current = camera.clone();
      const p = pose.current;
      const shot = new THREE.PerspectiveCamera(75, 16 / 9, 0.1, 800);
      shot.position.set(p.x, 1.7, p.z);
      shot.lookAt(
        p.x + Math.sin(p.yaw) * Math.cos(p.pitch) * 10,
        1.7 + Math.sin(p.pitch) * 10,
        p.z + Math.cos(p.yaw) * Math.cos(p.pitch) * 10,
      );
      gl.render(scene, shot);
      const image = gl.domElement.toDataURL("image/jpeg", 0.9);
      gl.render(scene, current);
      return image;
    };
    return () => {
      clear();
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
      document.removeEventListener("pointerlockchange", lockChanged);
      document.removeEventListener("mousemove", move);
      delete window.__demoCapture;
    };
  }, [
    camera,
    gl,
    scene,
    mode,
    onPose,
    pose,
    world.paused,
    world.settings.sensitivity,
  ]);
  useFrame((_, delta) => {
    if (!world.paused) tick.current += Math.min(delta, 0.1);
    if (mode === "overview") return;
    const p = pose.current;
    if (mode === "cinematic") {
      if (world.paused) return;
      const goal = focusPoint || { x: p.x, z: p.z };
      camera.position.lerp(
        new THREE.Vector3(goal.x + 75, 110, goal.z + 90),
        Math.min(delta * 1.7, 1),
      );
      camera.lookAt(goal.x, 0, goal.z);
      return;
    }
    if (
      document.pointerLockElement === gl.domElement &&
      !world.paused &&
      mode === "walk"
    ) {
      const k = keys.current;
      let f = Number(k.has("KeyW")) - Number(k.has("KeyS")),
        s = Number(k.has("KeyA")) - Number(k.has("KeyD"));
      const length = Math.hypot(f, s) || 1;
      f /= length;
      s /= length;
      const speed = Math.min(delta, 0.1) * 6.25;
      const nx = p.x + (Math.sin(p.yaw) * f + Math.cos(p.yaw) * s) * speed,
        nz = p.z + (Math.cos(p.yaw) * f - Math.sin(p.yaw) * s) * speed;
      const free = (x: number, z: number) =>
        Math.abs(x) < 233 &&
        Math.abs(z) < 189 &&
        !city.buildings.some((b) => {
          const c = Math.cos(b.rotation),
            s = Math.sin(b.rotation),
            dx = x - b.x,
            dz = z - b.z;
          return (
            Math.abs(c * dx - s * dz) < b.w / 2 + 0.55 &&
            Math.abs(s * dx + c * dz) < b.d / 2 + 0.55
          );
        });
      if (free(nx, p.z)) p.x = nx;
      if (free(p.x, nz)) p.z = nz;
    }
    if (p.view === "third") {
      camera.position.lerp(
        new THREE.Vector3(
          p.x - Math.sin(p.yaw) * 7,
          5,
          p.z - Math.cos(p.yaw) * 7,
        ),
        Math.min(delta * 12, 1),
      );
      camera.lookAt(p.x + Math.sin(p.yaw) * 4, 1.3, p.z + Math.cos(p.yaw) * 4);
    } else {
      camera.position.set(p.x, 1.7, p.z);
      camera.lookAt(
        p.x + Math.sin(p.yaw) * Math.cos(p.pitch) * 10,
        1.7 + Math.sin(p.pitch) * 10,
        p.z + Math.cos(p.yaw) * Math.cos(p.pitch) * 10,
      );
    }
    elapsed.current += delta;
    if (elapsed.current > 0.5) {
      elapsed.current = 0;
      onPose({ ...p });
    }
  });
  return null;
}
function AnimatedWorld({ world }: { world: World }) {
  const time = useRef(world.tick);
  const group = useRef<THREE.Group>(null);
  useEffect(() => {
    time.current = world.tick;
  }, [world.tick]);
  const [snapshot] = [world];
  useFrame((_, d) => {
    if (!world.paused) time.current += Math.min(d, 0.1);
    if (group.current) group.current.position.y = 0;
  });
  return (
    <group ref={group}>
      <CityWorld snapshot={snapshot} atTick={world.tick} />
    </group>
  );
}
export function CityScene({
  world,
  pose,
  mode,
  onPose,
  focusPoint,
  phase = 0,
  radius = 100,
  chosen = [],
}: {
  world: World;
  pose: MutableRefObject<Pose>;
  mode: string;
  onPose: (p: Pose) => void;
  focusPoint?: { x: number; z: number } | null;
  phase?: number;
  radius?: number;
  chosen?: string[];
}) {
  const high = world.settings.quality === "high";
  const [autoDpr, setAutoDpr] = useState(1);
  const dpr = high
    ? 1.25
    : world.settings.quality === "medium"
      ? 0.8
      : world.settings.quality === "low"
        ? 0.5
        : autoDpr;
  return (
    <Canvas
      shadows={world.settings.quality === "high"}
      camera={{
        position: [-185, 1.7, -3],
        fov: 75,
        near: mode === "overview" || mode === "cinematic" ? 1 : 0.1,
        far: 900,
      }}
      dpr={dpr}
      gl={{
        antialias: true,
        preserveDrawingBuffer: true,
        powerPreference: "high-performance",
      }}
      onPointerDown={(e) => {
        if (mode === "walk" && !world.paused) {
          const canvas = e.target as HTMLCanvasElement;
          canvas.tabIndex = 0;
          canvas.focus();
          canvas.requestPointerLock?.()?.catch(() => {});
        }
      }}
    >
      <AnimatedWorld world={world} />
      <AdaptiveQuality quality={world.settings.quality} onReduce={setAutoDpr} />
      <Controller
        world={world}
        pose={pose}
        mode={mode}
        onPose={onPose}
        focusPoint={focusPoint}
      />
      {pose.current.view === "third" && mode === "walk" && (
        <PlayerAvatar pose={pose} />
      )}
      {mode === "overview" && (
        <>
          <OverviewCamera />
          <OrbitControls
            target={[0, 0, 0]}
            minDistance={60}
            maxDistance={550}
            maxPolarAngle={Math.PI / 2.1}
          />
        </>
      )}
      {mode === "cinematic" && focusPoint && (
        <ReportVisuals
          world={world}
          point={focusPoint}
          phase={phase}
          radius={radius}
          chosen={chosen}
        />
      )}
    </Canvas>
  );
}
function PlayerAvatar({ pose }: { pose: MutableRefObject<Pose> }) {
  const group = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!group.current) return;
    group.current.position.set(pose.current.x, 0, pose.current.z);
    group.current.rotation.y = pose.current.yaw;
  });
  return (
    <group ref={group}>
      <Human color="#147D88" />
    </group>
  );
}
function OverviewCamera() {
  const { camera } = useThree();
  useEffect(() => {
    camera.position.set(260, 310, 300);
    camera.lookAt(0, 0, 0);
  }, [camera]);
  return null;
}
function AdaptiveQuality({
  quality,
  onReduce,
}: {
  quality: string;
  onReduce: (dpr: number) => void;
}) {
  const sample = useRef({ seconds: 0, frames: 0, reduced: false });
  useEffect(() => {
    sample.current = { seconds: 0, frames: 0, reduced: false };
  }, [quality]);
  useFrame((_, delta) => {
    if (
      quality !== "auto" ||
      sample.current.reduced ||
      document.visibilityState === "hidden"
    )
      return;
    const s = sample.current;
    s.seconds += delta;
    s.frames++;
    if (s.seconds > 2.5) {
      if (s.frames / s.seconds < 28) {
        onReduce(0.6);
        s.reduced = true;
      } else {
        s.seconds = 0;
        s.frames = 0;
      }
    }
  });
  return null;
}
function ReportVisuals({
  world,
  point,
  phase,
  radius,
  chosen,
}: {
  world: World;
  point: { x: number; z: number };
  phase: number;
  radius: number;
  chosen: string[];
}) {
  const ring = Array.from(
    { length: 81 },
    (_, i) =>
      new THREE.Vector3(
        point.x + Math.cos((i / 80) * Math.PI * 2) * radius,
        0.4,
        point.z + Math.sin((i / 80) * Math.PI * 2) * radius,
      ),
  );
  const cameras = world.cameras.filter(
    (c) => Math.hypot(c.x - point.x, c.z - point.z) <= radius,
  );
  return (
    <group>
      <mesh position={[point.x, 1.5, point.z]}>
        <sphereGeometry args={[1.6, 16, 12]} />
        <meshBasicMaterial color="#C65A16" />
      </mesh>
      <Html position={[point.x, 9, point.z]} center>
        <div
          style={{
            background: "#19384A",
            color: "white",
            padding: "7px 12px",
            fontSize: 13,
            whiteSpace: "nowrap",
            borderRadius: 4,
          }}
        >
          신고 접수 지점
        </div>
      </Html>
      {phase >= 2 && (
        <Line
          points={ring}
          color="#C65A16"
          lineWidth={2}
          dashed
          dashSize={5}
          gapSize={3}
        />
      )}{" "}
      {phase >= 3 &&
        cameras.map((c) => (
          <group key={c.id}>
            <Line
              points={[
                [point.x, 0.8, point.z],
                [c.x, 12, c.z],
              ]}
              color={chosen.includes(c.id) ? "#C65A16" : "#147D88"}
              lineWidth={chosen.includes(c.id) ? 3 : 1.2}
              transparent
              opacity={chosen.includes(c.id) ? 1 : 0.55}
            />
            <Html position={[c.x, 16, c.z]} center>
              <div
                style={{
                  padding: "4px 8px",
                  background: chosen.includes(c.id) ? "#C65A16" : "#FAFCFD",
                  color: chosen.includes(c.id) ? "white" : "#19384A",
                  fontFamily: "monospace",
                  fontSize: 12,
                  whiteSpace: "nowrap",
                }}
              >
                {c.id}
                {chosen.includes(c.id) ? " · 집중 분석" : ""}
              </div>
            </Html>
          </group>
        ))}
    </group>
  );
}
