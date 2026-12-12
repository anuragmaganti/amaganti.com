import * as THREE from "three";

// React Three Fiber can drive either renderer with the same demand loop.
// Try the actual canvas once, avoiding a second, throwaway WebGL context.
export function createParticleRenderer({ canvas }: { canvas: EventTarget }) {
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error("The portfolio scene needs a canvas element.");
  }
  const options = {
    alpha: true,
    antialias: false,
    depth: false,
    powerPreference: "high-performance",
    stencil: false,
  } as const;
  const context = canvas.getContext(
    "webgl2",
    options,
  ) as WebGL2RenderingContext | null;
  if (context) return new THREE.WebGLRenderer({ canvas, context, ...options });

  return createCanvasRenderer(canvas);
}

// With WebGL disabled, draw the CPU buffer directly. The only drawable in
// this scene is a point cloud, so no sorting, lighting or depth pass is needed.
function createCanvasRenderer(domElement: HTMLCanvasElement) {
  const context = domElement.getContext("2d");
  const clip = new THREE.Matrix4();
  let dpr = 1;
  return {
    domElement,
    setPixelRatio(value: number) {
      dpr = value;
    },
    setSize(width: number, height: number) {
      domElement.width = Math.floor(width * dpr);
      domElement.height = Math.floor(height * dpr);
      domElement.style.width = width + "px";
      domElement.style.height = height + "px";
    },
    render(scene: THREE.Scene, camera: THREE.Camera) {
      if (!context) return;
      const { width, height } = domElement;
      context.clearRect(0, 0, width, height);
      context.fillStyle = "#fff";
      context.globalCompositeOperation = "lighter";
      for (const cloud of scene.children) {
        if (!(cloud instanceof THREE.Points) || !cloud.visible) continue;
        const material = cloud.material as THREE.PointsMaterial;
        const points = cloud.geometry.getAttribute("position").array;
        context.globalAlpha = material.opacity;
        clip
          .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
          .multiply(cloud.matrixWorld);
        const m = clip.elements;
        for (let i = 0; i < points.length; i += 3) {
          const x = points[i],
            y = points[i + 1],
            z = points[i + 2];
          const w = m[3] * x + m[7] * y + m[11] * z + m[15];
          if (w <= 0) continue;
          const u = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w;
          const v = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
          if (Math.abs(u) > 1 || Math.abs(v) > 1) continue;
          const size = Math.max(1, (material.size * height) / (2 * w));
          context.fillRect(
            ((1 + u) * width - size) / 2,
            ((1 - v) * height - size) / 2,
            size,
            size,
          );
        }
      }
    },
  };
}
