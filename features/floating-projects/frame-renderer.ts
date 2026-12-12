import {
  floatingProjectCardRoles,
  mapFloatingProjectCards,
  type FloatingProjectCardRole,
} from "@/features/floating-projects/config";
import type { FloatingProjectCardBody } from "@/features/floating-projects/physics-world";
import { writeParticleObstacleGeometry } from "@/lib/particle-obstacle-geometry";
import {
  batchParticleObstacleUpdates,
  deactivateParticleObstacle,
  publishParticleObstacle,
  registerParticleObstacle,
  unregisterParticleObstacle,
  type ParticleObstacleEntry,
} from "@/lib/particle-obstacle-store";
import type { SceneFrameState } from "@/lib/scene-frame-scheduler";

type CardObstacleState = {
  entry: ParticleObstacleEntry;
  cornerRadius: number;
  previousCenterX: number;
  previousCenterY: number;
  previousAngle: number;
  previousTimestamp: number;
  velocityX: number;
  velocityY: number;
  angularVelocity: number;
  renderedX: number;
  renderedY: number;
};

const PREWARM_VERTICAL_VIEWPORT_RATIO = 0.55;
const PREWARM_HORIZONTAL_VIEWPORT_RATIO = 0.2;
const MAX_SCREEN_VELOCITY = 2400;
const MAX_SCREEN_ANGULAR_VELOCITY = Math.PI * 1.5;
const MOTION_SMOOTHING = 20;
const STICKY_SCROLL_COUPLING = 0.55;
const WRITE_PHYSICS_DIAGNOSTICS = process.env.NODE_ENV !== "production";

type ArenaMeasurements = {
  valid: boolean;
  scrollY: number;
  left: number;
  top: number;
  cardScale: number;
  scaleX: number;
  scaleY: number;
  cornerScale: number;
};

