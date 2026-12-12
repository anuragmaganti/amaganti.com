import { clamp, lerp, smoothstep01 } from "@/lib/math";
import type { ParticleState } from "@/lib/particle-motion";
import {
  createProjectNeighbors,
  NEIGHBOR_STIFFNESS,
} from "@/lib/particle-neighbors";
import type { ParticleObstacleRuntime } from "@/lib/particle-obstacle-field";
import { cardFlow } from "@/lib/particle-parameters";

import {
  advanceSpring,
  boundTarget,
  createSpringState,
  hasDisplacement,
} from "./spring";

const FLOW_INFLUENCE_RADIUS_SQUARED = cardFlow.radius * cardFlow.radius;

export function createParticleObstacleFlowState(
  sourceCount: number,
  stride = 1,
) {
  const drawCount = Math.ceil(sourceCount / stride);
  return {
    ...createSpringState(drawCount),
    neighbors: createProjectNeighbors(sourceCount, stride),
    previous: new Float32Array(drawCount * 3),
    coupling: 0,
    translations: [] as ReturnType<typeof createFlowBasis>[],
    rotation: createFlowBasis(),
    refillWeight: 0,
  };
}

type ParticleObstacleFlowState = ReturnType<
  typeof createParticleObstacleFlowState
>;

// Read the previous frame on both backends. An in-place spring would
// propagate faster in one direction and change with the iteration order.
export function prepareCpuObstacleFrame(
  state: ParticleObstacleFlowState,
  weight: number,
  fields: ParticleObstacleRuntime[] = [],
) {
  // A translating card has the same flow direction and projected extents at
  // every sample. Only rotation needs the individual particle's coordinates.
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    if (!field.angularVelocity) {
      const basis = (state.translations[i] ??= createFlowBasis());
      writeFlowBasis(field, field.flowVelocity.x, field.flowVelocity.y, basis);
    }
  }
  state.coupling = weight * NEIGHBOR_STIFFNESS;
  if (state.coupling) state.previous.set(state.offsets);
}

function neighborForce(
  state: ParticleObstacleFlowState,
  index: number,
  component: number,
  offset: number,
) {
  const { neighbors, previous } = state;
  const start = index * 4;
  const average =
    (previous[neighbors[start] * 3 + component] +
      previous[neighbors[start + 1] * 3 + component] +
      previous[neighbors[start + 2] * 3 + component] +
      previous[neighbors[start + 3] * 3 + component]) *
    0.25;
  return (average - offset) * state.coupling;
}

export function applyParticleObstacleFlow(
  particle: ParticleState,
  particleIndex: number,
  fields: ParticleObstacleRuntime[],
  flowState: ParticleObstacleFlowState,
  delta: number,
) {
  const offsetIndex = particleIndex * 3;
  const { offsets } = flowState;
  const accumulator = flowState;
  const offsetX = offsets[offsetIndex];
  const offsetY = offsets[offsetIndex + 1];
  const offsetZ = offsets[offsetIndex + 2];
  accumulator.target.x = 0;
  accumulator.target.y = 0;
  accumulator.target.z = 0;
  accumulator.refillWeight = 0;

  // The authored morph target stays immutable. Card pressure only changes the
  // persistent offset and velocity, so the response carries momentum instead
  // of snapping particles onto the obstacle boundary.
  const displacedX = particle.x + offsetX;
  const displacedY = particle.y + offsetY;
  const displacedZ = particle.z + offsetZ;
  let hasFieldInfluence = false;

  for (let i = 0; i < fields.length; i++) {
    hasFieldInfluence =
      accumulateObstacleFlow(
        particle,
        displacedX,
        displacedY,
        displacedZ,
        fields[i],
        flowState.translations[i],
        accumulator,
      ) || hasFieldInfluence;
  }

  if (
    !hasFieldInfluence &&
    !flowState.coupling &&
    !hasDisplacement(flowState, particleIndex)
  ) {
    return false;
  }
  const targetActive = boundTarget(flowState, cardFlow.maxOffset);
  const stiffness = targetActive
    ? cardFlow.stiffness
    : lerp(
        cardFlow.returnStiffness,
        cardFlow.refillStiffness,
        accumulator.refillWeight,
      );
  const damping = targetActive
    ? cardFlow.damping
    : lerp(cardFlow.returnDamping, cardFlow.damping, accumulator.refillWeight);

  if (flowState.coupling) {
    accumulator.target.x +=
      neighborForce(flowState, particleIndex, 0, offsetX) / stiffness;
    accumulator.target.y +=
      neighborForce(flowState, particleIndex, 1, offsetY) / stiffness;
    accumulator.target.z +=
      neighborForce(flowState, particleIndex, 2, offsetZ) / stiffness;
  }

  return advanceSpring(
    particle,
    particleIndex,
    flowState,
    delta,
    hasFieldInfluence,
    stiffness,
    damping,
    cardFlow.maxSpeed,
    cardFlow.maxOffset,
  );
}

function createFlowBasis() {
  return { x: 0, y: 0, alongExtent: 0, sideExtent: 0, displacement: 0 };
}

