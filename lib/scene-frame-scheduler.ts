import { cancelFrame, frame, type FrameData } from "motion";

import { clamp, lerp } from "@/lib/math";

export type SceneFrameState = {
  timestamp: number;
  deltaMs: number;
  scrollY: number;
  scrollVelocityY: number;
};

type SceneFrameTask = (frame: SceneFrameState) => void;

type SceneFrameTaskOptions = {
  phase: "update" | "preRender";
  runOnScroll?: boolean;
  runOnResize?: boolean;
};

export type SceneFrameTaskController = {
  request: () => void;
  setContinuous: (continuous: boolean) => void;
  dispose: () => void;
};

type SceneFrameTaskRecord = {
  callback: SceneFrameTask;
  process: (data: FrameData) => void;
  phase: SceneFrameTaskOptions["phase"];
  runOnScroll: boolean;
  runOnResize: boolean;
  continuous: boolean;
  scheduled: boolean;
  disposed: boolean;
};

const MAX_SCREEN_VELOCITY = 2400;
const SCROLL_VELOCITY_SMOOTHING = 12;
const tasks = new Set<SceneFrameTaskRecord>();
const sampledFrame: SceneFrameState = {
  timestamp: 0,
  deltaMs: 0,
  scrollY: 0,
  scrollVelocityY: 0,
};
let listenersAttached = false;
let sampledTimestamp = -1;
let lastTimestamp = 0;

export function registerSceneFrameTask(
  callback: SceneFrameTask,
  options: SceneFrameTaskOptions,
): SceneFrameTaskController {
  ensureListeners();

  const task: SceneFrameTaskRecord = {
    callback,
    process: () => {},
    phase: options.phase,
    runOnScroll: options.runOnScroll ?? false,
    runOnResize: options.runOnResize ?? false,
    continuous: false,
    scheduled: false,
    disposed: false,
  };

  task.process = (data) => {
    if (task.disposed) return;
    if (!task.continuous) task.scheduled = false;
    task.callback(sampleFrame(data));
  };
  tasks.add(task);

  const schedule = () => {
    scheduleTask(task);
  };

  return {
    request: schedule,
    setContinuous(continuous) {
      if (task.disposed || task.continuous === continuous) return;

      cancelFrame(task.process);
      task.scheduled = false;
      task.continuous = continuous;
      if (continuous) schedule();
    },
    dispose() {
      if (task.disposed) return;

      task.disposed = true;
      task.continuous = false;
      task.scheduled = false;
      cancelFrame(task.process);
      tasks.delete(task);
      if (!tasks.size) detachListeners();
    },
  };
}

function sampleFrame(data: FrameData) {
  if (sampledTimestamp === data.timestamp) return sampledFrame;

  const timestamp = data.timestamp;
  const deltaMs = lastTimestamp ? clamp(data.delta, 0, 100) : 0;
  const scrollDeltaMs = lastTimestamp
    ? Math.max(timestamp - lastTimestamp, 0)
    : 0;
  const scrollDeltaSeconds = scrollDeltaMs
    ? clamp(scrollDeltaMs / 1000, 0.001, 0.08)
    : 0;
  const scrollY = window.scrollY;
  const rawScrollVelocityY = scrollDeltaSeconds
    ? clamp(
        (scrollY - sampledFrame.scrollY) / scrollDeltaSeconds,
        -MAX_SCREEN_VELOCITY,
        MAX_SCREEN_VELOCITY,
      )
    : 0;
  const velocityMix = scrollDeltaSeconds
    ? 1 - Math.exp(-scrollDeltaSeconds * SCROLL_VELOCITY_SMOOTHING)
    : 1;

  sampledFrame.timestamp = timestamp;
  sampledFrame.deltaMs = deltaMs;
  sampledFrame.scrollY = scrollY;
  sampledFrame.scrollVelocityY = lerp(
    sampledFrame.scrollVelocityY,
    rawScrollVelocityY,
    velocityMix,
  );
  sampledTimestamp = timestamp;
  lastTimestamp = timestamp;

  return sampledFrame;
}

function scheduleTask(task: SceneFrameTaskRecord) {
  if (task.disposed || task.scheduled) return;
  task.scheduled = true;
  frame[task.phase](task.process, task.continuous);
}

function requestTasks(event: "scroll" | "resize") {
  for (const task of tasks) {
    if (
      (event === "scroll" && task.runOnScroll) ||
      (event === "resize" && task.runOnResize)
    ) {
      scheduleTask(task);
    }
  }
}

const requestScrollTasks = () => requestTasks("scroll");
const requestResizeTasks = () => requestTasks("resize");
const resetFrameSampling = () => {
  sampledTimestamp = -1;
  lastTimestamp = 0;

  sampledFrame.scrollY = window.scrollY;
  sampledFrame.scrollVelocityY = 0;
};

function ensureListeners() {
  if (listenersAttached) return;

  listenersAttached = true;
  resetFrameSampling();
  window.addEventListener("scroll", requestScrollTasks, { passive: true });
  window.addEventListener("resize", requestResizeTasks, { passive: true });
  window.visualViewport?.addEventListener("scroll", requestScrollTasks, {
    passive: true,
  });
  window.visualViewport?.addEventListener("resize", requestResizeTasks, {
    passive: true,
  });
  document.addEventListener("visibilitychange", resetFrameSampling);
}

function detachListeners() {
  if (!listenersAttached) return;

  listenersAttached = false;
  window.removeEventListener("scroll", requestScrollTasks);
  window.removeEventListener("resize", requestResizeTasks);
  window.visualViewport?.removeEventListener("scroll", requestScrollTasks);
  window.visualViewport?.removeEventListener("resize", requestResizeTasks);
  document.removeEventListener("visibilitychange", resetFrameSampling);
  resetFrameSampling();
}
