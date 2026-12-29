import * as THREE from "three";

import { particleVisualConfig } from "@/config/visual";
import { chapterSpan, storyStart, handoff } from "@/config/content-sections";
import type { ContactId, createSculptures } from "@/lib/sculptures/motion";
import { lerp, smoothstep01 } from "@/lib/math";
import { sceneMorph } from "@/lib/particle-morph";
import {
  createParticleObstacleResources,
  resolveParticleObstacleFrame,
} from "@/lib/particle-obstacle-field";
import type { ParticleObstacleSnapshot } from "@/lib/particle-obstacle-store";
import type {
  ParticleModel,
  ParticleMorph,
  ParticleRuntime,
} from "@/lib/particle-runtime";
import { resolveMorphTargetId } from "@/lib/point-cloud-targets";
import {
  createPointerParticleInteractionResources,
  getFaceTrackingWeight,
  resolvePointerParticleInteractionFrame,
  updatePointerState,
} from "@/lib/pointer-particle-interaction";
import {
  updateSceneDiagnostics,
  type SceneDiagnostics,
} from "@/lib/scene-diagnostics";
import { getProjectCardPhaseWeight } from "@/lib/scene-timeline";
import type { PointCloudTargetId, SampledScene } from "@/lib/scene-types";
import {
  applyViewportCloudLayout,
  createCloudLayoutResources,
  createPositionBounds,
  type IntroCopyFrame,
  type OutroContactFrame,
} from "@/lib/viewport-cloud-layout";

export function createPointerInput() {
  return {
    pointerCurrent: new THREE.Vector2(),
    pointerTarget: new THREE.Vector2(),
    pointerPresenceTarget: { current: 0 },
    resources: createPointerParticleInteractionResources(),
  };
}

type SceneFrame = {
  sculptures: ReturnType<typeof createSculptures> | null;
  aboutRange: [number, number];
  contact: ContactId | null;
  camera: THREE.PerspectiveCamera;
  width: number;
  height: number;
  progress: number;
  phase: SampledScene;
  delta: number;
  dark: boolean;
  reducedMotion: boolean;
  obstacles: ParticleObstacleSnapshot;
  intro: IntroCopyFrame | null;
  outro: (OutroContactFrame & { placeBelowFace(bottom: number): void }) | null;
  diagnostics: SceneDiagnostics | null;
};

const { appearance, interaction, quality } = particleVisualConfig;

