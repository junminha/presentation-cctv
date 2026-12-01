"use client";
/* eslint-disable react-hooks/immutability -- R3F cameras and the shared pose ref use imperative frame updates. */
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Line, Html } from "@react-three/drei";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type RefObject,
} from "react";
import * as THREE from "three";
import city from "../../../shared/city.json";
import scenarios from "../../../shared/scenarios.json";
import type { CityCamera, Pose, World } from "@/lib/city-types";
import { CityWorld, Human, LiveTick, type Stride } from "./city-world";
import { CctvPreview } from "./cctv-preview";
import type { StoryPhase } from "./report-storyboard";

type GroundPoint = { x: number; z: number };
type StoryShot = {
  phase: StoryPhase;
  radius: number;
  cameras: CityCamera[];
  chosen: string[];
  incident?: GroundPoint;
  reportText: string;
  feed?: {
    channels: CityCamera[];
    fps: number;
    output: RefObject<HTMLImageElement | null>;
  };
};

type Shot = readonly [readonly number[], readonly number[], number];
// The subject sits above the CCTV feed: aim past it toward the lens so it rises in frame.
function lifted([position, look, fov]: Shot, amount: number): Shot {
  return [
    position,
    [
      look[0] + (position[0] - look[0]) * amount,
      look[1],
      look[2] + (position[2] - look[2]) * amount,
    ],
    fov,
  ] as const;
}
function framing(origin: GroundPoint, story: StoryShot, yaw: number): Shot {
  const { x, z } = origin;
  if (story.phase === "report")
    return [
      [
        x - Math.sin(yaw) * 15 + Math.cos(yaw) * 8,
        12,
        z - Math.cos(yaw) * 15 - Math.sin(yaw) * 8,
      ],
      [x + Math.sin(yaw) * 5, 1.5, z + Math.cos(yaw) * 5],
      47,
    ] as const;
  if (story.phase === "radius") {
    // High enough that the whole search ring fits between the story panel and the phone.
    const radius = Math.min(story.radius, 330);
    return [
      [x + radius * 0.3, 60 + radius * 3.3, z + radius * 1.1],
      [x, 0, z],
      50,
    ] as const;
  }
  if (story.phase === "observe") {
    const point = story.incident ?? origin;
    return lifted(
      [[point.x + 22, 25, point.z + 32], [point.x, 1, point.z], 43] as const,
      0.22,
    );
  }
  const chosen = story.cameras.filter((item) => story.chosen.includes(item.id));
  const shown = story.phase === "focus" && chosen.length ? chosen : story.cameras;
  const count = shown.length + 1;
  const cx = (x + shown.reduce((total, c) => total + c.x, 0)) / count;
  const cz = (z + shown.reduce((total, c) => total + c.z, 0)) / count;
  const spread = Math.max(...shown.map((c) => Math.hypot(c.x - x, c.z - z)), 0);
  if (story.phase === "focus") {
    // Chosen CCTV and report point together, closer than the ranking shot.
    const scale = Math.max(42, Math.min(spread * 1.25, 160));
    return lifted(
      [[cx - scale * 0.5, scale * 0.95, cz + scale * 0.95], [cx, 0, cz], 50] as const,
      0.2,
    );
  }
  const scale = Math.max(48, Math.min(Math.max(story.radius, spread), 200));
  return lifted(
    story.phase === "scan"
      ? ([[cx - scale * 0.83, scale * 1.2, cz + scale], [cx, 0, cz], 53] as const)
      : ([[cx + scale * 0.64, scale * 0.96, cz + scale * 0.9], [cx, 0, cz], 54] as const),
    0.25,
  );
}

