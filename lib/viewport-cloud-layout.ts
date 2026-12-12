import * as THREE from "three";

import { clamp, lerp } from "@/lib/math";
import type {
  SampledScene,
  SceneCloudState,
  SceneCameraState,
} from "@/lib/scene-types";

const REFERENCE_VIEWPORT_ASPECT = 1440 / 900;
const MIN_LAYOUT_SCALE = 0.2;
const MOBILE_VIEWPORT_MAX_WIDTH = 640;
const MOBILE_FACE_SCALE = 1.2;
const MOBILE_INTRO_FACE_OFFSET_Y = 0.12;
const MOBILE_OUTRO_FACE_OFFSET_Y = -0.105;

export function isCompactScene(width: number, height: number) {
  return width <= 900 || height <= 660;
}

type ScreenFrame = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
};

export type IntroCopyFrame = {
  left: number;
  right: number;
  top: number;
  bottom: number;
  centered: boolean;
};

export type OutroContactFrame = {
  height: number;
  bottomInset: number;
};

type CloudLayoutResources = {
  bounds: THREE.Box3;
  boundsCenter: THREE.Vector3;
  corner: THREE.Vector3;
  currentFrame: ScreenFrame;
  referenceFrame: ScreenFrame;
  currentFramePoint: THREE.Vector3;
  targetFramePoint: THREE.Vector3;
  targetCenter: THREE.Vector2;
  referenceCamera: THREE.PerspectiveCamera;
  referenceCameraTarget: THREE.Vector3;
  referenceCloud: THREE.Object3D;
  cache: ReturnType<typeof createLayoutCache>;
};

export function createCloudLayoutResources(): CloudLayoutResources {
  return {
    bounds: new THREE.Box3(),
    boundsCenter: new THREE.Vector3(),
    corner: new THREE.Vector3(),
    currentFrame: createScreenFrame(),
    referenceFrame: createScreenFrame(),
    currentFramePoint: new THREE.Vector3(),
    targetFramePoint: new THREE.Vector3(),
    targetCenter: new THREE.Vector2(),
    referenceCamera: new THREE.PerspectiveCamera(),
    referenceCameraTarget: new THREE.Vector3(),
    referenceCloud: new THREE.Object3D(),
    cache: createLayoutCache(),
  };
}

function createLayoutCache() {
  return {
    current: null as SampledScene["current"] | null,
    next: null as SampledScene["next"] | null,
    mix: Number.NaN,
    blend: Number.NaN,
    viewportWidth: 0,
    viewportHeight: 0,
    introCopyFrame: null as IntroCopyFrame | null,
    outroContactFrame: null as OutroContactFrame | null,
    boundsFrom: new THREE.Box3(),
    boundsTo: new THREE.Box3(),
    cloudMatrix: new THREE.Matrix4(),
    cameraMatrix: new THREE.Matrix4(),
    projectionMatrix: new THREE.Matrix4(),
    position: new THREE.Vector3(),
    scale: new THREE.Vector3(),
    layoutScale: 1,
  };
}

export function createPositionBounds(positions: Float32Array) {
  const bounds = new THREE.Box3();

  if (!positions.length) {
    return bounds.setFromCenterAndSize(
      new THREE.Vector3(),
      new THREE.Vector3(0.001, 0.001, 0.001),
    );
  }
  return bounds.setFromArray(positions);
}

type LayoutInput = {
  cloud: THREE.Points;
  camera: THREE.PerspectiveCamera;
  phaseState: SampledScene;
  blend: number;
  boundsFrom: THREE.Box3;
  boundsTo: THREE.Box3;
  viewportWidth: number;
  viewportHeight: number;
  introCopyFrame: IntroCopyFrame | null;
  outroContactFrame: OutroContactFrame | null;
  resources: CloudLayoutResources;
};

function isAbout(key: string) {
  return (
    key === "about-transform" ||
    key === "about-reading" ||
    key === "about-title"
  );
}

