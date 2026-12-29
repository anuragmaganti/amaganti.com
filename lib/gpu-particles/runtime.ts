import * as THREE from "three";
import { GPUComputationRenderer } from "three/addons/misc/GPUComputationRenderer.js";

import {
  MAX_GPU_PARTICLE_OBSTACLES,
  PARTICLE_OFFSET_SHADER,
  PARTICLE_VELOCITY_SHADER,
  PARTICLE_VERTEX_DECLARATIONS,
  PARTICLE_VERTEX_POSITION,
} from "@/lib/gpu-particles/shaders";
import {
  createGpuParticleGeometry,
  createParticleTextureSet,
  type ParticleTextureSet,
} from "@/lib/gpu-particles/textures";
import { NEIGHBOR_STIFFNESS } from "@/lib/particle-neighbors";
import type {
  ParticleObstacleFrame,
  ParticleObstacleRuntime,
} from "@/lib/particle-obstacle-field";
import { cardFlow, pointerFlow, ripple } from "@/lib/particle-parameters";
import {
  createParticleMaterial,
  type ParticleFrame,
  type ParticleModel,
  type ParticleRuntime,
} from "@/lib/particle-runtime";
import type { PointerParticleInteractionFrame } from "@/lib/pointer-particle-interaction";

type ParticleUniforms = ReturnType<typeof createParticleUniforms>;

export function createGpuParticleRuntime(
  renderer: THREE.WebGLRenderer,
  { morphTargets, seeds }: ParticleModel,
  allowSoftwareRenderer: boolean,
): ParticleRuntime | null {
  const basePositions = morphTargets.face;
  const gl = renderer.getContext();
  if (
    renderer.capabilities.maxVertexTextures <= 0 ||
    !gl.getExtension("EXT_color_buffer_float") ||
    (!allowSoftwareRenderer && isSoftwareRenderer(gl))
  ) {
    return null;
  }

  const pointCount = Math.floor(basePositions.length / 3);
  const textureSet = createParticleTextureSet({
    morphTargets,
    seeds,
    pointCount,
  });
  const gpuCompute = new GPUComputationRenderer(
    textureSet.size,
    textureSet.size,
    renderer,
  );
  const initialOffset = gpuCompute.createTexture();
  const initialVelocity = gpuCompute.createTexture();
  (initialOffset.image.data as Float32Array).fill(0);
  (initialVelocity.image.data as Float32Array).fill(0);

  const offsetVariable = gpuCompute.addVariable(
    "textureParticleOffset",
    PARTICLE_OFFSET_SHADER,
    initialOffset,
  );
  const velocityVariable = gpuCompute.addVariable(
    "textureParticleVelocity",
    PARTICLE_VELOCITY_SHADER,
    initialVelocity,
  );
  gpuCompute.setVariableDependencies(offsetVariable, [
    offsetVariable,
    velocityVariable,
  ]);
  gpuCompute.setVariableDependencies(velocityVariable, [
    offsetVariable,
    velocityVariable,
  ]);

  const uniforms = createParticleUniforms(textureSet);
  Object.assign(offsetVariable.material.uniforms, {
    uParticleSeeds: uniforms.simulation.uParticleSeeds,
    uDelta: uniforms.simulation.uDelta,
    uMaxOffset: uniforms.simulation.uMaxOffset,
  });
  Object.assign(velocityVariable.material.uniforms, uniforms.simulation);

  const initError = gpuCompute.init();
  if (initError) {
    offsetVariable.material.dispose();
    velocityVariable.material.dispose();
    gpuCompute.dispose();
    textureSet.dispose();
    return null;
  }

  uniforms.draw.uParticleOffset.value =
    gpuCompute.getCurrentRenderTarget(offsetVariable).texture;
  const geometry = createGpuParticleGeometry(basePositions, textureSet.size);
  const material = createGpuParticleMaterial(uniforms);
  const selectedObstacles: ParticleObstacleRuntime[] = [];
  // Submit the two compute programs before the first pointer/scroll forces.
  // Match the floating-point target so Three reuses the same program keys.
  const previousTarget = renderer.getRenderTarget();
  renderer.setRenderTarget(gpuCompute.getCurrentRenderTarget(offsetVariable));
  try {
    renderer.compile(
      new THREE.Mesh(geometry, [
        offsetVariable.material,
        velocityVariable.material,
      ]),
      new THREE.OrthographicCamera(),
    );
  } finally {
    renderer.setRenderTarget(previousTarget);
  }
  // The compute passes can resume during a later scroll without forcing the
  // renderer to stay awake for the full decay period.
  let computeRemaining = 0;
  let redrawRemaining = 0;

  return {
    backend: "gpu",
    stride: 1,
    cloud: new THREE.Points(geometry, material),
    update(frame) {
      updateFrameUniforms(uniforms, textureSet, frame, selectedObstacles);
      // Morphing and ripples use only the draw shader. Stop the two extra
      // render passes once all previous impulses have had time to decay.
      if (
        frame.obstacleFrame.fields.length ||
        (frame.pointerFrame.hoverActive &&
          frame.pointerFrame.hoverStrength > 0.001)
      ) {
        computeRemaining = 2.5;
      }
      if (computeRemaining > 0) {
        computeRemaining -= uniforms.simulation.uDelta.value;
        gpuCompute.compute();
        uniforms.draw.uParticleOffset.value =
          gpuCompute.getCurrentRenderTarget(offsetVariable).texture;
      }
      redrawRemaining = frame.inputsChanging
        ? 1.4
        : Math.max(0, redrawRemaining - frame.delta);
      return redrawRemaining > 0;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      offsetVariable.material.dispose();
      velocityVariable.material.dispose();
      gpuCompute.dispose();
      textureSet.dispose();
    },
  };
}

