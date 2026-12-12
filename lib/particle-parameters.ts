// Shared by the CPU springs and GPU shaders. Card displacement is in cloud
// units. Pointer and ripple distances scale with the projected lens radius.
export const cardFlow = {
  minSpeed: 0.008,
  radius: 2.7,
  displacement: 0.34,
  swirl: 0.075,
  trailingRatio: 0.62,
  pressure: 0.38,
  pressureVariance: 0.22,
  tangentDrift: 0.16,
  depthDrift: 0.14,
  refillStiffness: 42,
  depth: 0.12,
  stiffness: 46,
  damping: 10.5,
  returnStiffness: 22,
  returnDamping: 8.5,
  maxSpeed: 1.8,
  maxOffset: 0.38,
} as const;

export const pointerFlow = {
  radius: 2.35,
  displacement: 0.27,
  swirl: 0.055,
  depth: 0.09,
  stiffness: 52,
  damping: 12.5,
  maxOffset: 0.36,
  maxSpeed: 4.2,
} as const;

export const ripple = {
  limit: 2,
  duration: 0.95,
  speed: 9.4,
  startRadius: 0.16,
  bandWidth: 0.3,
  displacement: 0.2,
  depth: 0.052,
} as const;