function writeFlowBasis(
  field: ParticleObstacleRuntime,
  x: number,
  y: number,
  basis: ReturnType<typeof createFlowBasis>,
) {
  const speedSquared = x * x + y * y;
  if (speedSquared <= cardFlow.minSpeed * cardFlow.minSpeed) {
    basis.displacement = 0;
    return basis;
  }
  const speed = Math.sqrt(speedSquared);
  const radius = field.cornerRadius;
  const width = field.halfWidth - radius;
  const height = field.halfHeight - radius;
  const minSize = Math.min(field.halfWidth, field.halfHeight);
  basis.x = x / speed;
  basis.y = y / speed;
  basis.alongExtent =
    Math.abs(basis.x) * width + Math.abs(basis.y) * height + radius;
  basis.sideExtent =
    Math.abs(basis.y) * width + Math.abs(basis.x) * height + radius;
  basis.displacement =
    minSize *
    cardFlow.displacement *
    field.strength *
    Math.sqrt(clamp(speed / Math.max(minSize * 1.2, 0.001), 0, 1));
  return basis;
}

function accumulateObstacleFlow(
  particle: ParticleState,
  particleX: number,
  particleY: number,
  particleZ: number,
  field: ParticleObstacleRuntime,
  translation: ReturnType<typeof createFlowBasis> | undefined,
  accumulator: ParticleObstacleFlowState,
) {
  const deltaX = particleX - field.center.x;
  const deltaY = particleY - field.center.y;
  const deltaZ = particleZ - field.center.z;
  const planeX =
    deltaX * field.rightAxis.x +
    deltaY * field.rightAxis.y +
    deltaZ * field.rightAxis.z;
  const planeY =
    deltaX * field.upAxis.x + deltaY * field.upAxis.y + deltaZ * field.upAxis.z;
  // Card translation and rotation both contribute to the local surface flow.
  // CSS angles increase clockwise, so their local Cartesian rotation is
  // (angularVelocity * y, -angularVelocity * x).
  const basis =
    !field.angularVelocity && translation
      ? translation
      : writeFlowBasis(
          field,
          field.flowVelocity.x + field.angularVelocity * planeY,
          field.flowVelocity.y - field.angularVelocity * planeX,
          accumulator.rotation,
        );
  const {
    x: motionX,
    y: motionY,
    alongExtent,
    sideExtent,
    displacement,
  } = basis;
  const sideX = -motionY;
  const sideY = motionX;
  const hasFlow = displacement > 0;
  let alongCoordinate = 0;
  let sideCoordinate = 0;
  let normalizedAlong = 0;
  let normalizedSide = 0;
  let normalizedRadiusSquared = 0;

  if (hasFlow) {
    alongCoordinate = planeX * motionX + planeY * motionY;
    sideCoordinate = planeX * sideX + planeY * sideY;
    if (
      Math.abs(alongCoordinate) > alongExtent * cardFlow.radius ||
      Math.abs(sideCoordinate) > sideExtent * cardFlow.radius
    ) {
      return false;
    }

    normalizedAlong = alongCoordinate / Math.max(alongExtent, 0.001);
    normalizedSide = sideCoordinate / Math.max(sideExtent, 0.001);
    normalizedRadiusSquared =
      normalizedAlong * normalizedAlong + normalizedSide * normalizedSide;

    // This is the exact zero-influence boundary used by the potential flow.
    // Rejecting here skips rounded-SDF work in the outer rectangle's corners.
    if (normalizedRadiusSquared > FLOW_INFLUENCE_RADIUS_SQUARED) {
      return false;
    }
  } else if (
    Math.abs(planeX) > field.halfWidth ||
    Math.abs(planeY) > field.halfHeight
  ) {
    // With no card motion, only the soft interior pressure can contribute.
    return false;
  }

  const cornerRadius = field.cornerRadius;
  const minHalfSize = Math.min(field.halfWidth, field.halfHeight);
  const innerHalfWidth = field.halfWidth - cornerRadius;
  const innerHalfHeight = field.halfHeight - cornerRadius;
  const signX =
    Math.abs(planeX) > 0.0001
      ? Math.sign(planeX)
      : particle.spreadX >= 0
        ? 1
        : -1;
  const signY =
    Math.abs(planeY) > 0.0001
      ? Math.sign(planeY)
      : particle.spreadY >= 0
        ? 1
        : -1;
  const distanceX = Math.abs(planeX) - innerHalfWidth;
  const distanceY = Math.abs(planeY) - innerHalfHeight;
  const outsideX = Math.max(distanceX, 0);
  const outsideY = Math.max(distanceY, 0);
  const outsideLength = Math.sqrt(outsideX * outsideX + outsideY * outsideY);
  const signedDistance =
    outsideLength + Math.min(Math.max(distanceX, distanceY), 0) - cornerRadius;
  let normalX = 0;
  let normalY = 0;
  let influenced = false;

  if (outsideLength > 0.0001) {
    normalX = (outsideX / outsideLength) * signX;
    normalY = (outsideY / outsideLength) * signY;
  } else if (distanceX > distanceY) {
    normalX = signX;
  } else {
    normalY = signY;
  }

  if (signedDistance < 0) {
    influenced = true;
    const surfaceTangentX = -normalY;
    const surfaceTangentY = normalX;
    const seedVariation = 1 + particle.spreadZ * 2 * cardFlow.pressureVariance;
    const restingPressure =
      -signedDistance * cardFlow.pressure * seedVariation * field.strength;
    const tangentDrift =
      particle.spreadZ * 2 * restingPressure * cardFlow.tangentDrift;

    // A resting card creates a compliant low-density volume, not a rigid
    // contour. Deep particles move more than shallow ones and retain seeded
    // tangential/depth variation, so they never converge on one support line.
    addPlaneVector(
      accumulator,
      field,
      normalX * restingPressure + surfaceTangentX * tangentDrift,
      normalY * restingPressure + surfaceTangentY * tangentDrift,
      particle.spreadZ * restingPressure * cardFlow.depthDrift,
    );
  }

  if (!hasFlow) {
    return influenced;
  }

  const normalizedRadius = Math.sqrt(normalizedRadiusSquared);
  const sampleRadius = Math.max(normalizedRadius, 1);
  const influenceWeight = smoothstep01(
    1 - clamp((sampleRadius - 1) / Math.max(cardFlow.radius - 1, 0.001), 0, 1),
  );

  if (influenceWeight <= 0) {
    return influenced;
  }

  influenced = true;

  const directionLength = Math.max(normalizedRadius, 0.0001);
  const seedDirectionLength = Math.max(
    Math.sqrt(particle.spreadX ** 2 + particle.spreadY ** 2),
    0.0001,
  );
  const directionAlong =
    normalizedRadius > 0.0001
      ? normalizedAlong / directionLength
      : particle.spreadX / seedDirectionLength;
  const directionSide =
    normalizedRadius > 0.0001
      ? normalizedSide / directionLength
      : particle.spreadY / seedDirectionLength;
  const inverseRadiusSquared = 1 / (sampleRadius * sampleRadius);
  const doubleAngleAlong =
    directionAlong * directionAlong - directionSide * directionSide;
  const doubleAngleSide = 2 * directionAlong * directionSide;
  const directionalViscosity = lerp(
    cardFlow.trailingRatio,
    1,
    smoothstep01((directionAlong + 1) * 0.5),
  );
  const potentialWeight =
    inverseRadiusSquared * influenceWeight * directionalViscosity;
  const viscousSwirl =
    particle.spreadZ *
    cardFlow.swirl *
    influenceWeight *
    (1 - clamp(Math.abs(directionSide), 0, 1));
  const flowAlong = doubleAngleAlong * potentialWeight;
  const flowSide = doubleAngleSide * potentialWeight + viscousSwirl;
  // A moving rounded edge pushes outward even near the corners where the
  // elliptical flow alone would slide through the surface.
  const leading = Math.max(0, normalX * motionX + normalY * motionY);
  const edge =
    leading * smoothstep01(1 - Math.abs(signedDistance) / (minHalfSize * 0.38));
  const targetX =
    motionX * flowAlong + sideX * flowSide + normalX * edge * 0.65;
  const targetY =
    motionY * flowAlong + sideY * flowSide + normalY * edge * 0.65;

  const behindDistance = -(alongCoordinate + alongExtent);
  const wakeLength = alongExtent * 0.9 + minHalfSize * 0.72;

  if (behindDistance >= 0 && behindDistance < wakeLength) {
    const longitudinalWeight = 1 - behindDistance / wakeLength;
    const lateralWeight =
      1 -
      clamp(
        (Math.abs(sideCoordinate) - sideExtent * 0.72) /
          Math.max(sideExtent * 0.72, 0.001),
        0,
        1,
      );
    const wakeWeight =
      longitudinalWeight * longitudinalWeight * smoothstep01(lateralWeight);
    // The wake only accelerates each particle's return to its authored field.
    // It does not pull particles toward either the card or its centerline.
    accumulator.refillWeight = Math.max(
      accumulator.refillWeight,
      wakeWeight * field.strength,
    );
  }

  const depthFlow = particle.spreadZ * potentialWeight * cardFlow.depth;

  addPlaneVector(
    accumulator,
    field,
    targetX * displacement,
    targetY * displacement,
    depthFlow * displacement,
  );

  return influenced;
}

function addPlaneVector(
  accumulator: ParticleObstacleFlowState,
  field: ParticleObstacleRuntime,
  planeX: number,
  planeY: number,
  depth: number,
) {
  const x =
    field.rightAxis.x * planeX +
    field.upAxis.x * planeY +
    field.planeNormal.x * depth;
  const y =
    field.rightAxis.y * planeX +
    field.upAxis.y * planeY +
    field.planeNormal.y * depth;
  const z =
    field.rightAxis.z * planeX +
    field.upAxis.z * planeY +
    field.planeNormal.z * depth;

  accumulator.target.x += x;
  accumulator.target.y += y;
  accumulator.target.z += z;
}
