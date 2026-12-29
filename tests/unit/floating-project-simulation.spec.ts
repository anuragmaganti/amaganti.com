import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { floatingProjectCardRoles } from "@/features/floating-projects/config";
import { measureProjectLayout } from "@/features/floating-projects/layout";
import { createFloatingProjectWorld } from "@/features/floating-projects/physics-world";
import {
  FLOATING_PROJECT_SIMULATION,
  resolveFloatingProjectPhysicsSteps,
} from "@/features/floating-projects/simulation";
import {
  createParticleObstacleScreenFrame,
  writeParticleObstacleGeometry,
} from "@/lib/particle-obstacle-geometry";
import {
  batchParticleObstacleUpdates,
  getParticleObstacleSnapshot,
  publishParticleObstacle,
  registerParticleObstacle,
  subscribeParticleObstacle,
  unregisterParticleObstacle,
} from "@/lib/particle-obstacle-store";

describe("floating project simulation", () => {
  test("physics consumes the frame without slowing high refresh rates or taking oversized steps", () => {
    for (const hz of [30, 60, 120, 144]) {
      const interval = 1000 / hz;
      const { count, deltaMs } = resolveFloatingProjectPhysicsSteps(interval);
      assert.equal(count, hz < 60 ? 2 : 1);
      assert.ok(deltaMs <= FLOATING_PROJECT_SIMULATION.referenceStepMs);
      assert.ok(Math.abs(count * deltaMs - interval) < 1e-6);
    }
  });

  test("projects every card edge using its actual angle", () => {
    const angle = Math.PI / 6;
    const frame = createParticleObstacleScreenFrame({
      centerX: 400,
      centerY: 300,
      width: 200,
      height: 100,
      angle,
      cornerRadius: 20,
      bounds: { left: 280, top: 205, right: 520, bottom: 395 },
    });

    assert.ok(
      Math.abs(frame.rightMid.x - frame.center.x - Math.cos(angle) * 100) <
        0.000005,
    );
    assert.ok(
      Math.abs(frame.rightMid.y - frame.center.y - Math.sin(angle) * 100) <
        0.000005,
    );
    assert.ok(
      Math.abs(frame.topMid.x - frame.center.x - Math.sin(angle) * 50) <
        0.000005,
    );
  });

  test("publishes mutable card records as one stable scene snapshot per frame", () => {
    let notifications = 0;
    const unsubscribe = subscribeParticleObstacle(() => {
      notifications += 1;
    });
    const media = registerParticleObstacle("batch:media");
    const copy = registerParticleObstacle("batch:copy");
    const actions = registerParticleObstacle("batch:actions");

    batchParticleObstacleUpdates(() => {
      for (const entry of [media, copy, actions]) {
        writeParticleObstacleGeometry(
          entry.geometry,
          200,
          160,
          180,
          120,
          0,
          18,
        );
        entry.motion.velocityX = 20;
        entry.motion.sampledAt = 10;
        publishParticleObstacle(entry, 1);
      }
    });

    assert.equal(notifications, 1);
    const snapshot = getParticleObstacleSnapshot();
    const geometry = media.geometry;

    batchParticleObstacleUpdates(() => {
      writeParticleObstacleGeometry(
        media.geometry,
        220,
        170,
        180,
        120,
        Math.PI / 12,
        18,
      );
      publishParticleObstacle(media, 1);
    });

    assert.equal(getParticleObstacleSnapshot(), snapshot);
    assert.equal(media.geometry, geometry);
    assert.equal(media.geometry.centerX, 220);
    assert.equal(notifications, 2);

    batchParticleObstacleUpdates(() => {
      unregisterParticleObstacle(media);
      unregisterParticleObstacle(copy);
      unregisterParticleObstacle(actions);
    });
    unsubscribe();
  });
});

