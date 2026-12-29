import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { createCpuParticleRuntime } from "@/lib/cpu-particles/runtime";
import { createParticleObstacleResources } from "@/lib/particle-obstacle-field";
import { createPointerParticleInteractionResources } from "@/lib/pointer-particle-interaction";
import { createSculptures } from "@/lib/sculptures/motion";
import { createParticleSeeds } from "@/lib/particle-motion";
import { createMorphTargets } from "@/lib/point-cloud-targets";
import { particleVisualConfig } from "@/config/visual";
import {
  normalizePositions,
  orientImportedPositions,
  parsePointCloudBuffer,
  samplePositions,
} from "@/lib/point-cloud-asset";

const source = parsePointCloudBuffer(
  Uint8Array.from(readFileSync("assets/face-points.bin")).buffer,
);
const scan = samplePositions(source, particleVisualConfig.density.maxPoints);

function fixture() {
  const face = normalizePositions(orientImportedPositions(scan));
  const morphTargets = createMorphTargets(face, { textTargets: [] });
  morphTargets.projects = face.slice().reverse();
  morphTargets["about-me"] = face;
  const model = { morphTargets, seeds: createParticleSeeds(face.length / 3) };
  return { face, shapes: createSculptures(model), model };
}

test("keeps all points finite and scroll sampling reversible", () => {
  const { shapes, model } = fixture();
  while (shapes.warm() || shapes.warm(true)) {
    /* prepare all surfaces */
  }
  const runtime = createCpuParticleRuntime(model, {
    touchPrimary: false,
    canvas2d: false,
  });
  const frame = {
    noise: 0,
    pulse: 1,
    intensity: 1,
    delta: 1 / 60,
    neighborWeight: 0,
    inputsChanging: false,
    pointerFrame: createPointerParticleInteractionResources().frame,
    obstacleFrame: createParticleObstacleResources().frame,
  };
  function render(local: number, exit: number, time: number) {
    runtime.update({ ...frame, ...shapes.story(local, exit, time) });
    return runtime.cloud.geometry.getAttribute("position").array;
  }
  try {
    const initial = render(0.32, 0, 1).slice();
    for (let i = 0; i < 55; i++) {
      const points = render(0.1 + i * 0.02, Math.max(0, (i - 36) / 18), 3);
      assert.ok(
        points.every((n) => Math.abs(n) < 2),
        "story frame " + i,
      );
    }
    assert.deepEqual(render(1, 1, 3), model.morphTargets.projects);
    assert.deepEqual(render(0.32, 0, 1), initial);
  } finally {
    runtime.dispose();
  }
});

test("interrupting a morph starts from the last rendered coordinates", () => {
  const { face, shapes } = fixture();
  let last = face;
  for (const id of [
    "email",
    "github",
    "linkedin",
    "publication",
    null,
  ] as const) {
    assert.deepEqual(shapes.contact(id, 0.016, 1, 0, 0, false), last);
    for (let k = 0; k < 12; k++) {
      last = shapes.contact(id, 0.016, 1 + k * 0.016, 0, 0, false)!;
    }
    last = last.slice();
  }
  for (let k = 0; k < 50; k++) shapes.contact(null, 0.016, 2, 0, 0, false);
  assert.equal(shapes.contact(null, 0.016, 2, 0, 0, false), null);
});

test("static contact poses stay distinct and scrolling out returns to the scan", () => {
  const { face, shapes } = fixture();
  let previous = face;
  for (const id of ["github", "linkedin", "email", "publication"] as const) {
    const pose = shapes.contact(id, 0.016, 0, 0, 0, true)!.slice();
    assert.ok(
      pose.every((n) => Math.abs(n) < 1.5),
      id,
    );
    assert.notDeepEqual(pose, previous);
    assert.deepEqual(shapes.contact(id, 0.016, 0, 0, 0, true), pose);
    previous = pose;
  }
  assert.deepEqual(shapes.contact(null, 0.016, 0, 0, 0, false, 0), face);
});
