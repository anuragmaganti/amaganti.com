import type { ParticleObstacleRuntime } from "@/lib/particle-obstacle-field";
import type { PointCloudShape, SampledScene } from "@/lib/scene-types";

export type SceneDiagnostics = {
  frameCount: number;
  progress: number;
  currentPhaseKey: string;
  nextPhaseKey: string;
  currentShape: PointCloudShape;
  nextShape: PointCloudShape;
  mix: number;
  pointerPresence: number;
  pressureRippleCount: number;
  obstacleFlow: number;
  obstacleIds: string[];
  obstacleStrengths: number[];
};

declare global {
  interface Window {
    __portfolioParticleBackendPreference?: "auto" | "cpu" | "gpu";
    __portfolioSceneDiagnostics?: SceneDiagnostics;
  }
}

export function createSceneDiagnostics(): SceneDiagnostics {
  return {
    frameCount: 0,
    progress: 0,
    currentPhaseKey: "",
    nextPhaseKey: "",
    currentShape: "face",
    nextShape: "face",
    mix: 0,
    pointerPresence: 0,
    pressureRippleCount: 0,
    obstacleFlow: 0,
    obstacleIds: [],
    obstacleStrengths: [],
  };
}

export function exposeSceneDiagnostics(diagnostics: SceneDiagnostics) {
  window.__portfolioSceneDiagnostics = diagnostics;

  return () => {
    if (window.__portfolioSceneDiagnostics === diagnostics) {
      delete window.__portfolioSceneDiagnostics;
    }
  };
}

export function updateSceneDiagnostics(
  diagnostics: SceneDiagnostics,
  phase: SampledScene,
  progress: number,
  pointerPresence: number,
  pressureRippleCount: number,
  obstacleFields: ParticleObstacleRuntime[],
) {
  diagnostics.frameCount += 1;
  diagnostics.progress = progress;
  diagnostics.currentPhaseKey = phase.current.key;
  diagnostics.nextPhaseKey = phase.next.key;
  diagnostics.currentShape = phase.current.cloud.shape;
  diagnostics.nextShape = phase.next.cloud.shape;
  diagnostics.mix = phase.mix;
  diagnostics.pointerPresence = pointerPresence;
  diagnostics.pressureRippleCount = pressureRippleCount;
  diagnostics.obstacleFlow = phase.cloud.obstacleFlow;
  diagnostics.obstacleIds.length = obstacleFields.length;
  diagnostics.obstacleStrengths.length = obstacleFields.length;

  for (let index = 0; index < obstacleFields.length; index += 1) {
    diagnostics.obstacleIds[index] = obstacleFields[index].id;
    diagnostics.obstacleStrengths[index] = obstacleFields[index].strength;
  }
}
