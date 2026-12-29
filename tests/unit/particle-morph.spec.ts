import { expect, test } from "@playwright/test";

import { intoTitle, sampleMorph, sceneMorph } from "@/lib/particle-morph";
import { createParticleOffsets } from "@/lib/particle-order";

test("mixes each region across the next pose without changing half-density membership", () => {
  const count = 8001;
  const a = createParticleOffsets(count, 1);
  const b = createParticleOffsets(count, 2);
  expect(a).toEqual(createParticleOffsets(count, 1));
  expect(new Set(a).size).toBe(count);
  expect(
    a.every(
      (offset, i) =>
        offset < count * 3 && offset % 3 === 0 && (offset / 3) % 2 === i % 2,
    ),
  ).toBe(true);

  // Model two surfaces sampled in four contiguous blocks. A whole quarter
  // travelling together would leave a seam through the middle of the pose.
  const regions = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    regions[a[i] / 3] = Math.floor((4 * i) / count);
  }
  for (let block = 0; block < 4; block++) {
    const arrivals = [0, 0, 0, 0];
    for (let i = block * 2000; i < (block + 1) * 2000; i += 2) {
      arrivals[regions[b[i] / 3]]++;
    }
    expect(Math.min(...arrivals)).toBeGreaterThan(180);
  }
});

test("settles the first letters while the rest of the title is still arriving", () => {
  const from = new Float32Array([0, 0.75, 0]);
  const to = new Float32Array([-0.75, 0, 0, 0.75, 0, 0]);
  const point = { x: 0, y: 0, z: 0 };
  sampleMorph(point, from, to, 0, 0.7, intoTitle, 0, 0);
  expect(point).toEqual({ x: -0.75, y: 0, z: 0 });
  sampleMorph(point, from, to.subarray(3), 0, 0.7, intoTitle, 0, 0);
  expect(point.y).toBeGreaterThan(0.1);
  const moving = { ...point };
  sampleMorph(point, from, to.subarray(3), 0, 0.7, intoTitle, 0.4, 0);
  expect(point).not.toEqual(moving);
});

test("every morph reaches exact endpoints and the same pose on reverse scroll", () => {
  const a = new Float32Array([-1.4, 0.75, 0.4]);
  const b = new Float32Array([1.6, -1.4, 0.1]);
  for (const flow of [
    intoTitle,
    sceneMorph("text", "project-field"),
    sceneMorph("project-field", "project-field"),
    sceneMorph("project-field", "face"),
    null,
  ]) {
    const point = { x: 0, y: 0, z: 0 };
    function at(progress: number) {
      sampleMorph(point, a, b, 0, progress, flow, 0.48, -0.5);
      return [point.x, point.y, point.z];
    }
    expect(at(0)).toEqual([...a]);
    const midpoint = at(0.5);
    expect(at(1)).toEqual([...b]);
    expect(at(0.5)).toEqual(midpoint);
    if (flow) expect(Math.abs(midpoint[1])).toBeGreaterThan(0.01);
    else expect(midpoint[1]).toBeCloseTo((a[1] + b[1]) / 2);
  }
});
