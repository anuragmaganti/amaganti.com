import * as THREE from "three";

import { lerp } from "@/lib/math";
import { ripple as pressureRipple } from "@/lib/particle-parameters";
import type { PointCloudShape } from "@/lib/scene-types";

const POINTER_SMOOTHING = 14;
const POINTER_PRESENCE_SMOOTHING = 10;
const POINTER_FLOW_SMOOTHING = 18;
const POINTER_FLOW_DECAY = 12;
const POINTER_LENS_RADIUS_PX = 68;
const POINTER_MAX_SPEED_RADII = 8;

type PendingPressureRipple = {
  x: number;
  y: number;
};

export type PressureRipple = {
  age: number;
  strength: number;
  unitRadius: number;
  localPoint: THREE.Vector3;
};

export type PointerParticleInteractionFrame = {
  hoverActive: boolean;
  hoverStrength: number;
  hoverRadius: number;
  unsettled: boolean;
  localPoint: THREE.Vector3;
  localRight: THREE.Vector3;
  localUp: THREE.Vector3;
  localNormal: THREE.Vector3;
  flowVelocity: THREE.Vector2;
  ripples: PressureRipple[];
};

export type PointerParticleInteractionResources = {
  rayPoint: THREE.Vector2;
  worldPoint: THREE.Vector3;
  radiusWorldPoint: THREE.Vector3;
  radiusLocalPoint: THREE.Vector3;
  inverseCloudMatrix: THREE.Matrix4;
  previousPointer: THREE.Vector2;
  smoothedFlowVelocity: THREE.Vector2;
  hadHover: boolean;
  pendingRipples: PendingPressureRipple[];
  ripples: PressureRipple[];
  ripplePool: PressureRipple[];
  frame: PointerParticleInteractionFrame;
};

export function createPointerParticleInteractionResources(): PointerParticleInteractionResources {
  const ripples: PressureRipple[] = [];

  return {
    rayPoint: new THREE.Vector2(),
    worldPoint: new THREE.Vector3(),
    radiusWorldPoint: new THREE.Vector3(),
    radiusLocalPoint: new THREE.Vector3(),
    inverseCloudMatrix: new THREE.Matrix4(),
    previousPointer: new THREE.Vector2(),
    smoothedFlowVelocity: new THREE.Vector2(),
    hadHover: false,
    pendingRipples: [],
    ripples,
    ripplePool: [],
    frame: {
      hoverActive: false,
      hoverStrength: 0,
      hoverRadius: 0.001,
      unsettled: false,
      localPoint: new THREE.Vector3(),
      localRight: new THREE.Vector3(1, 0, 0),
      localUp: new THREE.Vector3(0, 1, 0),
      localNormal: new THREE.Vector3(0, 0, 1),
      flowVelocity: new THREE.Vector2(),
      ripples,
    },
  };
}

export function updatePointerState(
  pointerCurrent: THREE.Vector2,
  pointerTarget: THREE.Vector2,
  pointerPresenceCurrent: { current: number },
  pointerPresenceTarget: number,
  delta: number,
) {
  const pointerLerp = 1 - Math.exp(-delta * POINTER_SMOOTHING);
  const pointerPresenceLerp = 1 - Math.exp(-delta * POINTER_PRESENCE_SMOOTHING);

  pointerCurrent.lerp(pointerTarget, pointerLerp);
  pointerPresenceCurrent.current = lerp(
    pointerPresenceCurrent.current,
    pointerPresenceTarget,
    pointerPresenceLerp,
  );
}

export function queuePressureRipple(
  resources: PointerParticleInteractionResources,
  clientX: number,
  clientY: number,
  viewportWidth: number,
  viewportHeight: number,
) {
  resources.pendingRipples.push({
    x: (clientX / Math.max(viewportWidth, 1)) * 2 - 1,
    y: (clientY / Math.max(viewportHeight, 1)) * 2 - 1,
  });

  if (resources.pendingRipples.length > pressureRipple.limit) {
    resources.pendingRipples.shift();
  }
}