const WALK_SPEED = 15.625; // m/s
function inBuilding(x: number, z: number, pad = 0) {
  return city.buildings.some((b) => {
    const c = Math.cos(b.rotation),
      s = Math.sin(b.rotation),
      dx = x - b.x,
      dz = z - b.z;
    return (
      Math.abs(c * dx - s * dz) < b.w / 2 + pad &&
      Math.abs(s * dx + c * dz) < b.d / 2 + pad
    );
  });
}
// Line of sight on the ground plane, sampled every metre (buildings are at least 7m wide).
function inSight(ax: number, az: number, bx: number, bz: number) {
  const steps = Math.ceil(Math.hypot(bx - ax, bz - az));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (inBuilding(ax + (bx - ax) * t, az + (bz - az) * t)) return false;
  }
  return true;
}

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
  story,
  tick,
}: {
  world: World;
  pose: MutableRefObject<Pose>;
  mode: string;
  onPose: (p: Pose) => void;
  focusPoint?: GroundPoint | null;
  story?: StoryShot;
  tick: MutableRefObject<number>;
}) {
  const { gl, scene } = useThree();
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const sceneLook = useRef(new THREE.Vector3());
  const shotPosition = useRef(new THREE.Vector3());
  const shotLook = useRef(new THREE.Vector3());
  const stageStarted = useRef(false);
  const reducedMotion = useRef(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      reducedMotion.current = query.matches;
    };
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    // R3F preserves an existing camera when Canvas camera options change.
    camera.near = mode === "overview" || mode === "cinematic" ? 1 : 0.1;
    if (mode !== "cinematic") {
      camera.fov = 75;
      camera.filmOffset = 0;
      stageStarted.current = false;
    }
    camera.updateProjectionMatrix();
    // Aerial story shots sit ~400m up; the walking fog would wash the city out.
    if (scene.fog instanceof THREE.Fog) scene.fog.far = mode === "cinematic" ? 1500 : 650;
  }, [camera, mode, scene]);
  const keys = useRef(new Set<string>());
  const elapsed = useRef(0);
  useEffect(() => {
    // Keep the smooth local clock unless the server's tick has drifted noticeably.
    if (Math.abs(tick.current - world.tick) > 0.5) tick.current = world.tick;
  }, [tick, world.tick]);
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
      const annotations = scene.getObjectByName("report-story-annotations");
      if (annotations) annotations.visible = false;
      try {
        gl.render(scene, shot);
        return gl.domElement.toDataURL("image/jpeg", 0.9);
      } finally {
        if (annotations) annotations.visible = true;
        gl.render(scene, current);
      }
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
    if (mode === "cinematic" && story) {
      if (world.paused) return;
      const [position, look, fov] = framing(focusPoint || p, story, p.yaw);
      if (!stageStarted.current) {
        camera
          .getWorldDirection(sceneLook.current)
          .multiplyScalar(18)
          .add(camera.position);
        stageStarted.current = true;
      }
      const blend = reducedMotion.current ? 1 : 1 - Math.exp(-delta * 3.2);
      camera.position.lerp(
        shotPosition.current.set(position[0], position[1], position[2]),
        blend,
      );
      sceneLook.current.lerp(
        shotLook.current.set(look[0], look[1], look[2]),
        blend,
      );
      camera.lookAt(sceneLook.current);
      camera.fov = THREE.MathUtils.lerp(camera.fov, fov, blend);
      camera.filmOffset = THREE.MathUtils.lerp(camera.filmOffset, -1.9, blend);
      camera.updateProjectionMatrix();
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
      const speed = Math.min(delta, 0.1) * WALK_SPEED;
      const nx = p.x + (Math.sin(p.yaw) * f + Math.cos(p.yaw) * s) * speed,
        nz = p.z + (Math.cos(p.yaw) * f - Math.sin(p.yaw) * s) * speed;
      const free = (x: number, z: number) =>
        Math.abs(x) < 233 && Math.abs(z) < 189 && !inBuilding(x, z, 0.55);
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
export function CityScene({
  world,
  pose,
  mode,
  onPose,
  focusPoint,
  story,
}: {
  world: World;
  pose: MutableRefObject<Pose>;
  mode: string;
  onPose: (p: Pose) => void;
  focusPoint?: GroundPoint | null;
  story?: StoryShot;
}) {
  const high = world.settings.quality === "high";
  const tick = useRef(world.tick);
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
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        // Right-click releases the mouse so the phone can be used.
        if (e.button === 2) {
          document.exitPointerLock?.();
          return;
        }
        if (e.button === 0 && mode === "walk" && !world.paused) {
          const canvas = e.target as HTMLCanvasElement;
          canvas.tabIndex = 0;
          canvas.focus();
          canvas.requestPointerLock?.()?.catch(() => {});
        }
      }}
    >
      <LiveTick.Provider value={tick}>
        <CityWorld snapshot={world} atTick={world.tick} />
      </LiveTick.Provider>
      <AdaptiveQuality quality={world.settings.quality} onReduce={setAutoDpr} />
      <Controller
        world={world}
        pose={pose}
        mode={mode}
        onPose={onPose}
        focusPoint={focusPoint}
        story={story}
        tick={tick}
      />
      {mode === "walk" && <IncidentLabels world={world} pose={pose} />}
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
      {mode === "cinematic" && focusPoint && story && (
        <ReportVisuals point={focusPoint} story={story} />
      )}
      {mode === "cinematic" && story?.feed && (
        <CctvPreview key={story.phase} {...story.feed} paused={world.paused} />
      )}
    </Canvas>
  );
}
const LABELS = Object.fromEntries(scenarios.map((s) => [s.id, s.label]));
const LABEL_RANGE = 35;
// DOM overlay only: canvas photos/clips and /render evidence never include these labels.
function IncidentLabels({
  world,
  pose,
}: {
  world: World;
  pose: MutableRefObject<Pose>;
}) {
  const [near, setNear] = useState("");
  const wait = useRef(0);
  useFrame((_, delta) => {
    wait.current -= delta;
    if (wait.current > 0) return;
    wait.current = 0.25;
    const { x, z } = pose.current;
    const ids = world.incidents
      .filter(
        (e) =>
          e.status === "active" &&
          Math.hypot(e.position.x - x, e.position.z - z) < LABEL_RANGE &&
          inSight(x, z, e.position.x, e.position.z),
      )
      .map((e) => e.id)
      .join(",");
    if (ids !== near) setNear(ids);
  });
  const shown = near.split(",");
  return (
    <>
      {world.incidents
        .filter((e) => shown.includes(e.id))
        .map((e) => (
          <Html
            key={e.id}
            position={[e.position.x, 4.2, e.position.z]}
            center
            zIndexRange={[5, 0]}
          >
            <span className="incident-label">{LABELS[e.type] ?? "확인 필요"}</span>
          </Html>
        ))}
    </>
  );
}
function PlayerAvatar({ pose }: { pose: MutableRefObject<Pose> }) {
  const group = useRef<THREE.Group>(null);
  const stride = useRef<Stride>({ phase: 0, amount: 0 });
  useFrame((_, delta) => {
    if (!group.current) return;
    const moved = Math.hypot(
      pose.current.x - group.current.position.x,
      pose.current.z - group.current.position.z,
    );
    // Stride follows distance walked; the swing eases out when the player stops.
    stride.current.phase += moved * 2.4;
    stride.current.amount = THREE.MathUtils.lerp(
      stride.current.amount,
      moved > 0.001 ? 1 : 0,
      Math.min(delta * 10, 1),
    );
    group.current.position.set(pose.current.x, 0, pose.current.z);
    group.current.rotation.y = pose.current.yaw;
  });
  return (
    <group ref={group}>
      <Human color="#147D88" stride={stride} />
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

function CameraSight({
  channel,
  active,
}: {
  channel: CityCamera;
  active: boolean;
}) {
  const outline = useMemo(() => {
    const half = THREE.MathUtils.degToRad(channel.fov / 2);
    const distance = Math.min(channel.range, active ? 90 : 52);
    return Array.from({ length: 19 }, (_, index) => {
      const angle = channel.yaw + half * (index / 9 - 1);
      return new THREE.Vector3(
        channel.x + Math.sin(angle) * distance,
        0.55,
        channel.z + Math.cos(angle) * distance,
      );
    });
  }, [channel, active]);
  const ground = useMemo(() => {
    const shape = new THREE.Shape().moveTo(channel.x, -channel.z);
    outline.forEach((point) => shape.lineTo(point.x, -point.z));
    return shape.closePath();
  }, [channel, outline]);
  const lens = new THREE.Vector3(channel.x, channel.y, channel.z);
  const color = active ? "#dd751e" : "#267eae";
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position-y={0.53}>
        <shapeGeometry args={[ground]} />
        <meshBasicMaterial
          color={color}
          opacity={active ? 0.24 : 0.12}
          transparent
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <Line
        points={[lens, ...outline, lens]}
        color={color}
        transparent
        opacity={active ? 0.88 : 0.46}
        lineWidth={active ? 2.3 : 1.2}
      />
    </>
  );
}

function ReportVisuals({
  point,
  story,
}: {
  point: GroundPoint;
  story: StoryShot;
}) {
  const { phase, radius, cameras, chosen, incident, reportText } = story;
  const ring = useMemo(
    () =>
      Array.from({ length: 99 }, (_, index) => {
        const angle = (index * Math.PI * 2) / 98;
        return new THREE.Vector3(
          point.x + Math.sin(angle) * radius,
          0.59,
          point.z + Math.cos(angle) * radius,
        );
      }),
    [point.x, point.z, radius],
  );
  const displayCameras =
    phase === "focus"
      ? cameras.filter((channel) => chosen.includes(channel.id))
      : cameras;
  const observation = phase === "observe" && incident;
  // Scene labels follow 3D points; hide any that would sit under or peek out from the HUD.
  useFrame(() => {
    const hud = [
      ...document.querySelectorAll(
        ".game-topbar, .report-phone, .presentation-panel, .storyboard-feed",
      ),
    ].map((element) => element.getBoundingClientRect());
    document
      .querySelectorAll<HTMLElement>(".story-scene-label")
      .forEach((label) => {
        const r = label.getBoundingClientRect();
        const covered = hud.some(
          (h) =>
            r.left < h.right && r.right > h.left && r.top < h.bottom && r.bottom > h.top,
        );
        label.style.visibility = covered ? "hidden" : "";
      });
  });
  return (
    <group name="report-story-annotations">
      {phase === "report" && (
        <group position={[point.x, 0, point.z]}>
          <Human color="#C4470A" />
        </group>
      )}
      {phase !== "observe" && (
        <>
          <mesh
            position={[point.x, 0.57, point.z]}
            rotation-x={-Math.PI / 2}
            scale={phase === "radius" ? 3 : 1}
          >
            <ringGeometry args={[2.3, 3.1, 36]} />
            <meshBasicMaterial color="#C4470A" side={THREE.DoubleSide} />
          </mesh>
          {phase === "report" && (
            <Html
              zIndexRange={[5, 0]}
              position={[point.x, 4.6, point.z]}
              center
            >
              <div className="story-scene-label story-speech">
                {reportText || "신고 위치를 보냈어요"}
              </div>
            </Html>
          )}
          {phase !== "report" && (
            <Line
              points={ring}
              color="#C4470A"
              lineWidth={2.6}
              dashed
              dashSize={5}
              gapSize={3}
            />
          )}
        </>
      )}
      {phase !== "report" &&
        phase !== "observe" &&
        displayCameras.map((channel) => {
          const active = phase !== "radius" && chosen.includes(channel.id);
          return (
            <group key={channel.id}>
              <mesh position={[channel.x, 9, channel.z]}>
                <sphereGeometry
                  args={[active && phase !== "focus" ? 1.7 : 1.15, 14, 10]}
                />
                <meshBasicMaterial color={active ? "#dd751e" : "#267eae"} />
              </mesh>
              {(phase === "scan" || phase === "rank" || phase === "focus") && (
                <>
                  <CameraSight channel={channel} active={active} />
                  <Line
                    points={[
                      [point.x, 1, point.z],
                      [channel.x, 11, channel.z],
                    ]}
                    color={active ? "#dd751e" : "#267eae"}
                    transparent
                    opacity={active ? 0.95 : 0.45}
                    lineWidth={active ? 2.8 : 1.2}
                  />
                </>
              )}
              <Html
                zIndexRange={[5, 0]}
                position={[channel.x, 14, channel.z]}
                center
              >
                <span
                  className={`story-scene-label${active ? " selected" : ""}`}
                >
                  {channel.id}
                  {active && " · 집중"}
                </span>
              </Html>
            </group>
          );
        })}
      {observation && (
        <group position={[observation.x, 0, observation.z]}>
          <mesh rotation-x={-Math.PI / 2} position-y={0.58}>
            <ringGeometry args={[3.8, 4.35, 44]} />
            <meshBasicMaterial color="#C4470A" side={THREE.DoubleSide} />
          </mesh>
          <Html zIndexRange={[5, 0]} position={[0, 6, 0]} center>
            <span className="story-scene-label selected">
              CCTV에서 관찰한 지점
            </span>
          </Html>
        </group>
      )}
    </group>
  );
}