export function applyViewportCloudLayout(input: LayoutInput) {
  const {
    cloud,
    phaseState,
    blend,
    viewportWidth,
    viewportHeight,
    introCopyFrame,
    outroContactFrame,
    resources,
  } = input;
  const { cache, targetCenter } = resources;
  const frameWeight = lerp(
    getViewportFrameWeight(phaseState.current.cloud.viewportFrame),
    getViewportFrameWeight(phaseState.next.cloud.viewportFrame),
    blend,
  );

  // Authored fields must not be reframed or their morph and obstacle geometry
  // no longer share the coordinate system used by the project presets.
  if (frameWeight <= 0.001) {
    return 1;
  }

  cloud.updateMatrixWorld();
  if (restoreCachedLayout(input)) return cache.layoutScale;

  let layoutScale = fitReferenceFrame(input, frameWeight);
  const introPhaseWeight = lerp(
    phaseState.current.key === "intro" ? 1 : 0,
    phaseState.next.key === "intro" ? 1 : 0,
    blend,
  );
  const outroPhaseWeight = lerp(
    phaseState.current.key === "contact" ? 1 : 0,
    phaseState.next.key === "contact" ? 1 : 0,
    blend,
  );
  const mobileViewportWeight =
    viewportWidth <= MOBILE_VIEWPORT_MAX_WIDTH ? 1 : 0;
  const compactViewport = isCompactScene(viewportWidth, viewportHeight);
  if (introCopyFrame && introPhaseWeight > 0.001) {
    layoutScale *= fitIntro(
      input,
      introCopyFrame,
      introPhaseWeight,
      compactViewport,
    );
  }
  const mobileFaceWeight =
    mobileViewportWeight *
    clamp(
      (introCopyFrame?.centered ? introPhaseWeight : 0) + outroPhaseWeight,
      0,
      1,
    );

  if (mobileFaceWeight > 0.001) {
    const mobileFaceScale = lerp(1, MOBILE_FACE_SCALE, mobileFaceWeight);

    cloud.scale.multiplyScalar(mobileFaceScale);
    layoutScale *= mobileFaceScale;
    measureCloud(input);
    targetCenter.y +=
      mobileViewportWeight *
      (introPhaseWeight * MOBILE_INTRO_FACE_OFFSET_Y +
        outroPhaseWeight * MOBILE_OUTRO_FACE_OFFSET_Y);
  }
  if (introCopyFrame?.centered && introPhaseWeight > 0.001) {
    layoutScale *= fitPortraitHeight(
      input,
      introCopyFrame.bottom + 18,
      viewportHeight - 84,
      introPhaseWeight,
      "center",
    );
  }
  if (outroContactFrame && outroPhaseWeight > 0.001) {
    layoutScale *= fitPortraitHeight(
      input,
      24,
      viewportHeight -
        outroContactFrame.height -
        outroContactFrame.bottomInset -
        40,
      outroPhaseWeight,
      "preserve",
    );
  }
  if (compactViewport) {
    const aboutWeight = lerp(
      isAbout(phaseState.current.key) ? 1 : 0,
      isAbout(phaseState.next.key) ? 1 : 0,
      blend,
    );
    // Reserve the top of short screens for the particle heading while the
    // reading window below it advances through all three paragraphs.
    targetCenter.y = lerp(targetCenter.y, 0.76, aboutWeight);
  }

  if (introPhaseWeight > 0.001 || outroPhaseWeight > 0.001) measureCloud(input);
  centerCloud(input);
  if (outroContactFrame && outroPhaseWeight > 0.001) measureCloud(input);
  cache.position.copy(cloud.position);
  cache.scale.copy(cloud.scale);
  cache.layoutScale = layoutScale;
  return layoutScale;
}

function restoreCachedLayout(input: LayoutInput) {
  const {
    resources,
    cloud,
    camera,
    phaseState,
    blend,
    boundsFrom,
    boundsTo,
    viewportWidth,
    viewportHeight,
    introCopyFrame,
    outroContactFrame,
  } = input;
  const cache = resources.cache;
  // Scene phases and measured copy/contact frames are immutable snapshots.
  // Pointer tilt is applied after layout, so it need not repeat these bounds
  // projections while the authored scene and viewport stay exactly the same.
  if (
    cache.current === phaseState.current &&
    cache.next === phaseState.next &&
    cache.mix === phaseState.mix &&
    cache.blend === blend &&
    cache.viewportWidth === viewportWidth &&
    cache.viewportHeight === viewportHeight &&
    cache.introCopyFrame === introCopyFrame &&
    cache.outroContactFrame === outroContactFrame &&
    cache.boundsFrom.equals(boundsFrom) &&
    cache.boundsTo.equals(boundsTo) &&
    cache.cloudMatrix.equals(cloud.matrixWorld) &&
    cache.cameraMatrix.equals(camera.matrixWorld) &&
    cache.projectionMatrix.equals(camera.projectionMatrix)
  ) {
    cloud.position.copy(cache.position);
    cloud.scale.copy(cache.scale);
    cloud.updateMatrixWorld();
    return true;
  }

  cache.current = phaseState.current;
  cache.next = phaseState.next;
  cache.mix = phaseState.mix;
  cache.blend = blend;
  cache.viewportWidth = viewportWidth;
  cache.viewportHeight = viewportHeight;
  cache.introCopyFrame = introCopyFrame;
  cache.outroContactFrame = outroContactFrame;
  cache.boundsFrom.copy(boundsFrom);
  cache.boundsTo.copy(boundsTo);
  cache.cloudMatrix.copy(cloud.matrixWorld);
  cache.cameraMatrix.copy(camera.matrixWorld);
  cache.projectionMatrix.copy(camera.projectionMatrix);

  return false;
}

