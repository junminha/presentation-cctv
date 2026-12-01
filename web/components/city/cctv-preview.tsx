import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, type RefObject } from "react";
import * as THREE from "three";
import type { CityCamera } from "@/lib/city-types";

const WIDTH = 480;
const HEIGHT = 270;

export function setCctvView(
  camera: THREE.PerspectiveCamera,
  channel: CityCamera,
) {
  camera.position.set(channel.x, channel.y, channel.z);
  camera.fov = THREE.MathUtils.radToDeg(
    2 *
      Math.atan(
        Math.tan(THREE.MathUtils.degToRad(channel.fov / 2)) / camera.aspect,
      ),
  );
  camera.lookAt(
    channel.x + Math.sin(channel.yaw) * Math.cos(channel.pitch) * 10,
    channel.y + Math.sin(channel.pitch) * 10,
    channel.z + Math.cos(channel.yaw) * Math.cos(channel.pitch) * 10,
  );
  camera.updateProjectionMatrix();
}

function markFailed(image: HTMLImageElement) {
  image.dataset.error = "true";
}

// WebGL rows run bottom-up; flip them, encode the frame and show it in the feed image.
function paint(
  output: HTMLImageElement,
  scratch: HTMLCanvasElement,
  image: ImageData,
  buffer: Uint8Array,
  id: string,
) {
  const stride = WIDTH * 4;
  for (let y = 0; y < HEIGHT; y++) {
    const start = (HEIGHT - 1 - y) * stride;
    image.data.set(buffer.subarray(start, start + stride), y * stride);
  }
  scratch.getContext("2d")?.putImageData(image, 0, 0);
  scratch.toBlob((blob) => {
    if (!blob) return;
    const previous = output.src;
    output.src = URL.createObjectURL(blob);
    if (previous.startsWith("blob:")) URL.revokeObjectURL(previous);
    output.dataset.camera = id;
    output.alt = `${id} CCTV 관찰 화면`;
    const caption = output.parentElement?.querySelector("[data-feed-camera]");
    if (caption) caption.textContent = id;
  }, "image/jpeg", 0.85);
}

export function CctvPreview({
  channels,
  fps,
  paused,
  output,
}: {
  channels: CityCamera[];
  fps: number;
  paused: boolean;
  output: RefObject<HTMLImageElement | null>;
}) {
  const { gl, scene } = useThree();
  const resources = useRef<{
    target: THREE.WebGLRenderTarget;
    camera: THREE.PerspectiveCamera;
    buffer: Uint8Array<ArrayBuffer>;
    image: ImageData;
    scratch: HTMLCanvasElement;
  } | null>(null);
  const elapsed = useRef(Number.POSITIVE_INFINITY);
  const index = useRef(0);

  useEffect(() => {
    const target = new THREE.WebGLRenderTarget(WIDTH, HEIGHT, {
      colorSpace: THREE.SRGBColorSpace,
    });
    // The preview clips the camera's own housing, just in front of the lens.
    const camera = new THREE.PerspectiveCamera(50, WIDTH / HEIGHT, 2, 900);
    camera.layers.set(0);
    resources.current = {
      target,
      camera,
      buffer: new Uint8Array(WIDTH * HEIGHT * 4),
      image: new ImageData(WIDTH, HEIGHT),
      scratch: Object.assign(document.createElement("canvas"), { width: WIDTH, height: HEIGHT }),
    };
    return () => {
      resources.current = null;
      target.dispose();
    };
  }, []);

  useFrame((_, delta) => {
    const state = resources.current;
    const canvas = output.current;
    if (paused || !state || !canvas || !channels.length) return;
    elapsed.current += delta;
    if (elapsed.current < 1 / fps) return;
    elapsed.current = 0;
    const channel = channels[index.current++ % channels.length];
    setCctvView(state.camera, channel);
    const previousTarget = gl.getRenderTarget();
    const annotations = scene.getObjectByName("report-story-annotations");
    if (annotations) annotations.visible = false;
    gl.setRenderTarget(state.target);
    try {
      gl.render(scene, state.camera);
      // Synchronous read: the async readback left a target-sized patch on the main view (480x270 at 1-3 FPS is cheap).
      gl.readRenderTargetPixels(state.target, 0, 0, WIDTH, HEIGHT, state.buffer);
    } catch {
      markFailed(canvas);
      return;
    } finally {
      gl.setRenderTarget(previousTarget);
      if (annotations) annotations.visible = true;
    }
    paint(canvas, state.scratch, state.image, state.buffer, channel.id);
  });
  return null;
}
