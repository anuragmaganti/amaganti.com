import * as THREE from "three";

import { clamp, lerp } from "@/lib/math";
import {
  createParticleObstacleScreenFrame,
  writeParticleObstacleScreenFrame,
  type ParticleObstacleScreenFrame,
} from "@/lib/particle-obstacle-geometry";
import type {
  ParticleObstacleEntry,
  ParticleObstacleGeometry,
  ParticleObstacleMotion,
  ParticleObstacleSnapshot,
} from "@/lib/particle-obstacle-store";
import { cardFlow } from "@/lib/particle-parameters";

const FIELD_STRENGTH_SMOOTHING = 11;
const FIELD_VELOCITY_SMOOTHING = 26;
const MOTION_DECAY_SECONDS = 0.3;
const MIN_FIELD_STRENGTH = 0.001;

export type ParticleObstacleRuntime = {
  id: string;
  present: boolean;
  geometry: ParticleObstacleGeometry | null;
  motion: ParticleObstacleMotion | null;
  halfWidth: number;
  halfHeight: number;
  cornerRadius: number;
  strength: number;
  targetStrength: number;
  screenFrame: ParticleObstacleScreenFrame;
  center: THREE.Vector3;
  leftMid: THREE.Vector3;
  rightMid: THREE.Vector3;
  topMid: THREE.Vector3;
  bottomMid: THREE.Vector3;
  rightAxis: THREE.Vector3;
  upAxis: THREE.Vector3;
  planeNormal: THREE.Vector3;
  flowVelocity: THREE.Vector2;
  targetFlowVelocity: THREE.Vector2;
  angularVelocity: number;
  targetAngularVelocity: number;
};

export type ParticleObstacleFrame = {
  fields: ParticleObstacleRuntime[];
  unsettled: boolean;
};

type ParticleObstacleResources = {
  runtimes: Map<string, ParticleObstacleRuntime>;
  frame: ParticleObstacleFrame;
  ndcPoint: THREE.Vector2;
  worldPoint: THREE.Vector3;
  inverseCloudMatrix: THREE.Matrix4;
};

export function createParticleObstacleResources(): ParticleObstacleResources {
  return {
    runtimes: new Map(),
    frame: { fields: [], unsettled: false },
    ndcPoint: new THREE.Vector2(),
    worldPoint: new THREE.Vector3(),
    inverseCloudMatrix: new THREE.Matrix4(),
  };
}