function measureCloud({ resources, cloud, camera }: LayoutInput) {
  cloud.updateMatrixWorld();
  projectBoundsToScreenFrame(
    resources.bounds,
    cloud,
    camera,
    resources.corner,
    resources.currentFrame,
  );
}

function fitReferenceFrame(input: LayoutInput, frameWeight: number) {
  const { resources, phaseState, cloud, blend, boundsFrom, boundsTo } = input;
  const { targetCenter } = resources;
  resources.bounds.min.lerpVectors(boundsFrom.min, boundsTo.min, blend);
  resources.bounds.max.lerpVectors(boundsFrom.max, boundsTo.max, blend);

  configureReferenceCamera(
    resources.referenceCamera,
    phaseState.camera,
    resources.referenceCameraTarget,
  );
  resources.referenceCloud.position.set(...phaseState.cloud.position);
  resources.referenceCloud.rotation.set(...phaseState.cloud.rotation);
  resources.referenceCloud.scale.setScalar(phaseState.cloud.scale);
  resources.referenceCloud.updateMatrixWorld(true);
  projectBoundsToScreenFrame(
    resources.bounds,
    resources.referenceCloud,
    resources.referenceCamera,
    resources.corner,
    resources.referenceFrame,
  );

  measureCloud(input);
  const preservedFrameScale = clamp(
    Math.min(
      resources.referenceFrame.width /
        Math.max(resources.currentFrame.width, 0.0001),
      resources.referenceFrame.height /
        Math.max(resources.currentFrame.height, 0.0001),
    ),
    MIN_LAYOUT_SCALE,
    1,
  );
  const layoutScale = lerp(1, preservedFrameScale, frameWeight);

  cloud.scale.multiplyScalar(layoutScale);
  measureCloud(input);
  targetCenter.x = lerp(
    resources.currentFrame.centerX,
    resources.referenceFrame.centerX,
    frameWeight,
  );
  targetCenter.y = lerp(
    resources.currentFrame.centerY,
    resources.referenceFrame.centerY,
    frameWeight,
  );
  return layoutScale;
}

function fitIntro(
  input: LayoutInput,
  introCopyFrame: IntroCopyFrame,
  introPhaseWeight: number,
  compactViewport: boolean,
) {
  const { resources, cloud, viewportWidth, viewportHeight } = input;
  const { targetCenter } = resources;
  const frameMargin = clamp(viewportWidth * 0.025, 16, 32);
  const copyGap = clamp(viewportWidth * 0.03, 18, 36);
  const safeLeft = introCopyFrame.centered
    ? frameMargin
    : introCopyFrame.right + copyGap;
  const safeRight = viewportWidth - frameMargin;
  const safeTop = introCopyFrame.centered
    ? introCopyFrame.bottom + copyGap
    : frameMargin;
  const safeBottom = viewportHeight - Math.max(frameMargin, 52);
  const safeWidth = Math.max(safeRight - safeLeft, 1);
  const safeHeight = Math.max(safeBottom - safeTop, 1);
  const currentWidth = resources.currentFrame.width * viewportWidth * 0.5;
  const currentHeight = resources.currentFrame.height * viewportHeight * 0.5;
  const needsIntroFrame =
    compactViewport ||
    introCopyFrame.centered ||
    (1 + resources.currentFrame.minX) * viewportWidth * 0.5 < safeLeft;

  if (!needsIntroFrame) return 1;
  const introFitScale = clamp(
    Math.min(1, safeWidth / currentWidth, safeHeight / currentHeight),
    MIN_LAYOUT_SCALE,
    1,
  );
  const weightedIntroScale = lerp(1, introFitScale, introPhaseWeight);
  cloud.scale.multiplyScalar(weightedIntroScale);
  measureCloud(input);
  const safeMinX = (safeLeft / viewportWidth) * 2 - 1;
  const safeMaxX = (safeRight / viewportWidth) * 2 - 1;
  const safeMinY = 1 - (safeBottom / viewportHeight) * 2;
  const safeMaxY = 1 - (safeTop / viewportHeight) * 2;
  const safeCenterX = introCopyFrame.centered
    ? (safeMinX + safeMaxX) * 0.5
    : clamp(
        resources.referenceFrame.centerX,
        safeMinX + resources.currentFrame.width * 0.5,
        safeMaxX - resources.currentFrame.width * 0.5,
      );
  const safeCenterY = introCopyFrame.centered
    ? (safeMinY + safeMaxY) * 0.5
    : clamp(
        resources.referenceFrame.centerY,
        safeMinY + resources.currentFrame.height * 0.5,
        safeMaxY - resources.currentFrame.height * 0.5,
      );
  targetCenter.x = lerp(targetCenter.x, safeCenterX, introPhaseWeight);
  targetCenter.y = lerp(targetCenter.y, safeCenterY, introPhaseWeight);
  return weightedIntroScale;
}

