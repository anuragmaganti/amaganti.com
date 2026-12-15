"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import type { MotionValue } from "motion";
import { useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";

import { instrumentSans } from "@/app/fonts";
import { particleTextTargets, particleVisualConfig } from "@/config/visual";
import { useIntroCopyFrame } from "@/hooks/use-intro-copy-frame";
import { TOUCH_PRIMARY_QUERY, useMediaQuery } from "@/hooks/use-media-query";
import { useOutroContactFrame } from "@/hooks/use-outro-contact-frame";
import { usePointerParticleEvents } from "@/hooks/use-pointer-particle-events";
import {
  useIsDarkTheme,
  useScenePixelRatio,
} from "@/hooks/use-scene-environment";
import { useTypographyVersion } from "@/hooks/use-typography-version";
import { createCpuParticleRuntime } from "@/lib/cpu-particles/runtime";
import { createGpuParticleRuntime } from "@/lib/gpu-particles/runtime";
import { createParticleSeeds } from "@/lib/particle-motion";
import {
  getParticleObstacleSnapshot,
  subscribeParticleObstacle,
} from "@/lib/particle-obstacle-store";
import { createParticleRenderer } from "@/lib/particle-renderer";
import { createParticleScene, createPointerInput } from "@/lib/particle-scene";
import { generateFallbackFacePoints } from "@/lib/point-cloud-asset";
import { createMorphTargets } from "@/lib/point-cloud-targets";
import {
  createSceneDiagnostics,
  exposeSceneDiagnostics,
} from "@/lib/scene-diagnostics";
import { registerSceneFrameTask } from "@/lib/scene-frame-scheduler";
import { createResolutionController } from "@/lib/scene-resolution";
import {
  createStoryScenePhases,
  createSampledScene,
  sampleSceneProgress,
} from "@/lib/scene-timeline";
import type { ContactId, createSculptures } from "@/lib/sculptures/motion";
import type { SceneTimeline } from "@/lib/scene-types";

type SceneCanvasProps = {
  positions: Float32Array | null;
  progress: MotionValue<number>;
  timeline: SceneTimeline;
};

const textTargets = Object.values(particleTextTargets).map((target) => ({
  ...target,
  fontFamily: instrumentSans.style.fontFamily,
}));
const fontDescriptors = Array.from(
  new Set(
    textTargets.map(
      (target) => `${target.fontWeight} 220px ${target.fontFamily}`,
    ),
  ),
);

export function SceneCanvas(props: SceneCanvasProps) {
  const maxDpr = useScenePixelRatio();
  return (
    <Canvas
      dpr={maxDpr}
      camera={{ position: [0, 0, 4.9], fov: 30 }}
      frameloop="demand"
      resize={{ scroll: false, debounce: { resize: 0, scroll: 0 } }}
      gl={createParticleRenderer}
    >
      <PointCloud {...props} maxDpr={maxDpr} />
    </Canvas>
  );
}

function PointCloud({
  positions,
  progress,
  timeline,
  maxDpr,
}: SceneCanvasProps & { maxDpr: number }) {
  const invalidate = useThree((state) => state.invalidate);
  const renderer = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const dark = useIsDarkTheme();
  const reducedMotion = Boolean(useReducedMotion());
  const touchPrimary = useMediaQuery(TOUCH_PRIMARY_QUERY);
  const basePositions = useMemo(
    () =>
      positions ??
      generateFallbackFacePoints(particleVisualConfig.density.maxPoints),
    [positions],
  );
  const typographyVersion = useTypographyVersion(fontDescriptors);
  const pointer = useMemo(() => createPointerInput(), []);
  const intro = useIntroCopyFrame(invalidate);
  const outro = useOutroContactFrame(invalidate);
  const resolution = useMemo(
    () => createResolutionController(maxDpr),
    [maxDpr],
  );
  const diagnostics = useMemo(
    () =>
      process.env.NODE_ENV === "production" ? null : createSceneDiagnostics(),
    [],
  );
  const sculptures = useRef<ReturnType<typeof createSculptures> | null>(null);
  // Prepare one nearby shape at a time. Skip work entirely during the
  // project-card simulation, even when a visitor jumps past the story.
  useEffect(() => {
    let warmRegion: "story" | "contact" | null = null;
    let timer = 0;
    function schedule() {
      timer = 0;
      if (warmRegion && sculptures.current?.warm(warmRegion === "contact")) {
        timer = window.setTimeout(schedule, 100);
      }
    }
    const update = (value: number) => {
      const region =
        value < timeline.sectionRanges["projects-stage"][0]
          ? "story"
          : value >= timeline.sectionRanges["media-shelves-stage"][0]
            ? "contact"
            : null;
      if (region === warmRegion) return;
      warmRegion = region;
      clearTimeout(timer);
      if (region) timer = window.setTimeout(schedule, 120);
    };
    const off = progress.on("change", update);
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [progress, timeline]);
  const contact = useRef<ContactId | null>(null);
  useEffect(() => {
    const select = (event: Event) => {
      contact.current = (event as CustomEvent<ContactId | null>).detail;
      invalidate();
    };
    window.addEventListener("portfolio-contact", select);
    return () => window.removeEventListener("portfolio-contact", select);
  }, [invalidate]);
  const advance = useRef<ReturnType<typeof createParticleScene> | null>(null);
  const sample = useMemo(() => {
    const { phases } = timeline;
    const story = createStoryScenePhases(phases);
    const current = createSampledScene(phases);
    const index = { current: 0 };
    return (value: number) => sampleSceneProgress(value, story, index, current);
  }, [timeline]);

  usePointerParticleEvents({ ...pointer, reducedMotion, invalidate });

  // Allocate graphics resources only after React commits the scene. A render
  // interrupted by loading the font or face asset must not leak GPU textures.
  useLayoutEffect(() => {
    const profile = reducedMotion
      ? particleVisualConfig.quality.reducedMotion
      : particleVisualConfig.quality.standard;
    const model = {
      morphTargets: createMorphTargets(basePositions, {
        textTargets,
        haloDensityMultiplier: profile.textHaloMultiplier,
      }),
      seeds: createParticleSeeds(basePositions.length / 3),
    };
    const preference = window.__portfolioParticleBackendPreference ?? "auto";
    const canvas2d = !(renderer instanceof THREE.WebGLRenderer);
    const gpu =
      canvas2d || preference === "cpu"
        ? null
        : createGpuParticleRuntime(renderer, model, preference === "gpu");
    const runtime =
      gpu ?? createCpuParticleRuntime(model, { canvas2d, touchPrimary });
    const canvas = renderer.domElement;
    advance.current = createParticleScene(runtime, model, pointer);
    let disposed = false;
    // Begin loading on the first scroll, while the scan is still on screen.
    // A restored scroll position needs the same assets immediately.
    const load = () => {
      window.removeEventListener("scroll", load);
      void import("@/lib/sculptures/motion")
        .then(({ createSculptures }) => {
          if (disposed) return;
          const shapes = createSculptures(model);
          sculptures.current = shapes;

          invalidate();
        })
        .catch((error) => {
          if (!disposed) console.warn("Sculptures unavailable", error);
        });
    };
    if (window.scrollY > 0 || progress.get() > 0) load();
    else window.addEventListener("scroll", load, { passive: true });
    scene.add(runtime.cloud);
    canvas.setAttribute("data-particle-backend", runtime.backend);
    canvas.setAttribute(
      "data-particle-count",
      String(runtime.cloud.geometry.getAttribute("position").count),
    );
    invalidate();
    return () => {
      window.removeEventListener("scroll", load);
      disposed = true;

      sculptures.current = null;
      advance.current = null;
      canvas.removeAttribute("data-particle-backend");
      canvas.removeAttribute("data-particle-count");
      scene.remove(runtime.cloud);
      runtime.dispose();
    };
  }, [
    basePositions,
    progress,
    invalidate,
    pointer,
    reducedMotion,
    renderer,
    scene,
    touchPrimary,
    typographyVersion,
  ]);

  useEffect(
    () => progress.on("change", () => invalidate()),
    [progress, invalidate],
  );
  useEffect(() => {
    invalidate();
  }, [invalidate, dark, timeline, maxDpr]);
  useEffect(
    () => (diagnostics ? exposeSceneDiagnostics(diagnostics) : undefined),
    [diagnostics],
  );
  useEffect(() => {
    const task = registerSceneFrameTask(() => invalidate(), {
      phase: "preRender",
    });
    const unsubscribe = subscribeParticleObstacle(task.request);
    return () => {
      unsubscribe();
      task.dispose();
    };
  }, [invalidate]);

  useFrame(({ camera, size, setDpr, viewport }, delta) => {
    if (!advance.current || !(camera instanceof THREE.PerspectiveCamera)) {
      return;
    }
    const dpr = resolution.sample(delta);
    if (dpr !== viewport.dpr) setDpr(dpr);
    const value = progress.get();
    const { width, height } = size;
    const moving = advance.current({
      camera,
      width,
      height,
      delta,
      progress: value,
      dark,
      reducedMotion,
      phase: sample(value),
      sculptures: sculptures.current,
      contact: contact.current,
      aboutRange: timeline.sectionRanges["about-stage"],
      intro: intro.current,
      outro: outro.current,
      obstacles: getParticleObstacleSnapshot(),
      diagnostics,
    });
    if (moving) invalidate();
  });
  return null;
}