function createParticleUniforms(textureSet: ParticleTextureSet) {
  const fallbackTarget = textureSet.seeds;

  const simulation = {
    uNeighbors: new THREE.Uniform(textureSet.neighbors),
    uNeighborStiffness: new THREE.Uniform(0),
    uParticleSeeds: new THREE.Uniform<THREE.Texture>(textureSet.seeds),
    uShapeFrom: new THREE.Uniform<THREE.Texture>(fallbackTarget),
    uShapeTo: new THREE.Uniform<THREE.Texture>(fallbackTarget),
    uBlend: new THREE.Uniform(0),
    uMorph: new THREE.Uniform(new THREE.Vector4(0, 0, 0, 0)),
    uSweep: new THREE.Uniform(new THREE.Vector4()),
    uNoiseAmount: new THREE.Uniform(0),
    uIntensity: new THREE.Uniform(1),
    uPulse: new THREE.Uniform(0),
    uDelta: new THREE.Uniform(0),
    uMaxOffset: new THREE.Uniform<number>(cardFlow.maxOffset),
    uObstacleCount: new THREE.Uniform(0),
    uObstacleCenters: new THREE.Uniform(
      createVector3Array(MAX_GPU_PARTICLE_OBSTACLES),
    ),
    uObstacleRightAxes: new THREE.Uniform(
      createVector3Array(MAX_GPU_PARTICLE_OBSTACLES),
    ),
    uObstacleUpAxes: new THREE.Uniform(
      createVector3Array(MAX_GPU_PARTICLE_OBSTACLES),
    ),
    uObstacleNormals: new THREE.Uniform(
      createVector3Array(MAX_GPU_PARTICLE_OBSTACLES),
    ),
    uObstacleHalfSizes: new THREE.Uniform(
      createVector2Array(MAX_GPU_PARTICLE_OBSTACLES),
    ),
    uObstacleCornerRadii: new THREE.Uniform(
      new Float32Array(MAX_GPU_PARTICLE_OBSTACLES),
    ),
    uObstacleStrengths: new THREE.Uniform(
      new Float32Array(MAX_GPU_PARTICLE_OBSTACLES),
    ),
    uObstacleFlowVelocities: new THREE.Uniform(
      createVector2Array(MAX_GPU_PARTICLE_OBSTACLES),
    ),
    uObstacleAngularVelocities: new THREE.Uniform(
      new Float32Array(MAX_GPU_PARTICLE_OBSTACLES),
    ),
    uPointerActive: new THREE.Uniform(0),
    uPointerStrength: new THREE.Uniform(0),
    uPointerRadius: new THREE.Uniform(0.001),
    uPointerPoint: new THREE.Uniform(new THREE.Vector3()),
    uPointerRight: new THREE.Uniform(new THREE.Vector3(1, 0, 0)),
    uPointerUp: new THREE.Uniform(new THREE.Vector3(0, 1, 0)),
    uPointerNormal: new THREE.Uniform(new THREE.Vector3(0, 0, 1)),
    uPointerFlowVelocity: new THREE.Uniform(new THREE.Vector2()),
  };

  const draw = {
    uParticleOffset: new THREE.Uniform<THREE.Texture>(textureSet.seeds),
    uParticleSeeds: simulation.uParticleSeeds,
    uShapeFrom: simulation.uShapeFrom,
    uShapeTo: simulation.uShapeTo,
    uBlend: simulation.uBlend,
    uMorph: simulation.uMorph,
    uSweep: simulation.uSweep,
    uNoiseAmount: simulation.uNoiseAmount,
    uIntensity: simulation.uIntensity,
    uPulse: simulation.uPulse,
    uPointerRight: simulation.uPointerRight,
    uPointerUp: simulation.uPointerUp,
    uPointerNormal: simulation.uPointerNormal,
    uRippleCount: new THREE.Uniform(0),
    uRipplePoints: new THREE.Uniform(createVector3Array(ripple.limit)),
    uRippleData: new THREE.Uniform(createVector3Array(ripple.limit)),
  };
  return { simulation, draw };
}

function createGpuParticleMaterial(uniforms: ParticleUniforms) {
  const material = createParticleMaterial();

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms.draw);
    shader.vertexShader = `${PARTICLE_VERTEX_DECLARATIONS}\n${shader.vertexShader}`;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      PARTICLE_VERTEX_POSITION,
    );
  };
  material.customProgramCacheKey = () => "gpu-particle-points-v1";
  return material;
}