// The intro centers in the space below the text. The outro keeps the authored
// center whenever the portrait fits above the contact links.
function fitPortraitHeight(
  input: LayoutInput,
  top: number,
  bottom: number,
  weight: number,
  alignment: "center" | "preserve",
) {
  const { viewportHeight, resources, cloud } = input;
  const { targetCenter, currentFrame } = resources;
  const currentHeight = currentFrame.height * viewportHeight * 0.5;
  const availableHeight = Math.max(1, bottom - top);
  const fit = lerp(1, Math.min(1, availableHeight / currentHeight), weight);
  cloud.scale.multiplyScalar(fit);
  const halfHeight = currentHeight * fit * 0.5;
  const desiredY =
    alignment === "center"
      ? 1 - (top + bottom) / viewportHeight
      : 1 -
        (clamp(
          (1 - targetCenter.y) * viewportHeight * 0.5,
          top + halfHeight,
          top + availableHeight - halfHeight,
        ) /
          viewportHeight) *
          2;
  targetCenter.y = lerp(targetCenter.y, desiredY, weight);
  return fit;
}

function centerCloud({ resources, camera, cloud }: LayoutInput) {
  const { targetCenter } = resources;
  resources.bounds.getCenter(resources.boundsCenter);
  resources.boundsCenter.applyMatrix4(cloud.matrixWorld).project(camera);
  resources.currentFramePoint
    .set(
      resources.currentFrame.centerX,
      resources.currentFrame.centerY,
      resources.boundsCenter.z,
    )
    .unproject(camera);
  resources.targetFramePoint
    .set(targetCenter.x, targetCenter.y, resources.boundsCenter.z)
    .unproject(camera)
    .sub(resources.currentFramePoint);
  cloud.position.add(resources.targetFramePoint);
  cloud.updateMatrixWorld();
}

function createScreenFrame(): ScreenFrame {
  return {
    minX: 0,
    maxX: 0,
    minY: 0,
    maxY: 0,
    width: 0,
    height: 0,
    centerX: 0,
    centerY: 0,
  };
}

function configureReferenceCamera(
  camera: THREE.PerspectiveCamera,
  state: SceneCameraState,
  target: THREE.Vector3,
) {
  camera.position.set(...state.position);
  target.set(...state.target);
  if (
    camera.fov !== state.fov ||
    camera.aspect !== REFERENCE_VIEWPORT_ASPECT ||
    camera.near !== 0.1 ||
    camera.far !== 100
  ) {
    camera.fov = state.fov;
    camera.aspect = REFERENCE_VIEWPORT_ASPECT;
    camera.near = 0.1;
    camera.far = 100;
    camera.updateProjectionMatrix();
  }
  camera.lookAt(target);
  camera.updateMatrixWorld();
}

function projectBoundsToScreenFrame(
  bounds: THREE.Box3,
  object: THREE.Object3D,
  camera: THREE.PerspectiveCamera,
  corner: THREE.Vector3,
  frame: ScreenFrame,
) {
  frame.minX = Number.POSITIVE_INFINITY;
  frame.maxX = Number.NEGATIVE_INFINITY;
  frame.minY = Number.POSITIVE_INFINITY;
  frame.maxY = Number.NEGATIVE_INFINITY;

  for (let xIndex = 0; xIndex < 2; xIndex += 1) {
    for (let yIndex = 0; yIndex < 2; yIndex += 1) {
      for (let zIndex = 0; zIndex < 2; zIndex += 1) {
        corner
          .set(
            xIndex ? bounds.max.x : bounds.min.x,
            yIndex ? bounds.max.y : bounds.min.y,
            zIndex ? bounds.max.z : bounds.min.z,
          )
          .applyMatrix4(object.matrixWorld)
          .project(camera);
        frame.minX = Math.min(frame.minX, corner.x);
        frame.maxX = Math.max(frame.maxX, corner.x);
        frame.minY = Math.min(frame.minY, corner.y);
        frame.maxY = Math.max(frame.maxY, corner.y);
      }
    }
  }

  frame.width = frame.maxX - frame.minX;
  frame.height = frame.maxY - frame.minY;
  frame.centerX = (frame.minX + frame.maxX) * 0.5;
  frame.centerY = (frame.minY + frame.maxY) * 0.5;
}

function getViewportFrameWeight(
  viewportFrame: SceneCloudState["viewportFrame"],
) {
  return viewportFrame === "preserve" ? 1 : 0;
}
