import { cardFlow, pointerFlow, ripple } from "@/lib/particle-parameters";

export const MAX_GPU_PARTICLE_OBSTACLES = 12;

export const PARTICLE_OFFSET_SHADER = /* glsl */ `
  uniform sampler2D uParticleSeeds;
  uniform float uDelta;
  uniform float uMaxOffset;

  void main() {
    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec4 seed = texture2D(uParticleSeeds, uv);

    if (seed.a < 0.5) {
      gl_FragColor = vec4(0.0);
      return;
    }

    float timestep = min(uDelta, 0.0333333333);
    vec3 offset = texture2D(textureParticleOffset, uv).xyz;
    vec3 velocity = texture2D(textureParticleVelocity, uv).xyz;
    offset += velocity * timestep;

    float offsetLength = length(offset);
    if (offsetLength > uMaxOffset) {
      offset *= uMaxOffset / offsetLength;
    }

    if (offsetLength < 0.00004 && length(velocity) < 0.00004) {
      offset = vec3(0.0);
    }

    gl_FragColor = vec4(offset, 1.0);
  }
`;

// Draw and force evaluation must use the same position, including the
// stagger and curve in sampleMorph. A precomputed sculpture bypasses both.
const PARTICLE_MORPH = /* glsl */ `
  uniform sampler2D uShapeFrom;
  uniform sampler2D uShapeTo;
  uniform float uBlend;
  uniform vec4 uMorph;
  uniform vec4 uSweep;
  uniform float uNoiseAmount;
  uniform float uIntensity;
  uniform float uPulse;

  vec3 authoredPosition(vec2 uv, vec4 seed, vec3 spread) {
    vec3 a = texture2D(uShapeFrom, uv).xyz;
    vec3 b = texture2D(uShapeTo, uv).xyz;
    float drift = uNoiseAmount * seed.b * uIntensity * uPulse;
    vec3 noiseOffset = spread * vec3(drift, drift * 0.8, drift * 1.15);
    if (uMorph.w == 0.0) return mix(a, b, uBlend) + noiseOffset;

    float delay = clamp(dot(uSweep, vec4(a.x, b.xy, spread.x)), -0.5, 0.5);
    float t = smoothstep(0.0, 1.0, uBlend + uMorph.w * (uBlend - 0.5 - delay));
    float weight = 4.0 * t * (1.0 - t);
    vec3 p = mix(a, b, t);
    vec2 d = b.xy - a.xy;
    float turn = uMorph.x;
    float gather = uMorph.y;
    p.x += weight * (gather * (0.19 * p.x + 0.2 * spread.x) - turn * d.y);
    float u = clamp(0.84 * p.x + 0.46 * (t - 0.5) + 0.16 * spread.y, -1.0, 1.0);
    float falloff = 1.0 - u * u;
    float crest = uMorph.z * (1.11 * u * falloff * falloff + 0.09);
    p.y += weight * mix(turn * d.x, crest + 0.21 * spread.y - p.y, gather);
    p.z += weight * turn * (1.1 * spread.y + 0.36 * d.x);
    return p + noiseOffset;
  }
`;