export function resolveParticleObstacleFrame({
  obstacleFlow,
  viewportWidth,
  viewportHeight,
  obstacleSnapshots,
  delta,
  perspectiveCamera,
  raycaster,
  interactionPlane,
  cloud,
  resources,
}: {
  obstacleFlow: number;
  viewportWidth: number;
  viewportHeight: number;
  obstacleSnapshots: ParticleObstacleSnapshot;
  delta: number;
  perspectiveCamera: THREE.PerspectiveCamera;
  raycaster: THREE.Raycaster;
  interactionPlane: THREE.Plane;
  cloud: THREE.Points;
  resources: ParticleObstacleResources;
}) {
  const { frame, ndcPoint, runtimes, worldPoint, inverseCloudMatrix } =
    resources;
  const now = performance.now();
  const strengthLerp = 1 - Math.exp(-delta * FIELD_STRENGTH_SMOOTHING);
  const velocityLerp = 1 - Math.exp(-delta * FIELD_VELOCITY_SMOOTHING);

  frame.fields.length = 0;
  frame.unsettled = false;

  for (const runtime of runtimes.values()) {
    runtime.present = false;
    runtime.targetStrength = 0;
  }

  for (const snapshot of obstacleSnapshots) {
    if (!snapshot.active) {
      continue;
    }

    const targetStrength = snapshot.strength * obstacleFlow;
    const runtime = getObstacleRuntime(runtimes, snapshot, targetStrength);

    runtime.present = true;
    runtime.geometry = snapshot.geometry;
    runtime.motion = snapshot.motion;
    runtime.targetStrength = targetStrength;
  }

  // Every card projects five points through the same cloud transform.
  // Refresh its inverse once, including any parent transforms.
  if (runtimes.size) {
    cloud.updateWorldMatrix(true, false);
    inverseCloudMatrix.copy(cloud.matrixWorld).invert();
  }

  for (const [id, runtime] of runtimes) {
    runtime.strength = lerp(
      runtime.strength,
      runtime.targetStrength,
      strengthLerp,
    );

    const projected =
      runtime.geometry &&
      projectObstacleIntoCloud({
        runtime,
        perspectiveCamera,
        raycaster,
        interactionPlane,
        viewportWidth,
        viewportHeight,
        obstacleNdcPoint: ndcPoint,
        worldInteractionPoint: worldPoint,
        inverseCloudMatrix,
      });

    updateRuntimeFlowVelocity(runtime, Boolean(projected), now, velocityLerp);

    const strengthUnsettled =
      Math.abs(runtime.strength - runtime.targetStrength) > 0.00004;
    const velocityUnsettled =
      runtime.flowVelocity.distanceToSquared(runtime.targetFlowVelocity) >
        0.00001 ||
      runtime.flowVelocity.lengthSq() > cardFlow.minSpeed * cardFlow.minSpeed ||
      Math.abs(runtime.angularVelocity - runtime.targetAngularVelocity) >
        0.0001 ||
      Math.abs(runtime.angularVelocity) > 0.0001;

    frame.unsettled ||= strengthUnsettled || velocityUnsettled;

    if (projected && runtime.strength > MIN_FIELD_STRENGTH) {
      frame.fields.push(runtime);
    }

    if (
      !runtime.present &&
      runtime.strength <= MIN_FIELD_STRENGTH &&
      runtime.flowVelocity.lengthSq() <= cardFlow.minSpeed * cardFlow.minSpeed
    ) {
      runtimes.delete(id);
    }
  }

  return frame;
}

function getObstacleRuntime(
  runtimes: Map<string, ParticleObstacleRuntime>,
  snapshot: ParticleObstacleEntry,
  initialStrength: number,
) {
  const existing = runtimes.get(snapshot.id);

  if (existing) {
    return existing;
  }

  const runtime: ParticleObstacleRuntime = {
    id: snapshot.id,
    present: true,
    geometry: snapshot.geometry,
    motion: snapshot.motion,
    halfWidth: 0,
    halfHeight: 0,
    cornerRadius: 0,
    strength: initialStrength,
    targetStrength: initialStrength,
    screenFrame: createParticleObstacleScreenFrame(snapshot.geometry),
    center: new THREE.Vector3(),
    leftMid: new THREE.Vector3(),
    rightMid: new THREE.Vector3(),
    topMid: new THREE.Vector3(),
    bottomMid: new THREE.Vector3(),
    rightAxis: new THREE.Vector3(),
    upAxis: new THREE.Vector3(),
    planeNormal: new THREE.Vector3(),
    flowVelocity: new THREE.Vector2(),
    targetFlowVelocity: new THREE.Vector2(),
    angularVelocity: 0,
    targetAngularVelocity: 0,
  };

  runtimes.set(snapshot.id, runtime);
  return runtime;
}