test("text and controls settle level while the preview keeps floating", () => {
  const world = createFloatingProjectWorld(false);
  world.rebuild(
    { width: 1400, height: 820 },
    {
      media: { width: 450, height: 300 },
      copy: { width: 490, height: 450 },
      actions: { width: 360, height: 60 },
    },
    "left-balanced",
  );
  const media = world.records.get("media")!;
  for (const role of ["copy", "actions"] as const) {
    const card = world.records.get(role)!;
    const drag = world.beginDrag(role, { x: 0, y: 0 })!;
    world.updateDrag(drag, { x: 32, y: 6 });
    world.step(0, 16);
    assert.ok(
      card.angle > 0 && card.angle <= FLOATING_PROJECT_SIMULATION.maxCardAngle,
    );
    world.endDrag(drag);
    for (let i = 1; i <= 150; i++) world.step(i * 16, 16);
    const settled = { ...card.position };
    const preview = { ...media.position };
    for (let i = 151; i <= 220; i++) world.step(i * 16, 16);
    assert.deepEqual(card.position, settled);
    assert.equal(card.angle, 0);
    assert.notDeepEqual(media.position, preview);
  }
  world.destroy();
});

test("a pinned stack holds still, reverses immediately and releases without stored force", () => {
  const sizes = {
    media: { width: 230, height: 300 },
    copy: { width: 330, height: 425 },
    actions: { width: 310, height: 58 },
  };
  const width = 359;
  const layout = measureProjectLayout(width, sizes);
  for (const hz of [30, 60, 120, 144]) {
    const world = createFloatingProjectWorld(false);
    world.rebuild(
      { width, height: layout.minimumHeight },
      sizes,
      "high-stagger",
      layout,
    );
    const drag = world.beginDrag("media", { x: 250, y: 25 })!;
    world.updateDrag(drag, { x: 250, y: 700 });
    world.step(0, 1000 / hz);
    const cards = [...world.records.values()];
    const held = cards.map((card) => card.position.y);
    for (let i = 0; i < hz; i++) world.step((i * 1000) / hz, 1000 / hz);
    assert.deepEqual(
      cards.map((card) => card.position.y),
      held,
    );
    assert.ok(
      Math.abs(cards[2].position.y + cards[2].half.y - layout.minimumHeight) <
        0.00005,
    );
    world.updateDrag(drag, { x: 250, y: 690 });
    world.step(1000, 1000 / hz);
    assert.ok(Math.abs(cards[0].position.y - (held[0] - 10)) < 0.00005);
    for (let i = 1; i <= hz; i++) world.step(1000 + (i * 1000) / hz, 1000 / hz);
    world.endDrag(drag);
    world.step(2010, 1000 / hz);
    assert.ok(Math.abs(cards[0].position.y - (held[0] - 10)) < 0.1);
    world.destroy();
  }
});

test("fast sweeps, nudges and resizes never cross a card or wall", () => {
  for (const reduced of [false, true]) {
    const world = createFloatingProjectWorld(reduced);
    for (const [width, height] of [
      [374, 520],
      [928, 520],
      [758, 980],
      [1408, 826],
      [374, 780],
    ]) {
      const sizes = {
        media: { width: Math.min(width - 30, 360), height: 235 },
        copy: { width: Math.min(width - 20, 420), height: 462 },
        actions: { width: 305, height: 63 },
      };
      const layout = measureProjectLayout(width, sizes);
      const arena = { width, height: Math.max(height, layout.minimumHeight) };
      world.rebuild(arena, sizes, "low-stagger", layout);
      const cards = [...world.records.values()];
      let minimumGap = Infinity;
      for (const role of floatingProjectCardRoles) {
        const drag = world.beginDrag(role, { x: 0, y: 0 })!;
        for (let i = 0; i < 300; i++) {
          if (i < 180) {
            world.updateDrag(drag, {
              x: Math.cos(i * 0.17) * width,
              y: Math.sin(i * 0.31) * height,
            });
          }
          if (i === 180) world.endDrag(drag);
          if (i > 240) world.nudge(role, 36, -36);
          world.step(i * 10, [1000 / 120, 1000 / 60, 50, 90][i % 4]);
          for (const a of cards) {
            minimumGap = Math.min(
              minimumGap,
              a.position.x - a.half.x,
              a.position.y - a.half.y,
              width - a.position.x - a.half.x,
              arena.height - a.position.y - a.half.y,
            );
            for (const b of cards) {
              if (a === b) continue;
              minimumGap = Math.min(
                minimumGap,
                Math.max(
                  Math.abs(a.position.x - b.position.x) - a.half.x - b.half.x,
                  Math.abs(a.position.y - b.position.y) - a.half.y - b.half.y,
                ),
              );
            }
          }
        }
      }
      assert.ok(minimumGap > -0.001, String(width));
    }
    world.destroy();
  }
});
