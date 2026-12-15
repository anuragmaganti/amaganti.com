import * as THREE from "three";

import { particleVisualConfig } from "@/config/visual";
import {
  createParticleState,
  sampleParticlePosition,
} from "@/lib/particle-motion";
import {
  createParticleMaterial,
  type ParticleModel,
  type ParticleRuntime,
} from "@/lib/particle-runtime";

import {
  applyParticleObstacleFlow,
  createParticleObstacleFlowState,
  prepareCpuObstacleFrame,
} from "./obstacle-flow";
import { applyPointerParticleInteraction } from "./pointer-flow";
import { createSpringState } from "./spring";

export function createCpuParticleRuntime(
  { morphTargets, seeds }: ParticleModel,
  { canvas2d, touchPrimary }: { canvas2d: boolean; touchPrimary: boolean },
): ParticleRuntime {
  const sourceCount = morphTargets.face.length / 3;
  // Sample across the entire shape even under a reduced CPU point budget.
  const stride =
    canvas2d || touchPrimary
      ? Math.max(
          1,
          Math.ceil(
            sourceCount / particleVisualConfig.density.maxTouchCpuPoints,
          ),
        )
      : 1;
  const count = Math.ceil(sourceCount / stride);
  const positions = new Float32Array(count * 3);
  const attribute = new THREE.BufferAttribute(positions, 3).setUsage(
    THREE.DynamicDrawUsage,
  );
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", attribute);
  const material = createParticleMaterial();
  const particle = createParticleState();
  const pointer = createSpringState(count);
  const obstacles = createParticleObstacleFlowState(sourceCount, stride);
  let pointerMoving = false;
  let obstaclesMoving = false;

  return {
    backend: canvas2d ? "canvas2d" : "cpu",
    stride,
    cloud: new THREE.Points(geometry, material),
    update(frame) {
      const { obstacleFrame, pointerFrame, delta } = frame;
      const from = frame.sculpture ?? morphTargets[frame.currentTargetId];
      const to = frame.sculpture ?? morphTargets[frame.nextTargetId];
      const updateObstacles =
        obstaclesMoving ||
        obstacleFrame.fields.length > 0 ||
        obstacleFrame.unsettled;
      const updatePointer =
        pointerMoving ||
        pointerFrame.hoverActive ||
        pointerFrame.ripples.length > 0 ||
        pointerFrame.unsettled;
      // The sculpture already includes the complete pose and its own drift.
      // Avoid a second interpolation pass when no external forces are active.
      if (frame.sculpture && !updateObstacles && !updatePointer) {
        if (stride === 1) positions.set(frame.sculpture);
        else {
          for (
            let i = 0, j = 0;
            i < positions.length;
            i += 3, j += 3 * stride
          ) {
            positions[i] = frame.sculpture[j];
            positions[i + 1] = frame.sculpture[j + 1];
            positions[i + 2] = frame.sculpture[j + 2];
          }
        }
        attribute.needsUpdate = true;
        return false;
      }
      if (updateObstacles) {
        prepareCpuObstacleFrame(
          obstacles,
          frame.neighborWeight,
          obstacleFrame.fields,
        );
      }
      pointerMoving = obstaclesMoving = false;
      for (let index = 0; index < count; index++) {
        const source = index * stride;
        sampleParticlePosition(particle, source, from, to, frame, seeds);
        // Every point must advance, including after the first moving point.
        if (
          updatePointer &&
          applyPointerParticleInteraction(
            particle,
            index,
            pointerFrame,
            pointer,
            delta,
          )
        ) {
          pointerMoving = true;
        }
        if (
          updateObstacles &&
          applyParticleObstacleFlow(
            particle,
            index,
            obstacleFrame.fields,
            obstacles,
            delta,
          )
        ) {
          obstaclesMoving = true;
        }
        const offset = index * 3;
        positions[offset] = particle.x;
        positions[offset + 1] = particle.y;
        positions[offset + 2] = particle.z;
      }
      attribute.needsUpdate = true;
      return pointerMoving || obstaclesMoving;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
