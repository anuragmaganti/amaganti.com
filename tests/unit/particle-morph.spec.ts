import assert from "node:assert/strict";
import { test } from "node:test";

import { intoTitle, sampleMorph, sceneMorph } from "@/lib/particle-morph";
import { createParticleOffsets } from "@/lib/particle-order";

test("mixes each region across the next pose without changing half-density membership", () => {
  const count = 8001;
  const a = createParticleOffsets(count, 1);
  const b = createParticleOffsets(count, 2);
  assert.deepEqual(a, createParticleOffsets(count, 1));
  assert.equal(new Set(a).size, count);
  assert.ok(
    a.every(
      (offset, i) =>
        offset < count * 3 && offset % 3 === 0 && (offset / 3) % 2 === i % 2,
    ),
  );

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
    assert.ok(Math.min(...arrivals) > 180);
  }
});

test("settles the first letters while the rest of the title is still arriving", () => {
  const from = new Float32Array([0, 0.75, 0]);
  const to = new Float32Array([-0.75, 0, 0, 0.75, 0, 0]);
  const point = { x: 0, y: 0, z: 0 };
  sampleMorph(point, from, to, 0, 0.7, intoTitle, 0, 0);
  assert.deepEqual(point, { x: -0.75, y: 0, z: 0 });
  sampleMorph(point, from, to.subarray(3), 0, 0.7, intoTitle, 0, 0);
  assert.ok(point.y > 0.1);
  const moving = { ...point };
  sampleMorph(point, from, to.subarray(3), 0, 0.7, intoTitle, 0.4, 0);
  assert.notDeepEqual(point, moving);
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
    assert.deepEqual(at(0), [...a]);
    const midpoint = at(0.5);
    assert.deepEqual(at(1), [...b]);
    assert.deepEqual(at(0.5), midpoint);
    // A stagger alone can move the midpoint along the straight line.
    // Check for a bend perpendicular to the line instead.
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const bend =
      Math.abs((midpoint[0] - a[0]) * dy - (midpoint[1] - a[1]) * dx) /
      Math.hypot(dx, dy);
    if (flow) assert.ok(bend > 0.01);
    else {
      assert.deepEqual(
        midpoint,
        [...a].map((x, i) => (x + b[i]) / 2),
      );
    }
  }
});
