import type * as THREE from "three";

import { clamp, lerp, smoothstep01 } from "@/lib/math";
import type { ParticleState } from "@/lib/particle-motion";
import { pointerFlow, ripple } from "@/lib/particle-parameters";
import type { PointerParticleInteractionFrame } from "@/lib/pointer-particle-interaction";

import {
  advanceSpring,
  boundTarget,
  createSpringState,
  hasDisplacement,
  MOTION_EPSILON,
} from "./spring";

const POINTER_FLOW_RADIUS_SQUARED = pointerFlow.radius * pointerFlow.radius;
const POINTER_RETURN_STIFFNESS = 26;
const POINTER_RETURN_DAMPING = 9.5;

export function applyPointerParticleInteraction(
  particle: ParticleState,
  particleIndex: number,
  frame: PointerParticleInteractionFrame,
  flowState: ReturnType<typeof createSpringState>,
  delta: number,
) {
  const offsetIndex = particleIndex * 3;
  const { offsets, target } = flowState;
  const offsetX = offsets[offsetIndex];
  const offsetY = offsets[offsetIndex + 1];
  const offsetZ = offsets[offsetIndex + 2];
  target.x = 0;
  target.y = 0;
  target.z = 0;

  if (frame.hoverActive) {
    const displacedX = particle.x + offsetX;
    const displacedY = particle.y + offsetY;
    const displacedZ = particle.z + offsetZ;
    const deltaX = displacedX - frame.localPoint.x;
    const deltaY = displacedY - frame.localPoint.y;
    const deltaZ = displacedZ - frame.localPoint.z;
    const planeX = dot3(deltaX, deltaY, deltaZ, frame.localRight);
    const planeY = dot3(deltaX, deltaY, deltaZ, frame.localUp);
    const planeDepth = dot3(deltaX, deltaY, deltaZ, frame.localNormal);
    const radius = frame.hoverRadius;
    const normalizedRadiusSquared =
      (planeX * planeX + planeY * planeY) / (radius * radius);

    if (normalizedRadiusSquared < POINTER_FLOW_RADIUS_SQUARED) {
      const normalizedRadius = Math.sqrt(normalizedRadiusSquared);
      const depthWeight = smoothstep01(
        1 - Math.abs(planeDepth) / Math.max(radius * 3.5, 0.001),
      );
      const lensWeight =
        smoothstep01(1 - normalizedRadius / 1.25) * depthWeight;
      const flowInfluence =
        smoothstep01(
          1 - clamp((normalizedRadius - 1) / (pointerFlow.radius - 1), 0, 1),
        ) * depthWeight;
      const flowSpeed = frame.flowVelocity.length();
      const speedWeight = smoothstep01(
        clamp(flowSpeed / Math.max(radius * 5, 0.001), 0, 1),
      );
      let planeTargetX = 0;
      let planeTargetY = 0;

      if (flowInfluence > 0 && speedWeight > 0.0001) {
        const motionX = frame.flowVelocity.x / flowSpeed;
        const motionY = frame.flowVelocity.y / flowSpeed;
        const sideX = -motionY;
        const sideY = motionX;
        const directionLength = Math.max(normalizedRadius, 0.0001);
        const seedDirectionLength = Math.max(
          Math.sqrt(particle.spreadX ** 2 + particle.spreadY ** 2),
          0.0001,
        );
        const radialX =
          normalizedRadius > 0.0001
            ? planeX / radius / directionLength
            : particle.spreadX / seedDirectionLength;
        const radialY =
          normalizedRadius > 0.0001
            ? planeY / radius / directionLength
            : particle.spreadY / seedDirectionLength;
        const directionAlong = radialX * motionX + radialY * motionY;
        const directionSide = radialX * sideX + radialY * sideY;
        const sampleRadius = Math.max(normalizedRadius, 1);
        const inverseRadiusSquared = 1 / (sampleRadius * sampleRadius);
        const directionalViscosity = lerp(
          0.58,
          1,
          smoothstep01((directionAlong + 1) * 0.5),
        );
        const potentialWeight =
          inverseRadiusSquared * flowInfluence * directionalViscosity;
        const flowAlong =
          (directionAlong * directionAlong - directionSide * directionSide) *
          potentialWeight;
        const flowSide =
          2 * directionAlong * directionSide * potentialWeight +
          particle.spreadZ *
            pointerFlow.swirl *
            flowInfluence *
            (1 - Math.abs(directionSide));
        const displacement =
          radius * pointerFlow.displacement * speedWeight * frame.hoverStrength;

        planeTargetX = (motionX * flowAlong + sideX * flowSide) * displacement;
        planeTargetY = (motionY * flowAlong + sideY * flowSide) * displacement;
      }

      const depthTarget =
        -radius * pointerFlow.depth * lensWeight * frame.hoverStrength;
      target.x =
        frame.localRight.x * planeTargetX +
        frame.localUp.x * planeTargetY +
        frame.localNormal.x * depthTarget;
      target.y =
        frame.localRight.y * planeTargetX +
        frame.localUp.y * planeTargetY +
        frame.localNormal.y * depthTarget;
      target.z =
        frame.localRight.z * planeTargetX +
        frame.localUp.z * planeTargetY +
        frame.localNormal.z * depthTarget;
    }
  }

  const maxOffset = Math.max(
    frame.hoverRadius * pointerFlow.maxOffset,
    MOTION_EPSILON,
  );
  const hasHoverInfluence = boundTarget(flowState, maxOffset);
  if (!hasHoverInfluence && !hasDisplacement(flowState, particleIndex)) {
    applyPressureRipples(particle, frame);
    return false;
  }
  const moving = advanceSpring(
    particle,
    particleIndex,
    flowState,
    delta,
    hasHoverInfluence,
    hasHoverInfluence ? pointerFlow.stiffness : POINTER_RETURN_STIFFNESS,
    hasHoverInfluence ? pointerFlow.damping : POINTER_RETURN_DAMPING,
    Math.max(frame.hoverRadius * pointerFlow.maxSpeed, 0.1),
    maxOffset,
  );
  applyPressureRipples(particle, frame);
  return moving;
}

