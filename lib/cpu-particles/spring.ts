import type { ParticleState } from "@/lib/particle-motion";

export const MOTION_EPSILON = 0.0005;

// The pointer and card fields have independent momentum. Each reuses one
// target while walking its buffers, without allocating a vector per point.
export function createSpringState(count: number) {
  return {
    offsets: new Float32Array(count * 3),
    velocities: new Float32Array(count * 3),
    target: { x: 0, y: 0, z: 0 },
  };
}

type SpringState = ReturnType<typeof createSpringState>;

export function hasDisplacement(state: SpringState, index: number) {
  const { offsets, velocities } = state;
  const i = index * 3;
  return (
    offsets[i] !== 0 ||
    offsets[i + 1] !== 0 ||
    offsets[i + 2] !== 0 ||
    velocities[i] !== 0 ||
    velocities[i + 1] !== 0 ||
    velocities[i + 2] !== 0
  );
}

export function boundTarget({ target }: SpringState, limit: number) {
  const squared = target.x ** 2 + target.y ** 2 + target.z ** 2;
  if (squared > limit * limit) {
    const scale = limit / Math.sqrt(squared);
    target.x *= scale;
    target.y *= scale;
    target.z *= scale;
  }
  return squared > MOTION_EPSILON ** 2;
}

export function advanceSpring(
  particle: ParticleState,
  index: number,
  state: SpringState,
  delta: number,
  influenced: boolean,
  stiffness: number,
  damping: number,
  maxSpeed: number,
  maxOffset: number,
) {
  const { offsets, velocities, target } = state;
  const i = index * 3;
  // A demand-rendered scene may have been idle for several seconds.
  const dt = Math.min(delta, 1 / 30);
  let x = offsets[i];
  let y = offsets[i + 1];
  let z = offsets[i + 2];
  let vx = velocities[i];
  let vy = velocities[i + 1];
  let vz = velocities[i + 2];
  vx += ((target.x - x) * stiffness - vx * damping) * dt;
  vy += ((target.y - y) * stiffness - vy * damping) * dt;
  vz += ((target.z - z) * stiffness - vz * damping) * dt;

  const speedSquared = vx ** 2 + vy ** 2 + vz ** 2;
  if (speedSquared > maxSpeed ** 2) {
    const scale = maxSpeed / Math.sqrt(speedSquared);
    vx *= scale;
    vy *= scale;
    vz *= scale;
  }

  x += vx * dt;
  y += vy * dt;
  z += vz * dt;
  const offsetSquared = x ** 2 + y ** 2 + z ** 2;
  if (offsetSquared > maxOffset ** 2) {
    const scale = maxOffset / Math.sqrt(offsetSquared);
    x *= scale;
    y *= scale;
    z *= scale;
  }

  const errorSquared =
    (target.x - x) ** 2 + (target.y - y) ** 2 + (target.z - z) ** 2;
  const moving =
    speedSquared > MOTION_EPSILON ** 2 || errorSquared > MOTION_EPSILON ** 2;
  if (!influenced && !moving && offsetSquared <= MOTION_EPSILON ** 2) {
    x = y = z = vx = vy = vz = 0;
  }

  offsets[i] = x;
  offsets[i + 1] = y;
  offsets[i + 2] = z;
  velocities[i] = vx;
  velocities[i + 1] = vy;
  velocities[i + 2] = vz;
  particle.x += x;
  particle.y += y;
  particle.z += z;
  return moving;
}
