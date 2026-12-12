import {
  floatingProjectCardRoles,
  floatingProjectLayoutPresets,
  mapFloatingProjectCards,
  type FloatingProjectCardRole,
  type FloatingProjectLayoutPresetId,
} from "@/features/floating-projects/config";

import { FLOATING_PROJECT_SIMULATION } from "@/features/floating-projects/simulation";

export type FloatingProjectArenaSize = {
  width: number;
  height: number;
};

export type FloatingProjectCardSize = FloatingProjectArenaSize;

export type FloatingProjectCardPlacement = {
  x: number;
  y: number;
  angle: number;
};

export type PreservedFloatingProjectPlacement = FloatingProjectCardPlacement;

export type FloatingProjectCardPlacements = Record<
  FloatingProjectCardRole,
  FloatingProjectCardPlacement
>;

type CardSizes = Record<FloatingProjectCardRole, FloatingProjectCardSize>;

function angleScale(width: number) {
  return width < 540 ? 0.32 : width < 1040 ? 0.55 : 1;
}

function fitsColumns(width: number, boxes: CardSizes) {
  return (
    boxes.copy.width + Math.max(boxes.media.width, boxes.actions.width) + 24 <=
    width
  );
}

// Reserve the whole sweep of the tilt once. A slight change of angle can
// never turn resting contact into penetration, even in a full stack.
export function measureProjectLayout(
  width: number,
  sizes: CardSizes,
  preferColumns = true,
) {
  let maxAngle = FLOATING_PROJECT_SIMULATION.maxCardAngle * angleScale(width);
  const clearance = 5;
  for (const { width: w, height: h } of Object.values(sizes)) {
    maxAngle = Math.min(maxAngle, Math.max(0, (width - clearance - w) / h));
  }
  const boxes = mapFloatingProjectCards((role) => {
    const size = sizes[role];
    return {
      width: Math.min(width, size.width + size.height * maxAngle + clearance),
      height: size.height + size.width * maxAngle + clearance,
    };
  });
  const columns = preferColumns && fitsColumns(width, boxes);
  const minimumHeight = columns
    ? Math.max(
        boxes.copy.height + 36,
        boxes.media.height + boxes.actions.height + 64,
      )
    : boxes.media.height + boxes.copy.height + boxes.actions.height + 44;
  return { boxes, columns, maxAngle, minimumHeight: Math.ceil(minimumHeight) };
}

function separated(
  placements: FloatingProjectCardPlacements,
  boxes: CardSizes,
) {
  return floatingProjectCardRoles.every((role, i) =>
    floatingProjectCardRoles
      .slice(i + 1)
      .every(
        (other) =>
          Math.abs(placements[role].x - placements[other].x) * 2 >=
            boxes[role].width + boxes[other].width ||
          Math.abs(placements[role].y - placements[other].y) * 2 >=
            boxes[role].height + boxes[other].height,
      ),
  );
}