// Each mounted scene owns its scratch vectors and matrices. Sampling scroll
// progress and switching themes never recreate the geometry or GPU textures.
export function createParticleScene(
  runtime: ParticleRuntime,
  { morphTargets }: ParticleModel,
  pointer: ReturnType<typeof createPointerInput>,
) {
  const { cloud } = runtime;
  cloud.frustumCulled = false;
  const bounds = Object.fromEntries(
    Object.entries(morphTargets).map(([id, positions]) => [
      id,
      createPositionBounds(positions),
    ]),
  ) as Record<PointCloudTargetId, THREE.Box3>;
  const layout = createCloudLayoutResources();
  const obstacleResources = createParticleObstacleResources();
  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane();
  const normal = new THREE.Vector3();
  const center = new THREE.Vector3();
  const cameraTarget = new THREE.Vector3();
  const presence = { current: 0 };
  let elapsed = 0;
  let lastProgress = 0;

  function positionCloud(
    frame: SceneFrame,
    blend: number,
    from: PointCloudTargetId,
    to: PointCloudTargetId,
    storyWeight: number,
  ) {
    const { camera, phase, width, height, intro, outro } = frame;
    camera.position.set(...phase.camera.position);
    camera.lookAt(cameraTarget.set(...phase.camera.target));
    if (Math.abs(camera.fov - phase.camera.fov) > 0.0001) {
      camera.fov = phase.camera.fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    cloud.position.set(...phase.cloud.position);
    cloud.rotation.set(...phase.cloud.rotation);
    cloud.scale.setScalar(phase.cloud.scale);
    let scale = applyViewportCloudLayout({
      cloud,
      camera,
      phaseState: phase,
      blend,
      boundsFrom: bounds[from],
      boundsTo: bounds[to],
      viewportWidth: width,
      viewportHeight: height,
      introCopyFrame: intro,
      resources: layout,
      outroContactFrame: outro,
    });
    if (outro && phase.current.key === "contact") {
      outro.placeBelowFace((1 - layout.currentFrame.minY) * height * 0.5);
    }

    if (storyWeight > 0) {
      // Fit the sculpture to its half of the viewport in camera space.
      const portrait = width <= height;
      const frustum =
        2 * camera.position.z * Math.tan((camera.fov * Math.PI) / 360);
      const size = portrait
        ? Math.min(0.216, (0.405 * width) / height)
        : Math.min(0.355, (0.188 * width) / height);
      const x = portrait ? 0 : (0.225 * width) / height;
      const y = portrait ? 0.234 : 0;
      cloud.position.x = lerp(
        cloud.position.x,
        phase.camera.target[0] + frustum * x,
        storyWeight,
      );
      cloud.position.y = lerp(
        cloud.position.y,
        phase.camera.target[1] + frustum * y,
        storyWeight,
      );
      cloud.scale.setScalar(lerp(cloud.scale.x, frustum * size, storyWeight));
      scale = lerp(scale, Math.max(0.48, frustum * size * 1.18), storyWeight);
    }
    const tracking =
      getFaceTrackingWeight(
        phase.current.cloud.shape,
        phase.next.cloud.shape,
        blend,
      ) * (frame.reducedMotion ? 0.45 : 1);
    cloud.rotation.x +=
      pointer.pointerCurrent.y * 0.08 * tracking * presence.current;
    cloud.rotation.y +=
      pointer.pointerCurrent.x * 0.14 * tracking * presence.current;
    cloud.updateMatrixWorld();

    // The pointer and moving cards must intersect the same transformed plane.
    cloud.getWorldPosition(center);
    normal.copy(camera.position).sub(center).normalize();
    plane.setFromNormalAndCoplanarPoint(normal, center);
    return scale;
  }

  return function advance(frame: SceneFrame) {
    const {
      camera,
      width,
      height,
      progress,
      phase,
      delta,
      dark,
      reducedMotion,
      diagnostics,
    } = frame;
    const { current, next, mix, linearMix } = phase;
    const { pointerCurrent, pointerTarget, pointerPresenceTarget } = pointer;
    const from = resolveMorphTargetId(current.cloud);
    const to = resolveMorphTargetId(next.cloud);
    elapsed += Math.min(delta, 0.05);
    updatePointerState(
      pointerCurrent,
      pointerTarget,
      presence,
      pointerPresenceTarget.current,
      delta,
    );

    const { sculptures, aboutRange } = frame;
    let story: ParticleMorph | null = null;
    let contact: Float32Array | null = null;
    let storyWeight = 0;
    const storyPhase =
      current.key === "about-reading" || current.key === "about-title";
    if (sculptures) {
      const time = reducedMotion ? 0 : elapsed;
      if (storyPhase) {
        const local =
          (progress - aboutRange[0]) / (aboutRange[1] - aboutRange[0]);
        const exit = current.key === "about-title" ? mix : 0;
        storyWeight =
          smoothstep01((local - storyStart) / (chapterSpan * handoff)) *
          (1 - exit);
        if (storyWeight > 0) {
          story = sculptures.story(
            local,
            exit > 0 ? linearMix : 0,
            time,
            reducedMotion,
          );
        }
      }
      if (current.key === "contact") {
        contact = sculptures.contact(
          frame.contact,
          Math.min(delta, 0.05),
          time,
          pointerCurrent.x,
          pointerCurrent.y,
          reducedMotion,
          (progress - current.range[0]) / (current.range[1] - current.range[0]),
        );
      } else sculptures.reset();
    }
    const scale = positionCloud(frame, mix, from, to, storyWeight);
    const projectWeight = getProjectCardPhaseWeight(current.key, next.key, mix);
    cloud.material.size =
      phase.cloud.pointSize *
      scale *
      appearance.pointSizeScale *
      Math.sqrt(runtime.stride);
    cloud.material.opacity =
      phase.cloud.opacity *
      (dark
        ? lerp(1, appearance.darkProjectOpacityMultiplier, projectWeight)
        : 1);

    const obstacleFrame = resolveParticleObstacleFrame({
      obstacleFlow: phase.cloud.obstacleFlow * interaction.cardFlowStrength,
      obstacleSnapshots: frame.obstacles,
      delta,
      perspectiveCamera: camera,
      raycaster,
      interactionPlane: plane,
      cloud,
      resources: obstacleResources,
      viewportWidth: width,
      viewportHeight: height,
    });
    const pointerFrame = resolvePointerParticleInteractionFrame({
      pointerPresence: presence.current,
      pointerCurrent,
      currentShape: current.cloud.shape,
      nextShape: next.cloud.shape,
      blend: mix,
      perspectiveCamera: camera,
      raycaster,
      interactionPlane: plane,
      cloud,
      viewportWidth: width,
      viewportHeight: height,
      hoverStrengthScale:
        interaction.pointerFlowStrength * (1 + storyWeight * 3),
      rippleStrengthScale: interaction.pressureRippleStrength,
      delta,
      resources: pointer.resources,
    });
    if (diagnostics) {
      updateSceneDiagnostics(
        diagnostics,
        phase,
        progress,
        presence.current,
        pointerFrame.ripples.length,
        obstacleFrame.fields,
      );
    }

    const progressChanged = Math.abs(progress - lastProgress) > 0.000001;
    lastProgress = progress;
    const inputsChanging =
      pointerCurrent.distanceToSquared(pointerTarget) > 0.00004 ||
      Math.abs(presence.current - pointerPresenceTarget.current) > 0.00004 ||
      pointerFrame.unsettled ||
      pointerFrame.ripples.length > 0 ||
      obstacleFrame.unsettled;
    const profile = reducedMotion ? quality.reducedMotion : quality.standard;
    // Only the particles use staggered easing. Camera, framing and pointer
    // projection keep the timeline's eased mix, even during a fast reversal.
    const flow =
      !reducedMotion && !story && from !== to && linearMix > 0 && linearMix < 1
        ? sceneMorph(current.cloud.shape, next.cloud.shape)
        : null;
    const moving = runtime.update({
      from: story?.from ?? contact ?? morphTargets[from],
      to: story?.to ?? contact ?? morphTargets[to],
      flow: story ? story.flow : flow,
      blend: story?.blend ?? (flow ? linearMix : mix),
      delta,
      obstacleFrame,
      pointerFrame,
      noise:
        phase.cloud.noise * profile.noiseMultiplier * appearance.noiseScale,
      intensity: phase.cloud.intensity,
      pulse: reducedMotion
        ? 0.24
        : 0.34 + 0.26 * Math.sin(progress * Math.PI * 6 + elapsed * 0.2),
      neighborWeight: reducedMotion ? 0 : projectWeight,
      inputsChanging:
        inputsChanging || (progressChanged && obstacleFrame.fields.length > 0),
    });
    return (
      inputsChanging || moving || ((!!story || !!contact) && !reducedMotion)
    );
  };
}
