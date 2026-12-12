import type { FloatingProjectCardRole } from "./config";
import type {
  createFloatingProjectWorld,
  FloatingProjectDrag,
} from "./physics-world";

const HOLD_MS = 240;
const TOUCH_SLOP = 9;
const LINK_SLOP = 16;
const SIDEWAYS_RATIO = 1.5;
const VIDEO_EDGE = 24;

type Contact = {
  pointerId: number;
  role: FloatingProjectCardRole;
  element: HTMLElement;
  origin: { x: number; y: number };
  link: HTMLAnchorElement | null;
  drag: FloatingProjectDrag | null;
};

function position(event: PointerEvent) {
  return { x: event.clientX, y: event.clientY };
}

export function attachCardGestures(
  arena: HTMLElement,
  elements: Record<FloatingProjectCardRole, HTMLElement>,
  world: ReturnType<typeof createFloatingProjectWorld>,
  requestFrame: () => void,
) {
  let contact: Contact | null = null;
  let holdTimer = 0;
  let zIndex = 3;
  let draggedLink: HTMLAnchorElement | null = null;

  function finish(cancelled = true) {
    if (!contact) return;
    const { element, pointerId, drag } = contact;
    contact = null;
    window.clearTimeout(holdTimer);
    window.removeEventListener("pointerdown", otherPointer, true);
    window.removeEventListener("scroll", cancel);
    if (!drag) return;

    world.endDrag(drag, cancelled);
    delete element.dataset.dragging;
    if (element.hasPointerCapture(pointerId)) {
      element.releasePointerCapture(pointerId);
    }
    requestFrame();
  }

  function cancel() {
    finish();
  }

  function otherPointer(event: PointerEvent) {
    if (event.pointerId !== contact?.pointerId) cancel();
  }

  function pickUp() {
    if (!contact || contact.drag) return;
    const { element, pointerId, role, origin } = contact;
    window.clearTimeout(holdTimer);
    // The contact can disappear while the hold timer is waiting.
    try {
      element.setPointerCapture(pointerId);
    } catch {
      cancel();
      return;
    }
    contact.drag = world.beginDrag(role, origin);
    if (!contact.drag) {
      element.releasePointerCapture(pointerId);
      cancel();
      return;
    }
    draggedLink = contact.link;
    element.dataset.dragging = "true";
    element.style.zIndex = String(++zIndex);
    requestFrame();
  }

  function pointerDown(event: PointerEvent) {
    if (contact || !event.isPrimary || event.button !== 0) return;
    draggedLink = null;
    const target = event.target as Element;
    let element = target.closest<HTMLElement>("[data-floating-card-role]");
    // Only claim empty space around a video. Its native controls and any
    // neighboring card always win the browser's hit test.
    if (target === arena && elements.media.querySelector("video")) {
      const box = elements.media.getBoundingClientRect();
      if (
        event.clientX >= box.left - VIDEO_EDGE &&
        event.clientX <= box.right + VIDEO_EDGE &&
        event.clientY >= box.top - VIDEO_EDGE &&
        event.clientY <= box.bottom + VIDEO_EDGE
      ) {
        element = elements.media;
      }
    }
    const role = element?.dataset.floatingCardRole as FloatingProjectCardRole;
    if (!element || elements[role] !== element) return;

    const control = target.closest(
      "a, button, input, select, textarea, video, audio, [contenteditable]",
    );
    const touch = event.pointerType === "touch" || event.pointerType === "pen";
    const link =
      control instanceof HTMLAnchorElement && control.matches(".project-action")
        ? control
        : null;
    if (control && !link) return;

    contact = {
      element,
      role,
      origin: position(event),
      pointerId: event.pointerId,
      link,
      drag: null,
    };
    window.addEventListener("pointerdown", otherPointer, true);
    window.addEventListener("scroll", cancel, { passive: true });
    if (touch) {
      // Leave a stationary press on a link to the browser's link menu.
      holdTimer = window.setTimeout(link ? cancel : pickUp, HOLD_MS);
    } else if (link) {
      // Preserve the click target until a mouse drag clears the threshold.
      link.setPointerCapture(event.pointerId);
    } else {
      event.preventDefault();
      pickUp();
    }
  }

  function pointerMove(event: PointerEvent) {
    if (!contact || event.pointerId !== contact.pointerId) return;
    if (!contact.drag) {
      const dx = Math.abs(event.clientX - contact.origin.x);
      const dy = Math.abs(event.clientY - contact.origin.y);
      // Decide once. A scroll can never turn into a drag mid-swipe.
      if (event.pointerType === "mouse") {
        if (Math.max(dx, dy) < 5) return;
      } else {
        if (Math.max(dx, dy) < TOUCH_SLOP) return;
        if (dx < SIDEWAYS_RATIO * dy) return cancel();
        if (contact.link && dx < LINK_SLOP) return;
      }
      pickUp();
    }
    if (!contact?.drag) return;
    world.updateDrag(contact.drag, position(event));
    requestFrame();
  }

  function pointerEnd(event: PointerEvent) {
    if (!contact || contact.pointerId !== event.pointerId) return;
    // Taking capture from a nested image or text node also bubbles a loss.
    if (
      event.type === "lostpointercapture" &&
      contact.drag &&
      event.target !== contact.element
    ) {
      return;
    }
    finish(event.type !== "pointerup");
  }

  // Pointer capture alone cannot stop the browser from starting a pan.
  // Only cancel a committed drag within this project.
  function touchMove(event: TouchEvent) {
    if (!contact) return;
    if (event.touches.length !== 1) return cancel();
    if (contact.drag && event.cancelable) event.preventDefault();
  }

  function click(event: MouseEvent) {
    if (event.detail && draggedLink?.contains(event.target as Node)) {
      event.preventDefault();
      draggedLink = null;
    }
  }

  function contextMenu(event: MouseEvent) {
    if (contact?.drag) event.preventDefault();
    else cancel();
  }

  function keyDown(event: KeyboardEvent) {
    // Arrow keys on a focused video or link belong to that control.
    const card = event.target as HTMLElement;
    const role = card.dataset.floatingCardRole as FloatingProjectCardRole;
    if (elements[role] !== card) return;
    const step = event.shiftKey ? 36 : 12;
    const movement = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }[event.key];
    if (!movement) return;
    event.preventDefault();
    world.nudge(role, movement[0], movement[1]);
    elements[role].style.zIndex = String(++zIndex);
    requestFrame();
  }

  const listeners = new AbortController();
  const { signal } = listeners;
  arena.addEventListener("touchmove", touchMove, { passive: false, signal });
  arena.addEventListener("pointerdown", pointerDown, { signal });
  arena.addEventListener("pointermove", pointerMove, { signal, passive: true });
  arena.addEventListener("pointerup", pointerEnd, { signal });
  arena.addEventListener("pointercancel", pointerEnd, { signal });
  arena.addEventListener("lostpointercapture", pointerEnd, { signal });
  arena.addEventListener("click", click, { signal, capture: true });
  arena.addEventListener("contextmenu", contextMenu, { signal });
  arena.addEventListener("keydown", keyDown, { signal });
  window.addEventListener("blur", cancel, { signal });
  document.addEventListener("visibilitychange", cancel, { signal });

  return {
    cancel,
    get dragging() {
      return Boolean(contact?.drag);
    },
    destroy() {
      cancel();
      listeners.abort();
    },
  };
}
