import { clamp, lerp, smoothstep01 } from "@/lib/math";
import type { PointCloudShape } from "@/lib/scene-types";

// The sweep sets the delay from source X, destination X/Y and a stable seed.
// Type resolves in reading order. Sculptures turn through a broader current.
export function morphFlow(
  turn: number,
  gather: number,
  stagger = 0.55,
  sweep: [number, number, number, number] = [
    0,
    0.23 * Math.sign(turn),
    -0.13,
    0.82,
  ],
) {
  return { turn, gather, direction: Math.sign(turn), sweep, stagger };
}

export type MorphFlow = ReturnType<typeof morphFlow>;

export const intoTitle = morphFlow(0.14, 0.84, 0.68, [0, 0.46, 0, 0.41]);
const intoField = morphFlow(-0.12, 0.3, 0.35, [0.38, 0, 0, 0.4]);
const intoPortrait = morphFlow(0.18, 0.39, 0.32);
const betweenFields = morphFlow(0.1, 0.045, 0.48, [0.19, 0, -0.08, 0.12]);

export function sceneMorph(from: PointCloudShape, to: PointCloudShape) {
  if (to === "text") return intoTitle;
  if (from === "text") return intoField;
  if (to === "face") return intoPortrait;
  return betweenFields;
}

// Sample the whole path at the current scroll position. No integration or
// random numbers per frame, so reversing retraces the same curve. Mirrored
// in the GPU's shared draw/interaction shader.
export function sampleMorph(
  point: { x: number; y: number; z: number },
  from: Float32Array,
  to: Float32Array,
  i: number,
  progress: number,
  flow: MorphFlow | null,
  seedX: number,
  seedY: number,
) {
  const x = from[i],
    y = from[i + 1];
  const dx = to[i] - x,
    dy = to[i + 1] - y;
  if (!flow) {
    point.x = x + dx * progress;
    point.y = y + dy * progress;
    point.z = lerp(from[i + 2], to[i + 2], progress);
    return;
  }

  const { turn, gather, direction, stagger, sweep } = flow;
  const delay = clamp(
    sweep[0] * x + sweep[1] * to[i] + sweep[2] * to[i + 1] + sweep[3] * seedX,
    -0.5,
    0.5,
  );
  const t = smoothstep01(progress + stagger * (progress - 0.5 - delay));
  const weight = 4 * t * (1 - t);
  const px = x + t * dx,
    py = y + t * dy;
  point.x = px + weight * (gather * (0.19 * px + 0.2 * seedX) - turn * dy);

  // Bend the paths around a moving crest. Its slope flattens at either
  // end and the entire displacement vanishes at takeoff and landing.
  const u = clamp(0.84 * point.x + 0.46 * (t - 0.5) + 0.16 * seedY, -1, 1);
  const crest = direction * (1.11 * u * (1 - u * u) ** 2 + 0.09);
  point.y = py + weight * lerp(turn * dx, crest + 0.21 * seedY - py, gather);
  point.z =
    lerp(from[i + 2], to[i + 2], t) + weight * turn * (1.1 * seedY + 0.36 * dx);
}