export function resolvePointerParticleInteractionFrame({
  pointerPresence,
  pointerCurrent,
  currentShape,
  nextShape,
  blend,
  perspectiveCamera,
  raycaster,
  interactionPlane,
  cloud,
  viewportWidth,
  viewportHeight,
  hoverStrengthScale,
  rippleStrengthScale,
  delta,
  resources,
}: {
  pointerPresence: number;
  pointerCurrent: THREE.Vector2;
  currentShape: PointCloudShape;
  nextShape: PointCloudShape;
  blend: number;
  perspectiveCamera: THREE.PerspectiveCamera;
  raycaster: THREE.Raycaster;
  interactionPlane: THREE.Plane;
  cloud: THREE.Points;
  viewportWidth: number;
  viewportHeight: number;
  hoverStrengthScale: number;
  rippleStrengthScale: number;
  delta: number;
  resources: PointerParticleInteractionResources;
}) {
  const { frame, smoothedFlowVelocity } = resources;
  const flowLerp = 1 - Math.exp(-delta * POINTER_FLOW_SMOOTHING);

  advancePressureRipples(resources, delta);
  updateLocalViewBasis(
    frame,
    perspectiveCamera,
    interactionPlane,
    cloud,
    resources,
  );

  const rippleStrength =
    getPointerRippleWeight(currentShape, nextShape, blend) *
    rippleStrengthScale;
  activatePendingRipples({
    perspectiveCamera,
    raycaster,
    interactionPlane,
    viewportWidth,
    rippleStrength,
    resources,
  });

  frame.hoverActive = false;
  frame.hoverStrength =
    pointerPresence *
    getPointerHoverWeight(currentShape, nextShape, blend) *
    hoverStrengthScale;

  const projected =
    frame.hoverStrength > 0.001 &&
    projectNdcPointToLocal(
      pointerCurrent.x,
      pointerCurrent.y,
      perspectiveCamera,
      raycaster,
      interactionPlane,
      resources.inverseCloudMatrix,
      resources.rayPoint,
      resources.worldPoint,
      frame.localPoint,
    );

  if (projected) {
    frame.hoverRadius = resolveLocalInteractionRadius({
      ndcX: pointerCurrent.x,
      ndcY: pointerCurrent.y,
      localPoint: frame.localPoint,
      perspectiveCamera,
      raycaster,
      interactionPlane,
      viewportWidth,
      resources,
    });

    if (resources.hadHover) {
      const pixelDeltaX =
        (pointerCurrent.x - resources.previousPointer.x) *
        Math.max(viewportWidth, 1) *
        0.5;
      const pixelDeltaY =
        (pointerCurrent.y - resources.previousPointer.y) *
        Math.max(viewportHeight, 1) *
        0.5;
      const localUnitsPerPixel = frame.hoverRadius / POINTER_LENS_RADIUS_PX;
      let targetFlowX =
        (pixelDeltaX * localUnitsPerPixel) / Math.max(delta, 1 / 240);
      let targetFlowY =
        (-pixelDeltaY * localUnitsPerPixel) / Math.max(delta, 1 / 240);
      const targetSpeed = Math.hypot(targetFlowX, targetFlowY);
      const maxSpeed = frame.hoverRadius * POINTER_MAX_SPEED_RADII;

      if (targetSpeed > maxSpeed) {
        const scale = maxSpeed / targetSpeed;
        targetFlowX *= scale;
        targetFlowY *= scale;
      }

      smoothedFlowVelocity.x = lerp(
        smoothedFlowVelocity.x,
        targetFlowX,
        flowLerp,
      );
      smoothedFlowVelocity.y = lerp(
        smoothedFlowVelocity.y,
        targetFlowY,
        flowLerp,
      );
    } else {
      smoothedFlowVelocity.set(0, 0);
    }

    resources.previousPointer.copy(pointerCurrent);
    resources.hadHover = true;
    frame.hoverActive = true;
  } else {
    const decay = Math.exp(-delta * POINTER_FLOW_DECAY);
    smoothedFlowVelocity.multiplyScalar(decay);
    resources.previousPointer.copy(pointerCurrent);
    resources.hadHover = false;
  }

  frame.flowVelocity.copy(smoothedFlowVelocity);
  const velocityEpsilon = Math.max(frame.hoverRadius * 0.01, 0.0001);
  frame.unsettled =
    smoothedFlowVelocity.lengthSq() > velocityEpsilon * velocityEpsilon;

  return frame;
}

export function getFaceTrackingWeight(
  current: PointCloudShape,
  next: PointCloudShape,
  mix: number,
) {
  const currentWeight = current === "face" ? 1 : 0;
  const nextWeight = next === "face" ? 1 : 0;
  return lerp(currentWeight, nextWeight, mix);
}

function activatePendingRipples({
  perspectiveCamera,
  raycaster,
  interactionPlane,
  viewportWidth,
  rippleStrength,
  resources,
}: {
  perspectiveCamera: THREE.PerspectiveCamera;
  raycaster: THREE.Raycaster;
  interactionPlane: THREE.Plane;
  viewportWidth: number;
  rippleStrength: number;
  resources: PointerParticleInteractionResources;
}) {
  while (resources.pendingRipples.length > 0) {
    const pending = resources.pendingRipples.shift();
    if (!pending || rippleStrength <= 0.001) {
      continue;
    }

    const ripple = resources.ripplePool.pop() ?? {
      age: 0,
      strength: 0,
      unitRadius: 0,
      localPoint: new THREE.Vector3(),
    };
    const projected = projectNdcPointToLocal(
      pending.x,
      pending.y,
      perspectiveCamera,
      raycaster,
      interactionPlane,
      resources.inverseCloudMatrix,
      resources.rayPoint,
      resources.worldPoint,
      ripple.localPoint,
    );

    if (!projected) {
      resources.ripplePool.push(ripple);
      continue;
    }

    ripple.age = 0;
    ripple.strength = rippleStrength;
    ripple.unitRadius = resolveLocalInteractionRadius({
      ndcX: pending.x,
      ndcY: pending.y,
      localPoint: ripple.localPoint,
      perspectiveCamera,
      raycaster,
      interactionPlane,
      viewportWidth,
      resources,
    });

    if (resources.ripples.length >= pressureRipple.limit) {
      const retired = resources.ripples.shift();
      if (retired) resources.ripplePool.push(retired);
    }

    resources.ripples.push(ripple);
  }
}