export const PARTICLE_VELOCITY_SHADER = /* glsl */ `
  #define MAX_OBSTACLES ${MAX_GPU_PARTICLE_OBSTACLES}

  ${PARTICLE_MORPH}
  uniform sampler2D uParticleSeeds;
  uniform sampler2D uNeighbors;
  uniform float uNeighborStiffness;
  uniform float uDelta;
  uniform float uMaxOffset;

  uniform int uObstacleCount;
  uniform vec3 uObstacleCenters[MAX_OBSTACLES];
  uniform vec3 uObstacleRightAxes[MAX_OBSTACLES];
  uniform vec3 uObstacleUpAxes[MAX_OBSTACLES];
  uniform vec3 uObstacleNormals[MAX_OBSTACLES];
  uniform vec2 uObstacleHalfSizes[MAX_OBSTACLES];
  uniform float uObstacleCornerRadii[MAX_OBSTACLES];
  uniform float uObstacleStrengths[MAX_OBSTACLES];
  uniform vec2 uObstacleFlowVelocities[MAX_OBSTACLES];
  uniform float uObstacleAngularVelocities[MAX_OBSTACLES];

  uniform float uPointerActive;
  uniform float uPointerStrength;
  uniform float uPointerRadius;
  uniform vec3 uPointerPoint;
  uniform vec3 uPointerRight;
  uniform vec3 uPointerUp;
  uniform vec3 uPointerNormal;
  uniform vec2 uPointerFlowVelocity;

  float smoother(float value) {
    float clamped = clamp(value, 0.0, 1.0);
    return clamped * clamped * (3.0 - 2.0 * clamped);
  }

  void addPlaneVector(
    int index,
    float planeX,
    float planeY,
    float depth,
    inout vec3 target
  ) {
    target +=
      uObstacleRightAxes[index] * planeX +
      uObstacleUpAxes[index] * planeY +
      uObstacleNormals[index] * depth;
  }

  void accumulateObstacle(
    int index,
    vec3 particle,
    vec3 spread,
    inout vec3 target,
    inout float refillWeight,
    inout float influence
  ) {
    vec3 deltaPosition = particle - uObstacleCenters[index];
    float planeX = dot(deltaPosition, uObstacleRightAxes[index]);
    float planeY = dot(deltaPosition, uObstacleUpAxes[index]);
    vec2 halfSize = uObstacleHalfSizes[index];
    float strength = uObstacleStrengths[index];
    float cornerRadius = clamp(
      uObstacleCornerRadii[index],
      0.0,
      min(halfSize.x, halfSize.y)
    );
    float minHalfSize = min(halfSize.x, halfSize.y);
    vec2 innerHalfSize = max(halfSize - vec2(cornerRadius), vec2(0.0));
    vec2 flow = uObstacleFlowVelocities[index] + vec2(
      uObstacleAngularVelocities[index] * planeY,
      -uObstacleAngularVelocities[index] * planeX
    );
    float flowSpeedSquared = dot(flow, flow);
    bool hasFlow = flowSpeedSquared > ${cardFlow.minSpeed ** 2};
    float flowSpeed = 0.0;
    vec2 motion = vec2(0.0);
    vec2 side = vec2(0.0);
    float alongCoordinate = 0.0;
    float sideCoordinate = 0.0;
    float alongExtent = 0.0;
    float sideExtent = 0.0;
    float normalizedAlong = 0.0;
    float normalizedSide = 0.0;
    float normalizedRadiusSquared = 0.0;

    if (hasFlow) {
      flowSpeed = sqrt(flowSpeedSquared);
      motion = flow / flowSpeed;
      side = vec2(-motion.y, motion.x);
      alongCoordinate = dot(vec2(planeX, planeY), motion);
      sideCoordinate = dot(vec2(planeX, planeY), side);
      alongExtent =
        abs(motion.x) * innerHalfSize.x +
        abs(motion.y) * innerHalfSize.y +
        cornerRadius;
      sideExtent =
        abs(side.x) * innerHalfSize.x +
        abs(side.y) * innerHalfSize.y +
        cornerRadius;

      if (
        abs(alongCoordinate) > alongExtent * ${cardFlow.radius} ||
        abs(sideCoordinate) > sideExtent * ${cardFlow.radius}
      ) {
        return;
      }

      normalizedAlong = alongCoordinate / max(alongExtent, 0.001);
      normalizedSide = sideCoordinate / max(sideExtent, 0.001);
      normalizedRadiusSquared =
        normalizedAlong * normalizedAlong +
        normalizedSide * normalizedSide;

      if (normalizedRadiusSquared > ${cardFlow.radius ** 2}) {
        return;
      }
    } else if (abs(planeX) > halfSize.x || abs(planeY) > halfSize.y) {
      return;
    }

    float signX = abs(planeX) > 0.0001
      ? sign(planeX)
      : (spread.x >= 0.0 ? 1.0 : -1.0);
    float signY = abs(planeY) > 0.0001
      ? sign(planeY)
      : (spread.y >= 0.0 ? 1.0 : -1.0);
    vec2 distanceToInner = abs(vec2(planeX, planeY)) - innerHalfSize;
    vec2 outside = max(distanceToInner, vec2(0.0));
    float outsideLength = length(outside);
    float signedDistance =
      outsideLength +
      min(max(distanceToInner.x, distanceToInner.y), 0.0) -
      cornerRadius;
    vec2 normal = vec2(0.0);

    if (outsideLength > 0.0001) {
      normal = outside / outsideLength * vec2(signX, signY);
    } else if (distanceToInner.x > distanceToInner.y) {
      normal.x = signX;
    } else {
      normal.y = signY;
    }

    if (signedDistance < 0.0) {
      influence = 1.0;
      vec2 tangent = vec2(-normal.y, normal.x);
      float seedVariation = 1.0 + spread.z * 2.0 * ${cardFlow.pressureVariance};
      float restingPressure =
        -signedDistance * ${cardFlow.pressure} * seedVariation * strength;
      float tangentDrift = spread.z * 2.0 * restingPressure * ${cardFlow.tangentDrift};
      addPlaneVector(
        index,
        normal.x * restingPressure + tangent.x * tangentDrift,
        normal.y * restingPressure + tangent.y * tangentDrift,
        spread.z * restingPressure * ${cardFlow.depthDrift},
        target
      );
    }

    if (!hasFlow) {
      return;
    }

    float speedWeight = sqrt(clamp(
      flowSpeed / max(minHalfSize * 1.2, 0.001),
      0.0,
      1.0
    ));
    float displacement = minHalfSize * ${cardFlow.displacement} * strength * speedWeight;
    float normalizedRadius = sqrt(normalizedRadiusSquared);
    float sampleRadius = max(normalizedRadius, 1.0);
    float influenceWeight = smoother(
      1.0 - clamp((sampleRadius - 1.0) / (${cardFlow.radius} - 1.0), 0.0, 1.0)
    );

    if (influenceWeight <= 0.0) {
      return;
    }

    influence = 1.0;
    float directionLength = max(normalizedRadius, 0.0001);
    float seedDirectionLength = max(length(spread.xy), 0.0001);
    float directionAlong = normalizedRadius > 0.0001
      ? normalizedAlong / directionLength
      : spread.x / seedDirectionLength;
    float directionSide = normalizedRadius > 0.0001
      ? normalizedSide / directionLength
      : spread.y / seedDirectionLength;
    float inverseRadiusSquared = 1.0 / (sampleRadius * sampleRadius);
    float doubleAngleAlong =
      directionAlong * directionAlong - directionSide * directionSide;
    float doubleAngleSide = 2.0 * directionAlong * directionSide;
    float directionalViscosity = mix(
      ${cardFlow.trailingRatio},
      1.0,
      smoother((directionAlong + 1.0) * 0.5)
    );
    float potentialWeight =
      inverseRadiusSquared * influenceWeight * directionalViscosity;
    float viscousSwirl =
      spread.z * ${cardFlow.swirl} * influenceWeight *
      (1.0 - clamp(abs(directionSide), 0.0, 1.0));
    float flowAlong = doubleAngleAlong * potentialWeight;
    float flowSide = doubleAngleSide * potentialWeight + viscousSwirl;
    float leading = max(0.0, dot(normal, motion));
    float edge = leading * smoother(1.0 - abs(signedDistance) / (minHalfSize * 0.38));
    vec2 planeTarget = motion * flowAlong + side * flowSide + normal * edge * 0.65;

    float behindDistance = -(alongCoordinate + alongExtent);
    float wakeLength = alongExtent * 0.9 + minHalfSize * 0.72;
    if (behindDistance >= 0.0 && behindDistance < wakeLength) {
      float longitudinalWeight = 1.0 - behindDistance / wakeLength;
      float lateralWeight = 1.0 - clamp(
        (abs(sideCoordinate) - sideExtent * 0.72) /
          max(sideExtent * 0.72, 0.001),
        0.0,
        1.0
      );
      float wakeWeight =
        longitudinalWeight * longitudinalWeight * smoother(lateralWeight);
      refillWeight = max(refillWeight, wakeWeight * strength);
    }

    addPlaneVector(
      index,
      planeTarget.x * displacement,
      planeTarget.y * displacement,
      spread.z * potentialWeight * ${cardFlow.depth} * displacement,
      target
    );
  }

  vec3 neighborOffset(float index) {
    vec2 cell = vec2(mod(index, resolution.x), floor(index / resolution.x));
    return texture2D(textureParticleOffset, (cell + 0.5) / resolution.xy).xyz;
  }

  vec3 pointerTarget(vec3 particle, vec3 spread, inout float influence) {
    if (uPointerActive < 0.5 || uPointerStrength <= 0.001) {
      return vec3(0.0);
    }

    vec3 deltaPosition = particle - uPointerPoint;
    float planeX = dot(deltaPosition, uPointerRight);
    float planeY = dot(deltaPosition, uPointerUp);
    float planeDepth = dot(deltaPosition, uPointerNormal);
    float radius = max(uPointerRadius, 0.001);
    float normalizedRadiusSquared =
      (planeX * planeX + planeY * planeY) / (radius * radius);

    if (normalizedRadiusSquared >= ${pointerFlow.radius ** 2}) {
      return vec3(0.0);
    }

    float normalizedRadius = sqrt(normalizedRadiusSquared);
    float depthWeight = smoother(
      1.0 - abs(planeDepth) / max(radius * 3.5, 0.001)
    );
    float lensWeight = smoother(1.0 - normalizedRadius / 1.25) * depthWeight;
    float flowInfluence = smoother(
      1.0 - clamp((normalizedRadius - 1.0) / (${pointerFlow.radius} - 1.0), 0.0, 1.0)
    ) * depthWeight;
    float flowSpeed = length(uPointerFlowVelocity);
    float speedWeight = smoother(clamp(
      flowSpeed / max(radius * 5.0, 0.001),
      0.0,
      1.0
    ));
    vec2 planeTarget = vec2(0.0);

    if (flowInfluence > 0.0 && speedWeight > 0.0001) {
      vec2 motion = uPointerFlowVelocity / flowSpeed;
      vec2 side = vec2(-motion.y, motion.x);
      float directionLength = max(normalizedRadius, 0.0001);
      float seedDirectionLength = max(length(spread.xy), 0.0001);
      vec2 radial = normalizedRadius > 0.0001
        ? vec2(planeX, planeY) / radius / directionLength
        : spread.xy / seedDirectionLength;
      float directionAlong = dot(radial, motion);
      float directionSide = dot(radial, side);
      float sampleRadius = max(normalizedRadius, 1.0);
      float potentialWeight =
        (1.0 / (sampleRadius * sampleRadius)) *
        flowInfluence *
        mix(0.58, 1.0, smoother((directionAlong + 1.0) * 0.5));
      float flowAlong =
        (directionAlong * directionAlong - directionSide * directionSide) *
        potentialWeight;
      float flowSide =
        2.0 * directionAlong * directionSide * potentialWeight +
        spread.z * ${pointerFlow.swirl} * flowInfluence * (1.0 - abs(directionSide));
      float displacement =
        radius * ${pointerFlow.displacement} * speedWeight * uPointerStrength;
      planeTarget = (motion * flowAlong + side * flowSide) * displacement;
    }

    float depthTarget =
      -radius * ${pointerFlow.depth} * lensWeight * uPointerStrength;
    vec3 target =
      uPointerRight * planeTarget.x +
      uPointerUp * planeTarget.y +
      uPointerNormal * depthTarget;
    if (length(target) > 0.0005) {
      influence = 1.0;
    }
    return target;
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec4 seed = texture2D(uParticleSeeds, uv);

    if (seed.a < 0.5) {
      gl_FragColor = vec4(0.0);
      return;
    }

    vec3 spread = vec3(
      seed.r - 0.5,
      seed.g - 0.5,
      (seed.r + seed.g) * 0.5 - 0.5
    );
    vec3 offset = texture2D(textureParticleOffset, uv).xyz;
    vec3 velocity = texture2D(textureParticleVelocity, uv).xyz;
    vec3 particle = authoredPosition(uv, seed, spread) + offset;
    vec3 target = vec3(0.0);
    float refillWeight = 0.0;
    float obstacleInfluence = 0.0;

    for (int index = 0; index < MAX_OBSTACLES; index += 1) {
      if (index >= uObstacleCount) {
        break;
      }
      accumulateObstacle(
        index,
        particle,
        spread,
        target,
        refillWeight,
        obstacleInfluence
      );
    }

    float pointerInfluence = 0.0;
    target += pointerTarget(particle, spread, pointerInfluence);
    float targetLength = length(target);
    if (targetLength > uMaxOffset) {
      target *= uMaxOffset / targetLength;
      targetLength = uMaxOffset;
    }

    float activeInfluence = max(obstacleInfluence, pointerInfluence);
    float stiffness = activeInfluence > 0.5
      ? mix(float(${cardFlow.stiffness}), float(${pointerFlow.stiffness}), pointerInfluence)
      : mix(float(${cardFlow.returnStiffness}), float(${cardFlow.refillStiffness}), refillWeight);
    float damping = activeInfluence > 0.5
      ? mix(${cardFlow.damping}, ${pointerFlow.damping}, pointerInfluence)
      : mix(${cardFlow.returnDamping}, ${cardFlow.damping}, refillWeight);
    float timestep = min(uDelta, 0.0333333333);
    vec3 force = (target - offset) * stiffness - velocity * damping;
    if (uNeighborStiffness > 0.0) {
      vec4 links = texture2D(uNeighbors, uv);
      vec3 average = (neighborOffset(links.x) + neighborOffset(links.y) +
                      neighborOffset(links.z) + neighborOffset(links.w)) * 0.25;
      force += (average - offset) * uNeighborStiffness;
    }
    velocity += force * timestep;

    float maxSpeed = max(${cardFlow.maxSpeed}, uPointerRadius * ${pointerFlow.maxSpeed} * pointerInfluence);
    float velocityLength = length(velocity);
    if (velocityLength > maxSpeed) {
      velocity *= maxSpeed / velocityLength;
    }

    if (
      activeInfluence < 0.5 &&
      targetLength <= 0.0005 &&
      length(offset) <= 0.0005 &&
      velocityLength <= 0.0005
    ) {
      velocity = vec3(0.0);
    }

    gl_FragColor = vec4(velocity, 1.0);
  }
`;

