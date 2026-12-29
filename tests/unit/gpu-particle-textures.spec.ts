import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  createGpuParticleGeometry,
  createParticleTextureSet,
} from "@/lib/gpu-particles/textures";
import type { PointCloudTargetId } from "@/lib/scene-types";

describe("GPU particle data", () => {
  test("packs authored targets and deterministic seeds into square textures", () => {
    const positions = new Float32Array([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const textureSet = createParticleTextureSet({
      morphTargets: { face: positions } as Record<
        PointCloudTargetId,
        Float32Array
      >,
      seeds: new Float32Array([0.1, 0.2, 0.3, 0.4, 0.5, 0.6]),
      pointCount: 3,
    });

    try {
      assert.equal(textureSet.size, 2);
      const seedData = textureSet.seeds.image.data as Float32Array;
      const targetData = textureSet.textureFor(positions, 0).image
        .data as Float32Array;

      assert.deepEqual(
        seedData.slice(0, 4),
        new Float32Array([0.1, 0.2, 0.01, 1]),
      );
      assert.deepEqual(Array.from(targetData.slice(8, 12)), [7, 8, 9, 1]);
      assert.equal(seedData[15], 0);
      assert.equal(targetData[15], 0);
    } finally {
      textureSet.dispose();
    }
  });

  test("maps each rendered point to the center of its simulation texel", () => {
    const geometry = createGpuParticleGeometry(
      new Float32Array([0, 0, 0, 1, 1, 1, 2, 2, 2]),
      2,
    );

    try {
      const uv = geometry.getAttribute("particleUv");
      assert.equal(uv.count, 3);
      assert.deepEqual([uv.getX(0), uv.getY(0)], [0.25, 0.25]);
      assert.deepEqual([uv.getX(1), uv.getY(1)], [0.75, 0.25]);
      assert.deepEqual([uv.getX(2), uv.getY(2)], [0.25, 0.75]);
    } finally {
      geometry.dispose();
    }
  });

  test("keeps both animated shapes independent and reuses the two upload buffers", () => {
    const face = new Float32Array([1, 2, 3]);
    const textures = createParticleTextureSet({
      morphTargets: { face } as Record<PointCloudTargetId, Float32Array>,
      seeds: new Float32Array(2),
      pointCount: 1,
    });
    const original = textures.textureFor(face, 0);
    const a = textures.textureFor(new Float32Array([4, 5, 6]), 0);
    const b = textures.textureFor(new Float32Array([7, 8, 9]), 1);
    const released: string[] = [];
    for (const texture of [a, b, original]) {
      texture.addEventListener("dispose", () => released.push(texture.uuid));
    }
    try {
      assert.equal(textures.textureFor(face, 1), original);
      assert.equal(textures.textureFor(new Float32Array([10, 11, 12]), 0), a);
      assert.equal(a.image.data?.[0], 10);
      assert.equal(b.image.data?.[0], 7);
      assert.equal(original.image.data?.[0], 1);
    } finally {
      textures.dispose();
    }
    assert.equal(released.length, 3);
  });
});