function updateFrameUniforms(
  { simulation: uniforms, draw }: ParticleUniforms,
  textureSet: ParticleTextureSet,
  frame: ParticleFrame,
  selectedObstacles: ParticleObstacleRuntime[],
) {
  const from = textureSet.textureFor(frame.from, 0);
  uniforms.uShapeFrom.value = from;
  uniforms.uShapeTo.value =
    frame.from === frame.to ? from : textureSet.textureFor(frame.to, 1);
  uniforms.uBlend.value = frame.blend;
  if (frame.flow) {
    const { turn, gather, direction, stagger, sweep } = frame.flow;
    uniforms.uMorph.value.set(turn, gather, direction, stagger);
    uniforms.uSweep.value.fromArray(sweep);
  } else {
    uniforms.uMorph.value.w = 0;
  }
  uniforms.uNoiseAmount.value = frame.noise;
  uniforms.uIntensity.value = frame.intensity;
  uniforms.uPulse.value = frame.pulse;
  uniforms.uDelta.value = Math.min(frame.delta, 1 / 30);
  uniforms.uNeighborStiffness.value = frame.neighborWeight * NEIGHBOR_STIFFNESS;
  uniforms.uMaxOffset.value = Math.max(
    cardFlow.maxOffset,
    frame.pointerFrame.hoverRadius * pointerFlow.maxOffset,
  );

  updateObstacleUniforms(uniforms, frame.obstacleFrame, selectedObstacles);
  updatePointerUniforms(uniforms, frame.pointerFrame);
  updateRippleUniforms(draw, frame.pointerFrame);
}

function updateObstacleUniforms(
  uniforms: ParticleUniforms["simulation"],
  frame: ParticleObstacleFrame,
  selectedObstacles: ParticleObstacleRuntime[],
) {
  selectedObstacles.length = 0;
  selectedObstacles.push(...frame.fields);
  selectedObstacles.sort((left, right) => right.strength - left.strength);
  selectedObstacles.length = Math.min(
    selectedObstacles.length,
    MAX_GPU_PARTICLE_OBSTACLES,
  );
  uniforms.uObstacleCount.value = selectedObstacles.length;

  const centers = uniforms.uObstacleCenters.value;
  const rightAxes = uniforms.uObstacleRightAxes.value;
  const upAxes = uniforms.uObstacleUpAxes.value;
  const normals = uniforms.uObstacleNormals.value;
  const halfSizes = uniforms.uObstacleHalfSizes.value;
  const cornerRadii = uniforms.uObstacleCornerRadii.value;
  const strengths = uniforms.uObstacleStrengths.value;
  const flowVelocities = uniforms.uObstacleFlowVelocities.value;
  const angularVelocities = uniforms.uObstacleAngularVelocities.value;

  for (let index = 0; index < selectedObstacles.length; index += 1) {
    const field = selectedObstacles[index];
    centers[index].copy(field.center);
    rightAxes[index].copy(field.rightAxis);
    upAxes[index].copy(field.upAxis);
    normals[index].copy(field.planeNormal);
    halfSizes[index].set(field.halfWidth, field.halfHeight);
    cornerRadii[index] = field.cornerRadius;
    strengths[index] = field.strength;
    flowVelocities[index].copy(field.flowVelocity);
    angularVelocities[index] = field.angularVelocity;
  }
}

function updatePointerUniforms(
  uniforms: ParticleUniforms["simulation"],
  frame: PointerParticleInteractionFrame,
) {
  uniforms.uPointerActive.value = frame.hoverActive ? 1 : 0;
  uniforms.uPointerStrength.value = frame.hoverStrength;
  uniforms.uPointerRadius.value = frame.hoverRadius;
  uniforms.uPointerPoint.value.copy(frame.localPoint);
  uniforms.uPointerRight.value.copy(frame.localRight);
  uniforms.uPointerUp.value.copy(frame.localUp);
  uniforms.uPointerNormal.value.copy(frame.localNormal);
  uniforms.uPointerFlowVelocity.value.copy(frame.flowVelocity);
}

function updateRippleUniforms(
  uniforms: ParticleUniforms["draw"],
  frame: PointerParticleInteractionFrame,
) {
  const rippleCount = Math.min(frame.ripples.length, ripple.limit);
  uniforms.uRippleCount.value = rippleCount;

  for (let index = 0; index < rippleCount; index += 1) {
    const wavefront = frame.ripples[index];
    uniforms.uRipplePoints.value[index].copy(wavefront.localPoint);
    uniforms.uRippleData.value[index].set(
      wavefront.age,
      wavefront.strength,
      wavefront.unitRadius,
    );
  }
}

function createVector2Array(length: number) {
  return Array.from({ length }, () => new THREE.Vector2());
}

function createVector3Array(length: number) {
  return Array.from({ length }, () => new THREE.Vector3());
}

function isSoftwareRenderer(
  gl: WebGLRenderingContext | WebGL2RenderingContext,
) {
  const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
  if (!debugInfo) {
    return false;
  }

  const rendererName = String(
    gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL),
  );
  return /swiftshader|llvmpipe|software rasterizer/i.test(rendererName);
}
