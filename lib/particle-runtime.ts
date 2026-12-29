import * as THREE from "three";

import type { MorphFlow } from "@/lib/particle-morph";
import type { ParticleObstacleFrame } from "@/lib/particle-obstacle-field";
import type { PointerParticleInteractionFrame } from "@/lib/pointer-particle-interaction";
import type { PointCloudTargetId } from "@/lib/scene-types";

export type ParticleModel = {
  morphTargets: Record<PointCloudTargetId, Float32Array>;
  seeds: Float32Array;
};

export type ParticleMorph = {
  from: Float32Array;
  to: Float32Array;
  blend: number;
  flow: MorphFlow | null;
};

export type ParticleFrame = ParticleMorph & {
  noise: number;
  intensity: number;
  pulse: number;
  delta: number;
  neighborWeight: number;
  obstacleFrame: ParticleObstacleFrame;
  pointerFrame: PointerParticleInteractionFrame;
  inputsChanging: boolean;
};

export type ParticleRuntime = {
  backend: "cpu" | "gpu" | "canvas2d";
  stride: number;
  cloud: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  /** Return true while simulation momentum needs another render. */
  update(frame: ParticleFrame): boolean;
  dispose(): void;
};

export function createParticleMaterial() {
  return new THREE.PointsMaterial({
    color: 0xffffff,
    size: 0.018,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}
