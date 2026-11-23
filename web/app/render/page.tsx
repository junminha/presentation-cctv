"use client";
/* eslint-disable react-hooks/immutability -- The offscreen R3F camera is an imperative Three.js object. */
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useState, useLayoutEffect } from "react";
import { CityWorld } from "@/components/city/city-world";
import type { World, CityCamera } from "@/lib/city-types";
type Input = { snapshot: World; camera: CityCamera; tag: number };
function View({ input }: { input: Input }) {
  const { camera, gl, scene } = useThree();
  useLayoutEffect(() => {
    const c = input.camera;
    camera.position.set(c.x, c.y, c.z);
    if ("fov" in camera)
      camera.fov =
        (2 * Math.atan(Math.tan((c.fov * Math.PI) / 360) / (16 / 9)) * 180) /
        Math.PI;
    camera.lookAt(
      c.x + Math.sin(c.yaw) * Math.cos(c.pitch) * 10,
      c.y + Math.sin(c.pitch) * 10,
      c.z + Math.cos(c.yaw) * Math.cos(c.pitch) * 10,
    );
    camera.updateProjectionMatrix();
  }, [camera, input]);
  useFrame(() => {
    gl.render(scene, camera);
    window.__renderAck = input.tag;
  }, 1);
  return <CityWorld snapshot={input.snapshot} atTick={input.snapshot.tick} hideCameraId={input.camera.id} />;
}
export default function RenderPage() {
  const [input, setInput] = useState<Input | null>(null);
  useEffect(() => {
    window.__demoRender = async (raw) => {
      const next = raw as Input;
      setInput(next);
      await new Promise<void>((resolve, reject) => {
        const deadline = Date.now() + 15000;
        function check() {
          if (window.__renderAck === next.tag) {
            requestAnimationFrame(() => resolve());
            return;
          }
          if (Date.now() > deadline) {
            reject(new Error("Frame timeout"));
            return;
          }
          requestAnimationFrame(check);
        }
        check();
      });
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 360;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(document.querySelector("canvas")!, 0, 0);
      ctx.fillStyle = "#19384Acc";
      ctx.fillRect(0, 0, 640, 28);
      ctx.fillStyle = "white";
      ctx.font = "12px monospace";
      ctx.fillText(
        "VIRTUAL CCTV | " + next.camera.id + " | " + next.snapshot.at_utc,
        12,
        19,
      );
      return canvas.toDataURL("image/jpeg", 0.88);
    };
    return () => {
      delete window.__demoRender;
    };
  }, []);
  return (
    <div style={{ width: 640, height: 360, overflow: "hidden" }}>
      <Canvas
        frameloop="demand"
        camera={{ fov: 75, near: 0.1, far: 900 }}
        gl={{ antialias: true, preserveDrawingBuffer: true }}
        dpr={1}
      >
        {input && <View input={input} />}
      </Canvas>
    </div>
  );
}