export const PARTICLE_VERTEX_DECLARATIONS = /* glsl */ `
  #define RIPPLE_LIMIT ${ripple.limit}

  attribute vec2 particleUv;
  uniform sampler2D uParticleOffset;
  uniform sampler2D uParticleSeeds;
  ${PARTICLE_MORPH}
  uniform int uRippleCount;
  uniform vec3 uRipplePoints[RIPPLE_LIMIT];
  uniform vec3 uRippleData[RIPPLE_LIMIT];
  uniform vec3 uPointerRight;
  uniform vec3 uPointerUp;
  uniform vec3 uPointerNormal;

  float gpuSmoother(float value) {
    float clamped = clamp(value, 0.0, 1.0);
    return clamped * clamped * (3.0 - 2.0 * clamped);
  }

  vec3 applyGpuPressureRipples(vec3 particle, vec3 spread) {
    for (int index = 0; index < RIPPLE_LIMIT; index += 1) {
      if (index >= uRippleCount) {
        break;
      }

      vec3 deltaPosition = particle - uRipplePoints[index];
      float planeX = dot(deltaPosition, uPointerRight);
      float planeY = dot(deltaPosition, uPointerUp);
      float planeDepth = dot(deltaPosition, uPointerNormal);
      float age = uRippleData[index].x;
      float strength = uRippleData[index].y;
      float unitRadius = uRippleData[index].z;
      float waveRadius = unitRadius * (${ripple.startRadius} + age * ${ripple.speed});
      float bandWidth = unitRadius * ${ripple.bandWidth};
      float outerRadius = waveRadius + bandWidth;
      float innerRadius = max(waveRadius - bandWidth * 1.45, 0.0);
      float planeDistanceSquared = planeX * planeX + planeY * planeY;

      if (
        planeDistanceSquared > outerRadius * outerRadius ||
        planeDistanceSquared < innerRadius * innerRadius
      ) {
        continue;
      }

      float planeDistance = sqrt(planeDistanceSquared);
      float bandPosition =
        (planeDistance - waveRadius) / max(bandWidth, 0.001);
      float compression = exp(-bandPosition * bandPosition * 4.2);
      float recoveryPosition = (bandPosition + 0.76) * 2.4;
      float recovery = bandPosition < 0.0
        ? 0.34 * exp(-recoveryPosition * recoveryPosition)
        : 0.0;
      float attack = gpuSmoother(age / 0.055);
      float decay = 1.0 - gpuSmoother((age - ${ripple.duration} * 0.55) / (${ripple.duration} * 0.45));
      float depthWeight = gpuSmoother(
        1.0 - abs(planeDepth) / max(unitRadius * 4.25, 0.001)
      );
      float wave =
        (compression - recovery) * attack * decay * depthWeight * strength;

      if (abs(wave) <= 0.0001) {
        continue;
      }

      float seedLength = max(length(spread.xy), 0.0001);
      vec2 radial = planeDistance > 0.0001
        ? vec2(planeX, planeY) / planeDistance
        : spread.xy / seedLength;
      float displacement = unitRadius * ${ripple.displacement} * wave;
      float depthDisplacement = unitRadius * ${ripple.depth} * wave;
      particle +=
        uPointerRight * radial.x * displacement +
        uPointerUp * radial.y * displacement +
        uPointerNormal * depthDisplacement;
    }

    return particle;
  }
`;

export const PARTICLE_VERTEX_POSITION = /* glsl */ `
  vec4 gpuSeed = texture2D(uParticleSeeds, particleUv);
  vec3 gpuSpread = vec3(
    gpuSeed.r - 0.5,
    gpuSeed.g - 0.5,
    (gpuSeed.r + gpuSeed.g) * 0.5 - 0.5
  );
  vec3 transformed = authoredPosition(particleUv, gpuSeed, gpuSpread);
  transformed += texture2D(uParticleOffset, particleUv).xyz;
  transformed = applyGpuPressureRipples(transformed, gpuSpread);
`;