function updateRuntimeFlowVelocity(
  runtime: ParticleObstacleRuntime,
  projected: boolean,
  now: number,
  velocityLerp: number,
) {
  const geometry = runtime.geometry;
  const motion = runtime.motion;

  if (!projected || !geometry || !motion) {
    runtime.targetFlowVelocity.set(0, 0);
    runtime.flowVelocity.lerp(runtime.targetFlowVelocity, velocityLerp);
    runtime.targetAngularVelocity = 0;
    runtime.angularVelocity = lerp(
      runtime.angularVelocity,
      runtime.targetAngularVelocity,
      velocityLerp,
    );
    return;
  }

  const motionAge = Math.max((now - motion.sampledAt) / 1000, 0);
  const motionDecay = Math.exp(-motionAge / MOTION_DECAY_SECONDS);
  const localUnitsPerPixelX =
    (runtime.halfWidth * 2) / Math.max(geometry.width, 1);
  const localUnitsPerPixelY =
    (runtime.halfHeight * 2) / Math.max(geometry.height, 1);
  const cosine = Math.cos(geometry.angle);
  const sine = Math.sin(geometry.angle);
  const localVelocityX = motion.velocityX * cosine + motion.velocityY * sine;
  const localVelocityY = motion.velocityX * sine - motion.velocityY * cosine;

  runtime.targetFlowVelocity.set(
    localVelocityX * localUnitsPerPixelX * motionDecay,
    localVelocityY * localUnitsPerPixelY * motionDecay,
  );
  runtime.flowVelocity.lerp(runtime.targetFlowVelocity, velocityLerp);
  runtime.targetAngularVelocity = motion.angularVelocity * motionDecay;
  runtime.angularVelocity = lerp(
    runtime.angularVelocity,
    runtime.targetAngularVelocity,
    velocityLerp,
  );
}

const PROJECTION_POINTS = [
  "center",
  "leftMid",
  "rightMid",
  "topMid",
  "bottomMid",
] as const;

function projectObstacleIntoCloud({
  runtime,
  perspectiveCamera,
  raycaster,
  interactionPlane,
  viewportWidth,
  viewportHeight,
  obstacleNdcPoint,
  worldInteractionPoint,
  inverseCloudMatrix,
}: {
  runtime: ParticleObstacleRuntime;
  perspectiveCamera: THREE.PerspectiveCamera;
  raycaster: THREE.Raycaster;
  interactionPlane: THREE.Plane;
  viewportWidth: number;
  viewportHeight: number;
  obstacleNdcPoint: THREE.Vector2;
  worldInteractionPoint: THREE.Vector3;
  inverseCloudMatrix: THREE.Matrix4;
}) {
  const geometry = runtime.geometry;

  if (!geometry) {
    return false;
  }

  const screenFrame = writeParticleObstacleScreenFrame(
    geometry,
    runtime.screenFrame,
  );
  const width = Math.max(viewportWidth, 1);
  const height = Math.max(viewportHeight, 1);
  for (const key of PROJECTION_POINTS) {
    const point = screenFrame[key];
    obstacleNdcPoint.set((point.x / width) * 2 - 1, 1 - (point.y / height) * 2);
    raycaster.setFromCamera(obstacleNdcPoint, perspectiveCamera);
    if (
      !raycaster.ray.intersectPlane(interactionPlane, worldInteractionPoint)
    ) {
      return false;
    }
    runtime[key].copy(worldInteractionPoint).applyMatrix4(inverseCloudMatrix);
  }
  runtime.rightAxis.copy(runtime.rightMid).sub(runtime.leftMid);
  runtime.upAxis.copy(runtime.topMid).sub(runtime.bottomMid);
  runtime.halfWidth = runtime.rightAxis.length() * 0.5;
  runtime.halfHeight = runtime.upAxis.length() * 0.5;

  if (runtime.halfWidth <= 0.001 || runtime.halfHeight <= 0.001) {
    return false;
  }

  runtime.rightAxis.normalize();
  runtime.upAxis.normalize();
  runtime.planeNormal
    .crossVectors(runtime.rightAxis, runtime.upAxis)
    .normalize();
  runtime.upAxis
    .crossVectors(runtime.planeNormal, runtime.rightAxis)
    .normalize();

  const localRadiusX =
    (geometry.cornerRadius / Math.max(geometry.width, 1)) *
    runtime.halfWidth *
    2;
  const localRadiusY =
    (geometry.cornerRadius / Math.max(geometry.height, 1)) *
    runtime.halfHeight *
    2;
  runtime.cornerRadius = clamp(
    Math.min(localRadiusX, localRadiusY),
    0,
    Math.min(runtime.halfWidth, runtime.halfHeight) * 0.92,
  );

  return true;
}