function applyPressureRipples(
  particle: ParticleState,
  frame: PointerParticleInteractionFrame,
) {
  for (const wavefront of frame.ripples) {
    const deltaX = particle.x - wavefront.localPoint.x;
    const deltaY = particle.y - wavefront.localPoint.y;
    const deltaZ = particle.z - wavefront.localPoint.z;
    const planeX = dot3(deltaX, deltaY, deltaZ, frame.localRight);
    const planeY = dot3(deltaX, deltaY, deltaZ, frame.localUp);
    const planeDepth = dot3(deltaX, deltaY, deltaZ, frame.localNormal);
    const waveRadius =
      wavefront.unitRadius *
      (ripple.startRadius + wavefront.age * ripple.speed);
    const bandWidth = wavefront.unitRadius * ripple.bandWidth;
    const outerRadius = waveRadius + bandWidth;
    const innerRadius = Math.max(waveRadius - bandWidth * 1.45, 0);
    const planeDistanceSquared = planeX * planeX + planeY * planeY;

    if (
      planeDistanceSquared > outerRadius * outerRadius ||
      planeDistanceSquared < innerRadius * innerRadius
    ) {
      continue;
    }

    const planeDistance = Math.sqrt(planeDistanceSquared);
    const bandPosition =
      (planeDistance - waveRadius) / Math.max(bandWidth, 0.001);
    const compression = Math.exp(-bandPosition * bandPosition * 4.2);
    const recovery =
      bandPosition < 0
        ? 0.34 * Math.exp(-Math.pow((bandPosition + 0.76) * 2.4, 2))
        : 0;
    const attack = smoothstep01(wavefront.age / 0.055);
    const decay =
      1 -
      smoothstep01(
        (wavefront.age - ripple.duration * 0.55) / (ripple.duration * 0.45),
      );
    const depthWeight = smoothstep01(
      1 - Math.abs(planeDepth) / Math.max(wavefront.unitRadius * 4.25, 0.001),
    );
    const wave =
      (compression - recovery) *
      attack *
      decay *
      depthWeight *
      wavefront.strength;

    if (Math.abs(wave) <= 0.0001) {
      continue;
    }

    const seedLength = Math.max(
      Math.sqrt(particle.spreadX ** 2 + particle.spreadY ** 2),
      0.0001,
    );
    const radialX =
      planeDistance > 0.0001
        ? planeX / planeDistance
        : particle.spreadX / seedLength;
    const radialY =
      planeDistance > 0.0001
        ? planeY / planeDistance
        : particle.spreadY / seedLength;
    const displacement = wavefront.unitRadius * ripple.displacement * wave;
    const depthDisplacement = wavefront.unitRadius * ripple.depth * wave;

    particle.x +=
      frame.localRight.x * radialX * displacement +
      frame.localUp.x * radialY * displacement +
      frame.localNormal.x * depthDisplacement;
    particle.y +=
      frame.localRight.y * radialX * displacement +
      frame.localUp.y * radialY * displacement +
      frame.localNormal.y * depthDisplacement;
    particle.z +=
      frame.localRight.z * radialX * displacement +
      frame.localUp.z * radialY * displacement +
      frame.localNormal.z * depthDisplacement;
  }
}

function dot3(x: number, y: number, z: number, vector: THREE.Vector3) {
  return x * vector.x + y * vector.y + z * vector.z;
}
