import assert from "node:assert/strict";
import { test } from "node:test";

import { particleVisualConfig } from "@/config/visual";
import { createCpuParticleRuntime } from "@/lib/cpu-particles/runtime";
import { createParticleSeeds } from "@/lib/particle-motion";
import { createParticleObstacleResources } from "@/lib/particle-obstacle-field";
import { createMorphTargets } from "@/lib/point-cloud-targets";
import { createPointerParticleInteractionResources } from "@/lib/pointer-particle-interaction";

test("CPU sampling keeps the last partial stride aligned and releases both drawing resources", () => {
  const sourceCount = particleVisualConfig.density.maxTouchCpuPoints + 1;
  const positions = Float32Array.from(
    { length: sourceCount * 3 },
    (_, i) => i / 1000,
  );
  const model = {
    morphTargets: createMorphTargets(positions, { textTargets: [] }),
    seeds: createParticleSeeds(sourceCount),
  };
  const runtime = createCpuParticleRuntime(model, {
    touchPrimary: true,
    canvas2d: false,
  });
  const { geometry, material } = runtime.cloud;
  const released: string[] = [];
  geometry.addEventListener("dispose", () => released.push("geometry"));
  material.addEventListener("dispose", () => released.push("material"));
  try {
    const moving = runtime.update({
      from: model.morphTargets.face,
      to: model.morphTargets.settle,
      flow: null,
      blend: 0.5,
      noise: 0,
      intensity: 1,
      pulse: 1,
      delta: 1 / 60,
      neighborWeight: 0,
      inputsChanging: false,
      pointerFrame: createPointerParticleInteractionResources().frame,
      obstacleFrame: createParticleObstacleResources().frame,
    });
    assert.equal(moving, false);
    const output = geometry.getAttribute("position");
    assert.equal(output.count, Math.ceil(sourceCount / 2));
    const last = output.count - 1;
    const lastZ = (sourceCount - 1) * 3 + 2;
    assert.ok(
      Math.abs(
        output.getZ(last) -
          (positions[lastZ] + model.morphTargets.settle[lastZ]) / 2,
      ) < 0.000005,
    );
  } finally {
    runtime.dispose();
  }
  assert.deepEqual(released.sort(), ["geometry", "material"]);
});
