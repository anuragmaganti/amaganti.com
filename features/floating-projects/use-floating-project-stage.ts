"use client";

import { useReducedMotion } from "motion/react";
import { type RefObject, useLayoutEffect } from "react";

import {
  floatingProjectCardRoles,
  getFloatingProjectCardScale,
  mapFloatingProjectCards,
  type FloatingProjectCardRole,
  type FloatingProjectLayoutPresetId,
} from "@/features/floating-projects/config";
import { measureProjectLayout } from "@/features/floating-projects/layout";
import { createFloatingProjectFrameRenderer } from "@/features/floating-projects/frame-renderer";
import { attachCardGestures } from "@/features/floating-projects/card-gestures";
import { createFloatingProjectWorld } from "@/features/floating-projects/physics-world";
import {
  registerSceneFrameTask,
  SCENE_FRAME_PRIORITY,
  type SceneFrameTaskController,
} from "@/lib/scene-frame-scheduler";
import { observeViewportProximity } from "@/lib/viewport-proximity";

export function useFloatingProjectStage({
  stageId,
  layoutPreset,
  arenaRef,
}: {
  stageId: string;
  layoutPreset: FloatingProjectLayoutPresetId;
  arenaRef: RefObject<HTMLDivElement | null>;
}) {
  const reducedMotion = Boolean(useReducedMotion());

  useLayoutEffect(() => {
    const arena = arenaRef.current;
    if (!arena) return;

    const elements = readCardElements(arena);
    if (!elements) return;

    const renderer = createFloatingProjectFrameRenderer(
      stageId,
      arena,
      elements,
    );
    arena.dataset.active = "false";
    const world = createFloatingProjectWorld(reducedMotion);
    let frameTask: SceneFrameTaskController | null = null;
    let buildPending = false;
    let isVisible = false;
    let isNearViewport = false;
    let isDestroyed = false;
    const gestures = attachCardGestures(arena, elements, world, requestFrame);

    const buildWorld = () => {
      gestures.cancel();

      const width = arena.clientWidth;
      if (!width) return;
      const cardScale = getFloatingProjectCardScale(window.innerWidth);
      const cardSizes = mapFloatingProjectCards((role) => ({
        width: elements[role].offsetWidth * cardScale,
        height: elements[role].offsetHeight * cardScale,
      }));
      const columns =
        getComputedStyle(arena).getPropertyValue("--project-columns").trim() ===
        "2";
      const layout = measureProjectLayout(width, cardSizes, columns);
      arena.style.minHeight = layout.minimumHeight + "px";
      const height = arena.clientHeight;
      renderer.refreshMeasurements(cardScale);
      world.rebuild({ width, height }, cardSizes, layoutPreset, layout);
    };

    const runFrame = (frame: Parameters<typeof renderer.render>[1]) => {
      if (isDestroyed) return;

      const rebuilding = buildPending;
      if (buildPending) {
        buildPending = false;
        buildWorld();
      }

      if (!world.records.size) return;
      if (isVisible) world.step(frame.timestamp, frame.deltaMs);
      if (rebuilding || isNearViewport || isVisible) {
        renderer.render(world.records, frame);
      }
      frameTask?.setContinuous(
        isVisible && (!reducedMotion || gestures.dragging),
      );
    };

    frameTask = registerSceneFrameTask(runFrame, {
      priority: SCENE_FRAME_PRIORITY.projectPhysics,
      runOnScroll: true,
      runOnResize: true,
    });

    function requestFrame() {
      if (!isNearViewport || isDestroyed) return;

      if (isVisible && !isDestroyed) frameTask?.setContinuous(true);
      frameTask?.request();
    }
    const scheduleBuild = () => {
      buildPending = true;
      frameTask?.request();
    };
    const resizeObserver = new ResizeObserver(scheduleBuild);
    resizeObserver.observe(arena);
    for (const role of floatingProjectCardRoles) {
      resizeObserver.observe(elements[role]);
    }

    const intersectionObserver = new IntersectionObserver(
      ([entry]) => {
        isVisible = entry.isIntersecting && entry.intersectionRatio > 0.01;
        arena.dataset.active = String(isVisible);

        if (isVisible) {
          requestFrame();
        } else {
          gestures.cancel();
          frameTask?.setContinuous(false);
          frameTask?.request();
        }
      },
      { threshold: [0, 0.01, 0.15] },
    );
    intersectionObserver.observe(arena);
    const stopObservingProximity = observeViewportProximity(
      arena,
      (nextIsNearViewport) => {
        isNearViewport = nextIsNearViewport;

        if (isNearViewport) {
          requestFrame();
        } else {
          gestures.cancel();
          frameTask?.setContinuous(false);
          renderer.deactivate();
        }
      },
      { marginViewportRatio: 0.75 },
    );
    scheduleBuild();

    return () => {
      isDestroyed = true;
      delete arena.dataset.active;
      gestures.destroy();
      frameTask?.dispose();
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      stopObservingProximity();
      for (const element of Object.values(elements)) {
        element.style.removeProperty("transform");
        element.style.removeProperty("z-index");
      }
      arena.style.removeProperty("min-height");
      renderer.destroy();
      world.destroy();
    };
  }, [arenaRef, layoutPreset, reducedMotion, stageId]);
}

function readCardElements(arena: HTMLElement) {
  const entries = floatingProjectCardRoles.map(
    (role) =>
      [
        role,
        arena.querySelector<HTMLElement>(`[data-floating-card-role="${role}"]`),
      ] as const,
  );

  if (entries.some(([, element]) => !element)) return null;
  return Object.fromEntries(entries) as Record<
    FloatingProjectCardRole,
    HTMLElement
  >;
}