export function createFloatingProjectCardPlacements(
  arena: FloatingProjectArenaSize,
  cardSizes: Record<FloatingProjectCardRole, FloatingProjectCardSize>,
  preserved: Partial<
    Record<FloatingProjectCardRole, PreservedFloatingProjectPlacement>
  > | null,
  presetId: FloatingProjectLayoutPresetId,
  columns = fitsColumns(arena.width, cardSizes),
): FloatingProjectCardPlacements {
  const preset = floatingProjectLayoutPresets[presetId];
  const defaultAngles = {
    media: preset.mediaAngle * angleScale(arena.width),
    copy: 0,
    actions: 0,
  };

  if (preserved) {
    const candidate = mapFloatingProjectCards((role) => {
      const size = cardSizes[role];
      const placement = preserved[role];

      return createBoundedPlacement(
        arena,
        size,
        placement?.x ?? 0.5,
        placement?.y ?? 0.5,
        placement?.angle ?? defaultAngles[role],
      );
    });
    if (separated(candidate, cardSizes)) return candidate;
  }

  if (columns) {
    return createDesktopPlacements(arena, cardSizes, presetId, defaultAngles);
  }

  const cardsHeight = floatingProjectCardRoles.reduce(
    (total, role) => total + cardSizes[role].height,
    0,
  );
  const gap = Math.min(
    preset.stackGap,
    Math.max((arena.height - cardsHeight) / 2, 0),
  );
  const availableSpace = Math.max(arena.height - cardsHeight - gap * 2, 0);
  let cursorY = clamp(
    availableSpace * 0.5 + preset.stackVerticalBias * arena.height,
    0,
    availableSpace,
  );
  const offsetScale = arena.width < 540 ? 0.7 : 1;
  const baseX =
    arena.width < 540
      ? { media: 0.47, copy: 0.52, actions: 0.48 }
      : { media: 0.42, copy: 0.56, actions: 0.45 };

  return mapFloatingProjectCards((role) => {
    const size = cardSizes[role];
    const placement = createBoundedPlacement(
      arena,
      size,
      baseX[role] + preset.stackXOffsets[role] * offsetScale,
      (cursorY + size.height * 0.5) / arena.height,
      defaultAngles[role],
    );

    cursorY += size.height + gap;
    return placement;
  });
}

function createDesktopPlacements(
  arena: FloatingProjectArenaSize,
  cardSizes: Record<FloatingProjectCardRole, FloatingProjectCardSize>,
  presetId: FloatingProjectLayoutPresetId,
  angles: Record<FloatingProjectCardRole, number>,
) {
  const preset = floatingProjectLayoutPresets[presetId];
  const columnWidth = Math.max(cardSizes.media.width, cardSizes.actions.width);
  const space = arena.width - cardSizes.copy.width - columnWidth;
  const gap = Math.min(preset.columnGap, space * 0.65);
  const horizontalSlack = space - gap;
  const leftInset = horizontalSlack * preset.horizontalBalance;
  const copyCenterX = leftInset + cardSizes.copy.width * 0.5;
  const mediaCenterX =
    leftInset + cardSizes.copy.width + gap + columnWidth * 0.5;
  const mediaStackHeight =
    cardSizes.media.height + preset.mediaActionGap + cardSizes.actions.height;
  const mediaStackTop = clamp(
    arena.height * preset.mediaCenterY - cardSizes.media.height * 0.5,
    0,
    Math.max(arena.height - mediaStackHeight, 0),
  );

  return {
    media: createBoundedPlacement(
      arena,
      cardSizes.media,
      mediaCenterX / arena.width,
      (mediaStackTop + cardSizes.media.height * 0.5) / arena.height,
      angles.media,
    ),
    copy: createBoundedPlacement(
      arena,
      cardSizes.copy,
      copyCenterX / arena.width,
      preset.copyCenterY,
      angles.copy,
    ),
    actions: createBoundedPlacement(
      arena,
      cardSizes.actions,
      Math.max(
        mediaCenterX + preset.actionsXShift * arena.width,
        leftInset +
          cardSizes.copy.width +
          gap * 0.5 +
          cardSizes.actions.width * 0.5,
      ) / arena.width,
      (mediaStackTop +
        cardSizes.media.height +
        preset.mediaActionGap +
        cardSizes.actions.height * 0.5) /
        arena.height,
      angles.actions,
    ),
  };
}

function createBoundedPlacement(
  arena: FloatingProjectArenaSize,
  size: FloatingProjectCardSize,
  xRatio: number,
  yRatio: number,
  angle: number,
): FloatingProjectCardPlacement {
  return {
    x: clamp(
      arena.width * xRatio,
      size.width * 0.5,
      Math.max(size.width * 0.5, arena.width - size.width * 0.5),
    ),
    y: clamp(
      arena.height * yRatio,
      size.height * 0.5,
      Math.max(size.height * 0.5, arena.height - size.height * 0.5),
    ),
    angle,
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
