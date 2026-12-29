import assert from "node:assert/strict";
import { test } from "node:test";

import { projects } from "@/config/projects";
import { floatingProjectCardRoles } from "@/features/floating-projects/config";
import {
  createFloatingProjectCardPlacements,
  measureProjectLayout,
} from "@/features/floating-projects/layout";

const cards = {
  media: { width: 260, height: 180 },
  copy: { width: 350, height: 390 },
  actions: { width: 320, height: 62 },
};

test("every project fits without collisions at the minimum height for each layout", () => {
  for (const width of [374, 744, 1400]) {
    const {
      boxes,
      columns,
      minimumHeight: height,
    } = measureProjectLayout(width, cards);
    for (const { floatingLayout } of projects) {
      const positions = createFloatingProjectCardPlacements(
        { width, height },
        boxes,
        null,
        floatingLayout,
        columns,
      );
      const rects = floatingProjectCardRoles.map((role) => {
        const { x, y } = positions[role];
        const { width: w, height: h } = boxes[role];
        return {
          role,
          left: x - w / 2,
          right: x + w / 2,
          top: y - h / 2,
          bottom: y + h / 2,
        };
      });
      for (const [i, a] of rects.entries()) {
        const label = `${floatingLayout} at ${width}px: ${a.role}`;
        assert.ok(
          a.left >= 0 && a.right <= width && a.top >= 0 && a.bottom <= height,
          label,
        );
        for (const b of rects.slice(i + 1)) {
          assert.ok(
            a.right <= b.left ||
              b.right <= a.left ||
              a.bottom <= b.top ||
              b.bottom <= a.top,
            `${label} overlaps ${b.role}`,
          );
        }
      }
    }
  }
});

test("resizing clamps saved card positions to the new edges", () => {
  const arena = { width: 390, height: 760 };
  const placements = createFloatingProjectCardPlacements(
    arena,
    cards,
    {
      media: { x: 0.95, y: 0.05, angle: 0.02 },
      copy: { x: 0.5, y: 0.5, angle: -0.01 },
      actions: { x: 0.02, y: 0.98, angle: 0 },
    },
    "left-balanced",
  );
  assert.equal(placements.media.x, arena.width - cards.media.width / 2);
  assert.equal(placements.actions.y, arena.height - cards.actions.height / 2);
  assert.equal(placements.copy.x, arena.width / 2);
});
