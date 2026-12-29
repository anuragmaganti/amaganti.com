import { lerp } from "@/lib/math";
import { createParticleOffsets } from "@/lib/particle-order";
export type Point = [number, number, number];
export const tau = 2 * Math.PI;
const { sin, cos, sqrt } = Math;

// Allocate points by cumulative surface weight. Boundaries stay fixed as a
// moving part changes length, so a particle never hops to a different part.
export class Surface {
  points: Float32Array;
  private rest?: Float32Array;
  // Rigid sculptures only need to sample their surfaces once. The first
  // invocation counts weights, the second fills the unrotated geometry.
  rigid(build: () => void) {
    if (this.rest) {
      this.points.set(this.rest);
      return;
    }
    build();
    if (this.total) this.rest = this.points.slice();
  }
  private cursor = 0;
  private samples: Float32Array;
  private weight = 0;
  private total = 0;
  private offsets: Uint32Array;
  constructor(count: number, seed: number) {
    this.offsets = createParticleOffsets(count, seed);
    this.points = new Float32Array(count * 3);
    this.samples = new Float32Array(count * 2);
    // Break up repeating diagonal bands on planar faces without per-frame RNG.
    let random = 12345;
    for (let i = 0; i < count; i++) {
      random = (Math.imul(1664525, random) + 1013904223) >>> 0;
      this.samples[2 * i] =
        (i * 0.61803398875 + (random / 4294967296) * 0.065) % 1;
      this.samples[2 * i + 1] = random / 4294967296;
    }
  }
  reset() {
    this.total = this.weight;
    this.cursor = this.weight = 0;
  }
  sample(weight: number, write: (t: number, u: number, v: number) => void) {
    this.weight += weight;
    if (!this.total) return;
    const end = Math.round(
      ((this.weight / this.total) * this.points.length) / 3,
    );
    const first = this.cursor,
      count = end - first;
    for (let i = first; i < end; i++) {
      write(
        (i - first + 0.5) / count,
        this.samples[2 * i],
        this.samples[2 * i + 1],
      );
    }
  }
  put(x: number, y: number, z: number) {
    const i = this.offsets[this.cursor++];
    this.points[i] = x;
    this.points[i + 1] = y;
    this.points[i + 2] = z;
  }
  beam(a: Point, b: Point, weight: number, r = 0.009) {
    this.sample(weight, (t, u, v) => {
      this.put(
        lerp(a[0], b[0], t) + r * (u - 0.5) * 2,
        lerp(a[1], b[1], t) + r * (v - 0.5) * 2,
        lerp(a[2], b[2], t) + r * (((u + v) % 1) - 0.5) * 2,
      );
    });
  }
  ball([x, y, z]: Point, r: number, weight: number) {
    this.sample(weight, (t, u) => {
      const h = 2 * t - 1,
        d = r * sqrt(1 - h * h);
      this.put(x + d * cos(u * tau), y + r * h, z + d * sin(u * tau));
    });
  }
  triangle(a: Point, b: Point, c: Point, weight: number) {
    this.sample(weight, (t, u) => {
      const k = sqrt(t);
      this.put(
        lerp(a[0], lerp(b[0], c[0], u), k),
        lerp(a[1], lerp(b[1], c[1], u), k),
        lerp(a[2], lerp(b[2], c[2], u), k),
      );
    });
  }
  rotate(yaw: number, pitch = 0, roll = 0, lift = 0) {
    const a = cos(yaw),
      b = sin(yaw),
      c = cos(pitch),
      d = sin(pitch),
      e = cos(roll),
      f = sin(roll),
      p = this.points;
    for (let i = 0; i < p.length; i += 3) {
      const originalY = p[i + 1],
        x = p[i] * a + p[i + 2] * b,
        z = p[i + 2] * a - p[i] * b,
        y = p[i + 1] * c - z * d;
      p[i] = x * e - y * f;
      p[i + 1] = x * f + y * e + lift;
      p[i + 2] = originalY * d + z * c;
    }
  }
}
export type Sculpt = (s: Surface, time: number, x: number, y: number) => void;