function advancePressureRipples(
  resources: PointerParticleInteractionResources,
  delta: number,
) {
  for (let index = resources.ripples.length - 1; index >= 0; index -= 1) {
    const ripple = resources.ripples[index];
    ripple.age += delta;

    if (ripple.age >= pressureRipple.duration) {
      resources.ripples.splice(index, 1);
      resources.ripplePool.push(ripple);
    }
  }
}

function updateLocalViewBasis(
  frame: PointerParticleInteractionFrame,
  perspectiveCamera: THREE.PerspectiveCamera,
  interactionPlane: THREE.Plane,
  cloud: THREE.Points,
  resources: PointerParticleInteractionResources,
) {
  cloud.updateWorldMatrix(true, false);
  resources.inverseCloudMatrix.copy(cloud.matrixWorld).invert();
  frame.localRight
    .setFromMatrixColumn(perspectiveCamera.matrixWorld, 0)
    .transformDirection(resources.inverseCloudMatrix);
  frame.localUp
    .setFromMatrixColumn(perspectiveCamera.matrixWorld, 1)
    .transformDirection(resources.inverseCloudMatrix);
  frame.localNormal
    .copy(interactionPlane.normal)
    .transformDirection(resources.inverseCloudMatrix);
}

function resolveLocalInteractionRadius({
  ndcX,
  ndcY,
  localPoint,
  perspectiveCamera,
  raycaster,
  interactionPlane,
  viewportWidth,
  resources,
}: {
  ndcX: number;
  ndcY: number;
  localPoint: THREE.Vector3;
  perspectiveCamera: THREE.PerspectiveCamera;
  raycaster: THREE.Raycaster;
  interactionPlane: THREE.Plane;
  viewportWidth: number;
  resources: PointerParticleInteractionResources;
}) {
  const radiusNdcOffset =
    (POINTER_LENS_RADIUS_PX / Math.max(viewportWidth, 1)) * 2;
  const projected = projectNdcPointToLocal(
    ndcX + radiusNdcOffset,
    ndcY,
    perspectiveCamera,
    raycaster,
    interactionPlane,
    resources.inverseCloudMatrix,
    resources.rayPoint,
    resources.radiusWorldPoint,
    resources.radiusLocalPoint,
  );

  return projected
    ? Math.max(localPoint.distanceTo(resources.radiusLocalPoint), 0.001)
    : 0.2;
}

function projectNdcPointToLocal(
  ndcX: number,
  ndcY: number,
  perspectiveCamera: THREE.PerspectiveCamera,
  raycaster: THREE.Raycaster,
  interactionPlane: THREE.Plane,
  inverseCloudMatrix: THREE.Matrix4,
  rayPoint: THREE.Vector2,
  worldPoint: THREE.Vector3,
  localPoint: THREE.Vector3,
) {
  rayPoint.set(ndcX, -ndcY);
  raycaster.setFromCamera(rayPoint, perspectiveCamera);

  if (!raycaster.ray.intersectPlane(interactionPlane, worldPoint)) {
    return false;
  }

  localPoint.copy(worldPoint).applyMatrix4(inverseCloudMatrix);
  return true;
}

function getPointerHoverShapeWeight(shape: PointCloudShape) {
  switch (shape) {
    case "face":
      return 1;
    case "text":
      return 0.16;
    case "project-field":
      return 0.44;
    case "settle":
      return 0.3;
  }
}

function getPointerRippleShapeWeight(shape: PointCloudShape) {
  switch (shape) {
    case "face":
      return 1;
    case "text":
      return 0.36;
    case "project-field":
      return 0.68;
    case "settle":
      return 0.52;
  }
}

function getPointerHoverWeight(
  current: PointCloudShape,
  next: PointCloudShape,
  mix: number,
) {
  return lerp(
    getPointerHoverShapeWeight(current),
    getPointerHoverShapeWeight(next),
    mix,
  );
}

function getPointerRippleWeight(
  current: PointCloudShape,
  next: PointCloudShape,
  mix: number,
) {
  return lerp(
    getPointerRippleShapeWeight(current),
    getPointerRippleShapeWeight(next),
    mix,
  );
}
