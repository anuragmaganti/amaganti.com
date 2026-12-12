import {
  floatingProjectCardRoles,
  mapFloatingProjectCards,
  type FloatingProjectCardRole,
  type FloatingProjectLayoutPresetId,
} from "@/features/floating-projects/config";
import {
  createFloatingProjectCardPlacements,
  measureProjectLayout,
  type FloatingProjectArenaSize,
  type FloatingProjectCardSize,
} from "@/features/floating-projects/layout";
import { resolveFloatingProjectPhysicsSteps } from "@/features/floating-projects/simulation";

type Axis = "x" | "y";
type Point = Record<Axis, number>;
export type FloatingProjectCardBody = FloatingProjectCardSize & {
  role: FloatingProjectCardRole;
  position: Point;
  half: Point;
  velocity: Point;
  angle: number;
  restAngle: number;
};

export type FloatingProjectDrag = {
  card: FloatingProjectCardBody;
  pointer: Point;
  pending: Point;
};

const EPSILON = 0.0001;
const MAX_THROW_SPEED = 760;

// Sweep along each axis. Only cards strictly ahead can be pushed, so this
// chain ends at the wall after at most three cards. Measure the whole chain
// before moving anything (two cards can block the same wide card).
function sweep(
  cards: FloatingProjectCardBody[],
  card: FloatingProjectCardBody,
  axis: Axis,
  limit: number,
  sign: number,
  distance: number,
  push: boolean,
  commit: boolean,
): number {
  const cross = axis === "x" ? "y" : "x";
  const position = card.position[axis];
  const wall = sign > 0 ? limit - position : position;
  let travel = Math.min(distance, Math.max(0, wall - card.half[axis]));

  for (let i = 0; i < cards.length && travel > EPSILON; i++) {
    const other = cards[i];
    const ahead = (other.position[axis] - position) * sign;
    if (
      ahead <= 0 ||
      Math.abs(other.position[cross] - card.position[cross]) + EPSILON >=
        card.half[cross] + other.half[cross]
    ) {
      continue;
    }

    const gap = Math.max(0, ahead - card.half[axis] - other.half[axis]);
    if (gap >= travel) continue;
    const room = push
      ? sweep(cards, other, axis, limit, sign, travel - gap, true, commit)
      : 0;
    travel = Math.min(travel, gap + room);
  }
  if (commit) card.position[axis] += sign * travel;
  return travel;
}