export function createFloatingProjectFrameRenderer(
  stageId: string,
  arena: HTMLElement,
  elements: Record<FloatingProjectCardRole, HTMLElement>,
) {
  const states = mapFloatingProjectCards<CardObstacleState>((role) => ({
    entry: registerParticleObstacle(`${stageId}:${role}`),
    cornerRadius: readCornerRadius(elements[role]),
    previousCenterX: 0,
    previousCenterY: 0,
    previousAngle: 0,
    previousTimestamp: 0,
    velocityX: 0,
    velocityY: 0,
    angularVelocity: 0,
    renderedX: NaN,
    renderedY: NaN,
  }));
  const measurements: ArenaMeasurements = {
    valid: false,
    scrollY: 0,
    left: 0,
    top: 0,
    cardScale: 1,
    scaleX: 1,
    scaleY: 1,
    cornerScale: 1,
  };

  const measureArena = (scrollY: number) => {
    const bounds = arena.getBoundingClientRect();
    const arenaWidth = arena.clientWidth;
    const arenaHeight = arena.clientHeight;

    measurements.valid = true;
    measurements.scrollY = scrollY;
    measurements.left = bounds.left;
    measurements.top = bounds.top;
    measurements.scaleX = arenaWidth ? bounds.width / arenaWidth : 1;
    measurements.scaleY = arenaHeight ? bounds.height / arenaHeight : 1;
    measurements.cornerScale = Math.min(
      measurements.scaleX,
      measurements.scaleY,
    );
  };

  const deactivate = () => {
    batchParticleObstacleUpdates(() => {
      for (const role of floatingProjectCardRoles) {
        const state = states[role];

        state.previousTimestamp = 0;
        state.velocityX = 0;
        state.velocityY = 0;
        state.angularVelocity = 0;
        state.entry.motion.velocityX = 0;
        state.entry.motion.velocityY = 0;
        state.entry.motion.angularVelocity = 0;
        state.entry.motion.sampledAt = 0;
        deactivateParticleObstacle(state.entry);
      }
    });
  };

  return {
    refreshMeasurements(cardScale: number) {
      for (const role of floatingProjectCardRoles) {
        states[role].cornerRadius = readCornerRadius(elements[role]);
        states[role].renderedX = NaN;
      }
      measurements.cardScale = cardScale;
      measurements.valid = false;
      measureArena(window.scrollY);
    },
    render(
      records: Map<FloatingProjectCardRole, FloatingProjectCardBody>,
      frame: SceneFrameState,
    ) {
      if (!records.size) return;

      if (!measurements.valid || frame.scrollY !== measurements.scrollY) {
        measureArena(frame.scrollY);
      }

      const viewportWidth = Math.max(window.innerWidth, 1);
      const viewportHeight = Math.max(window.innerHeight, 1);
      const dpr = window.devicePixelRatio || 1;

      batchParticleObstacleUpdates(() => {
        for (const record of records.values()) {
          const { role, width, height } = record;
          const element = elements[role];
          const state = states[role];
          const layoutWidth = width / measurements.cardScale;
          const layoutHeight = height / measurements.cardScale;
          let x = record.position.x - layoutWidth * 0.5;
          let y = record.position.y - layoutHeight * 0.5;
          if (!record.angle && !record.velocity.x && !record.velocity.y) {
            // Align the scaled top-left edge in document coordinates.
            const left = measurements.left + record.position.x - width / 2;
            const top =
              measurements.top +
              measurements.scrollY +
              record.position.y -
              height / 2;
            x += Math.round(left * dpr) / dpr - left;
            y += Math.round(top * dpr) / dpr - top;
          }
          const centerX =
            measurements.left + (x + layoutWidth * 0.5) * measurements.scaleX;
          const centerY =
            measurements.top + (y + layoutHeight * 0.5) * measurements.scaleY;

          if (
            state.renderedX !== x ||
            state.renderedY !== y ||
            state.previousAngle !== record.angle
          ) {
            state.renderedX = x;
            state.renderedY = y;
            element.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${record.angle}rad) scale(${measurements.cardScale})`;
            if (WRITE_PHYSICS_DIAGNOSTICS) {
              element.dataset.physicsX = record.position.x.toFixed(2);
              element.dataset.physicsY = record.position.y.toFixed(2);
              element.dataset.physicsAngle = record.angle.toFixed(6);
            }
          }

          writeParticleObstacleGeometry(
            state.entry.geometry,
            centerX,
            centerY,
            width * measurements.scaleX,
            height * measurements.scaleY,
            record.angle,
            state.cornerRadius *
              measurements.cardScale *
              measurements.cornerScale,
          );
          updateObstacleMotion(state, frame, centerX, centerY, record.angle);
          publishParticleObstacle(
            state.entry,
            getViewportApproachStrength(
              state.entry,
              viewportWidth,
              viewportHeight,
            ),
          );
        }
      });
    },
    deactivate,
    destroy() {
      batchParticleObstacleUpdates(() => {
        for (const role of floatingProjectCardRoles) {
          unregisterParticleObstacle(states[role].entry);
        }
      });
    },
  };
}

function updateObstacleMotion(
  state: CardObstacleState,
  frame: SceneFrameState,
  centerX: number,
  centerY: number,
  angle: number,
) {
  const deltaSeconds = state.previousTimestamp
    ? Math.max((frame.timestamp - state.previousTimestamp) / 1000, 0.001)
    : 0;
  const velocityLerp = deltaSeconds
    ? 1 - Math.exp(-deltaSeconds * MOTION_SMOOTHING)
    : 1;
  const rawVelocityX = deltaSeconds
    ? clamp(
        (centerX - state.previousCenterX) / deltaSeconds,
        -MAX_SCREEN_VELOCITY,
        MAX_SCREEN_VELOCITY,
      )
    : 0;
  const rawVelocityY = deltaSeconds
    ? clamp(
        (centerY - state.previousCenterY) / deltaSeconds,
        -MAX_SCREEN_VELOCITY,
        MAX_SCREEN_VELOCITY,
      )
    : 0;
  const rawAngularVelocity = deltaSeconds
    ? clamp(
        normalizeAngle(angle - state.previousAngle) / deltaSeconds,
        -MAX_SCREEN_ANGULAR_VELOCITY,
        MAX_SCREEN_ANGULAR_VELOCITY,
      )
    : 0;

  state.velocityX = lerp(state.velocityX, rawVelocityX, velocityLerp);
  state.velocityY = lerp(state.velocityY, rawVelocityY, velocityLerp);
  state.angularVelocity = lerp(
    state.angularVelocity,
    rawAngularVelocity,
    velocityLerp,
  );

  const scrollVelocityY = -frame.scrollVelocityY;
  const cardMovementShare = clamp(
    Math.abs(state.velocityY) / (Math.abs(scrollVelocityY) + 1),
    0,
    1,
  );
  const stickyCurrentY =
    scrollVelocityY * (1 - cardMovementShare) * STICKY_SCROLL_COUPLING;

  state.entry.motion.velocityX = state.velocityX;
  state.entry.motion.velocityY = clamp(
    state.velocityY + stickyCurrentY,
    -MAX_SCREEN_VELOCITY,
    MAX_SCREEN_VELOCITY,
  );
  state.entry.motion.angularVelocity = state.angularVelocity;
  state.entry.motion.sampledAt = frame.timestamp;
  state.previousCenterX = centerX;
  state.previousCenterY = centerY;
  state.previousAngle = angle;
  state.previousTimestamp = frame.timestamp;
}

function getViewportApproachStrength(
  entry: ParticleObstacleEntry,
  viewportWidth: number,
  viewportHeight: number,
) {
  const horizontalDistance = getViewportDistance(
    entry.geometry.bounds.left,
    entry.geometry.bounds.right,
    viewportWidth,
  );
  const verticalDistance = getViewportDistance(
    entry.geometry.bounds.top,
    entry.geometry.bounds.bottom,
    viewportHeight,
  );
  const normalizedDistance = Math.max(
    horizontalDistance / (viewportWidth * PREWARM_HORIZONTAL_VIEWPORT_RATIO),
    verticalDistance / (viewportHeight * PREWARM_VERTICAL_VIEWPORT_RATIO),
  );
  const approach = clamp(1 - normalizedDistance, 0, 1);

  return approach * approach * (3 - 2 * approach);
}

function getViewportDistance(start: number, end: number, viewportSize: number) {
  if (end < 0) return -end;
  if (start > viewportSize) return start - viewportSize;
  return 0;
}

function readCornerRadius(element: HTMLElement) {
  const radius = Number.parseFloat(
    window.getComputedStyle(element).borderTopLeftRadius,
  );
  return Number.isFinite(radius) ? radius : 0;
}

function normalizeAngle(angle: number) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function lerp(start: number, end: number, progress: number) {
  return start + (end - start) * progress;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