export function createFloatingProjectWorld(reducedMotion: boolean) {
  const records = new Map<FloatingProjectCardRole, FloatingProjectCardBody>();
  const cards: FloatingProjectCardBody[] = [];
  let arena = { width: 0, height: 0 };
  let maxAngle = 0;
  let columns = false;
  let drag: FloatingProjectDrag | null = null;

  function move(
    card: FloatingProjectCardBody,
    axis: Axis,
    delta: number,
    push: boolean,
  ) {
    if (!delta) return 0;
    const limit = axis === "x" ? arena.width : arena.height;
    const sign = Math.sign(delta);
    let distance = Math.abs(delta);
    if (push) {
      distance = sweep(cards, card, axis, limit, sign, distance, true, false);
    }
    return sign * sweep(cards, card, axis, limit, sign, distance, push, true);
  }

  function rebuild(
    size: FloatingProjectArenaSize,
    sizes: Record<FloatingProjectCardRole, FloatingProjectCardSize>,
    presetId: FloatingProjectLayoutPresetId,
    layout = measureProjectLayout(size.width, sizes),
  ) {
    const wasLandscape = arena.width >= arena.height;
    const isLandscape = size.width >= size.height;
    const preserve =
      cards.length > 0 &&
      columns === layout.columns &&
      isLandscape === wasLandscape;
    const previous = preserve
      ? mapFloatingProjectCards((role) => {
          const card = records.get(role)!;
          return {
            x: card.position.x / arena.width,
            y: card.position.y / arena.height,
            angle: clamp(card.restAngle, layout.maxAngle),
          };
        })
      : null;
    arena = size;
    maxAngle = layout.maxAngle;
    columns = layout.columns;
    const placements = createFloatingProjectCardPlacements(
      arena,
      layout.boxes,
      previous,
      presetId,
      columns,
    );
    drag = null;
    cards.length = 0;
    records.clear();
    for (const role of floatingProjectCardRoles) {
      const { x, y, angle } = placements[role];
      const box = layout.boxes[role];
      const card = {
        role,
        ...sizes[role],
        position: { x, y },
        half: { x: box.width / 2, y: box.height / 2 },
        angle: clamp(angle, maxAngle),
        restAngle: clamp(angle, maxAngle),
        velocity: { x: 0, y: 0 },
      };
      records.set(role, card);
      cards.push(card);
    }
  }

  function advanceDrag(active: FloatingProjectDrag, dt: number) {
    const { card, pending } = active;
    // Consume blocked travel too. Reversing a finger should immediately pull
    // the card away, with no stretched spring or stored impact at the wall.
    const dx = move(card, "x", pending.x, true);
    const dy = move(card, "y", pending.y, true);
    pending.x = pending.y = 0;
    if (reducedMotion) return;

    const mix = 1 - Math.exp(-dt * 36);
    card.velocity.x +=
      (clamp(dx / dt, MAX_THROW_SPEED) - card.velocity.x) * mix;
    card.velocity.y +=
      (clamp(dy / dt, MAX_THROW_SPEED) - card.velocity.y) * mix;
    tilt(card, dt);
  }

  function tilt(card: FloatingProjectCardBody, dt: number) {
    const target = clamp(card.restAngle + card.velocity.x * 0.000045, maxAngle);
    card.angle += (target - card.angle) * (1 - Math.exp(-dt * 14));
    if (Math.abs(card.angle - target) < 0.00001) card.angle = target;
  }

  function step(timestamp: number, deltaMs: number) {
    const steps = resolveFloatingProjectPhysicsSteps(deltaMs);
    if (!steps.count) return;
    if (drag) {
      advanceDrag(drag, (steps.count * steps.deltaMs) / 1000);
      return;
    }
    if (reducedMotion) return;

    const dt = steps.deltaMs / 1000;
    const friction = Math.exp(-dt * 6.5);
    for (let i = 0; i < steps.count; i++) {
      const t = timestamp / 1000 - (steps.count - 1 - i) * dt;
      for (const card of cards) {
        const { velocity } = card;
        // Let the preview float. Type and controls settle after a throw so
        // the compositor doesn't continually resample the text.
        const floats = card.role === "media";
        let dx = velocity.x * dt;
        let dy = velocity.y * dt;
        if (floats) {
          dx += Math.sin(t * 0.58 + 0.63) * 1.4 * dt;
          dy += Math.cos(t * 0.47 + 0.88) * 1.1 * dt;
        } else if (!dx && !dy && !card.angle) {
          continue;
        }
        const x = move(card, "x", dx, Math.abs(velocity.x) > 8);
        const y = move(card, "y", dy, Math.abs(velocity.y) > 8);
        velocity.x =
          Math.abs(x - dx) > EPSILON || Math.abs(velocity.x) < 0.5
            ? 0
            : velocity.x * friction;
        velocity.y =
          Math.abs(y - dy) > EPSILON || Math.abs(velocity.y) < 0.5
            ? 0
            : velocity.y * friction;
        tilt(card, dt);
      }
    }
  }

  return {
    records,
    rebuild,
    step,
    beginDrag(role: FloatingProjectCardRole, pointer: Point) {
      const card = records.get(role);
      if (!card || drag) return null;
      for (const item of cards) item.velocity.x = item.velocity.y = 0;
      drag = { card, pointer, pending: { x: 0, y: 0 } };
      return drag;
    },
    updateDrag(active: FloatingProjectDrag, pointer: Point) {
      if (active !== drag) return;
      active.pending.x += pointer.x - active.pointer.x;
      active.pending.y += pointer.y - active.pointer.y;
      active.pointer = pointer;
    },
    endDrag(active: FloatingProjectDrag, cancelled = false) {
      if (active !== drag) return;
      if (cancelled) {
        active.card.velocity.x = active.card.velocity.y = 0;
      } else if (active.pending.x || active.pending.y) {
        advanceDrag(active, 1 / 60);
      }
      drag = null;
    },
    nudge(role: FloatingProjectCardRole, x: number, y: number) {
      const card = records.get(role);
      if (!card || drag) return;
      card.velocity.x = card.velocity.y = 0;
      move(card, "x", x, true);
      move(card, "y", y, true);
    },
    destroy() {
      drag = null;
      cards.length = 0;
      records.clear();
    },
  };
}

function clamp(value: number, limit: number) {
  return Math.min(limit, Math.max(-limit, value));
}
