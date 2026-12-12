import { expect, test } from "@playwright/test";

import { mediaShelves } from "@/config/media-shelves";

import { openBookShelf } from "./shelf-helpers";

test(
  "wraps a shelf seamlessly in both directions",
  { tag: "@desktop" },
  async ({ page }) => {
    const { box, viewport } = await openBookShelf(page);

    const drag = async (from: number, to: number) => {
      await page.mouse.move(
        box.x + box.width * from,
        box.y + box.height * 0.45,
      );
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * to, box.y + box.height * 0.45, {
        steps: 5,
      });
      await page.mouse.up();
      await page.waitForTimeout(60);
    };
    const readLoopState = () =>
      viewport.evaluate((element) => {
        const viewportRect = element.getBoundingClientRect();
        const items = Array.from(
          element.querySelectorAll<HTMLElement>(".media-shelf__item"),
        );
        const visibleItems = items
          .map((item) => ({
            catalogIndex: Number(item.dataset.mediaItemIndex),
            rect: item.getBoundingClientRect(),
          }))
          .filter(
            ({ rect }) =>
              rect.right > viewportRect.left && rect.left < viewportRect.right,
          )
          .sort((first, second) => first.rect.left - second.rect.left);
        const consecutive = visibleItems.slice(1).every((item, index) => {
          const previous = visibleItems[index];

          return (
            item.catalogIndex === (previous.catalogIndex + 1) % items.length
          );
        });
        return {
          consecutive,
          loopedSlides: items.filter(
            (item) =>
              item.style.transform &&
              !item.style.transform.includes("translate3d(0px"),
          ).length,
          uncoveredEdge: Math.max(
            visibleItems[0].rect.left - viewportRect.left,
            viewportRect.right - visibleItems.at(-1)!.rect.right,
          ),
          visibleCount: visibleItems.length,
        };
      });

    let forwardLoopedSlides = 0;
    for (let index = 0; index < 6; index += 1) {
      await drag(0.72, 0.28);
      forwardLoopedSlides = Math.max(
        forwardLoopedSlides,
        (await readLoopState()).loopedSlides,
      );
    }
    await page.waitForTimeout(220);
    const forwardState = await readLoopState();

    let reverseLoopedSlides = 0;
    for (let index = 0; index < 6; index += 1) {
      await drag(0.28, 0.72);
      reverseLoopedSlides = Math.max(
        reverseLoopedSlides,
        (await readLoopState()).loopedSlides,
      );
    }
    await page.waitForTimeout(220);
    const reverseState = await readLoopState();

    for (const state of [forwardState, reverseState]) {
      expect(state.consecutive).toBe(true);
      expect(state.uncoveredEdge).toBeLessThan(1);
      expect(state.visibleCount).toBeGreaterThanOrEqual(2);
    }
    expect(forwardLoopedSlides).toBeGreaterThan(0);
    expect(reverseLoopedSlides).toBeGreaterThan(0);
  },
);

test(
  "continues a fast shelf drag with inertia without trapping vertical scroll",
  { tag: "@desktop" },
  async ({ page }) => {
    const { box, track } = await openBookShelf(page, "no-preference");
    const y = box.y + box.height * 0.45;
    const beforeDrag = (await track.boundingBox())!.x;
    await page.mouse.move(box.x + box.width * 0.72, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.34, y, { steps: 4 });
    const duringDrag = (await track.boundingBox())!.x;
    await page.mouse.up();
    expect(beforeDrag - duringDrag).toBeGreaterThan(20);

    // The transform wraps once per catalog. A full lap can end at the
    // original offset, so measure forward travel between consecutive frames.
    const distances = await track.evaluate(async (element) => {
      const lap = Array.from(element.children).reduce(
        (width, slide) => width + slide.getBoundingClientRect().width,
        0,
      );
      const samples: number[] = [];
      let previous = element.getBoundingClientRect().left;
      for (let frame = 0; frame < 8; frame++) {
        await new Promise(requestAnimationFrame);
        const current = element.getBoundingClientRect().left;
        const delta = previous - current;
        samples.push(delta < -lap / 2 ? delta + lap : delta);
        previous = current;
      }
      return samples;
    });
    expect(distances.filter((delta) => delta > 0.5).length).toBeGreaterThan(2);
    expect(
      distances.reduce((sum, distance) => sum + distance, 0),
    ).toBeGreaterThan(4);

    const pageScrollBefore = await page.evaluate(() => window.scrollY);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 180);
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(pageScrollBefore + 20);
  },
);

for (const holdMs of [0, 1000]) {
  test(
    holdMs
      ? "holding the shelf still before release stops the coast"
      : "a slow drag coasts even when the browser processes its release late",
    { tag: "@desktop" },
    async ({ page }) => {
      const { box, track } = await openBookShelf(page, "no-preference");
      const startX = Math.round(box.x + box.width * 0.62);
      const y = Math.round(box.y + box.height * 0.45);

      // Replay a 48 px drag at a known speed independent of the runner.
      // Leave room after navigation for every event, including the queue delay.
      const steps = 12;
      const intervalMs = 70;
      const queueMs = 600;
      const historyMs = steps * intervalMs + holdMs + queueMs;
      await page.waitForFunction(
        (duration) => performance.now() > duration,
        historyMs,
      );
      const start = Date.now() - historyMs;
      const session = await page.context().newCDPSession(page);
      const send = (
        type: "mousePressed" | "mouseMoved" | "mouseReleased",
        step: number,
      ) =>
        session.send("Input.dispatchMouseEvent", {
          type,
          button: "left",
          buttons: type === "mouseReleased" ? 0 : 1,
          x: startX - step * 4,
          y,
          timestamp:
            (start +
              step * intervalMs +
              (type === "mouseReleased" ? holdMs : 0)) /
            1000,
        });
      const left = () =>
        track.evaluate((element) => element.getBoundingClientRect().left);
      try {
        const before = await left();
        await send("mousePressed", 0);
        for (let step = 1; step <= steps; step++) {
          await send("mouseMoved", step);
        }
        const release = await left();
        expect(before - release).toBeCloseTo(48, 0);
        await send("mouseReleased", steps);
        if (holdMs) {
          await track.evaluate(async () => {
            for (let i = 0; i < 8; i++) {
              await new Promise(requestAnimationFrame);
            }
          });
          expect(await left()).toBeCloseTo(release, 1);
        } else {
          await expect
            .poll(async () => release - (await left()))
            .toBeGreaterThan(1);
        }
      } finally {
        await session.detach();
      }
    },
  );
}

test(
  "maps tiny shelf pointer and wheel deltas directly to the rail",
  { tag: "@desktop" },
  async ({ page }) => {
    const { box, track } = await openBookShelf(page);

    const readTrackX = () =>
      track.evaluate(
        (element) => new DOMMatrix(getComputedStyle(element).transform).m41,
      );
    const startX = box.x + box.width * 0.6;
    const y = box.y + box.height * 0.45;

    await page.mouse.move(startX, y);
    await page.mouse.down();
    const pointerPositions: number[] = [];

    for (let step = 1; step <= 6; step += 1) {
      await page.mouse.move(startX - step * 2, y);
      pointerPositions.push(await readTrackX());
    }

    await page.mouse.up();

    for (let index = 1; index < pointerPositions.length; index += 1) {
      expect(pointerPositions[index]).toBeLessThan(
        pointerPositions[index - 1] - 1,
      );
    }

    const beforeWheel = await readTrackX();
    await page.mouse.wheel(2, 0);
    const afterWheel = await readTrackX();

    expect(afterWheel).toBeLessThan(beforeWheel - 1);
  },
);

test(
  "lifts a cover on hover and steps through the shelf in either direction",
  { tag: "@desktop" },
  async ({ page }) => {
    const { shelf, track } = await openBookShelf(page, "no-preference");
    const cover = track.locator(".media-shelf__cover").nth(1);
    const caption = shelf.locator(".media-shelf__caption");
    const before = (await cover.boundingBox())!;
    await cover.hover();
    await expect(caption).toHaveText(mediaShelves[0].items[1].title);
    await expect
      .poll(async () => (await cover.boundingBox())!.y)
      .toBeLessThan(before.y - 4);
    await page.keyboard.press("Escape");
    await expect(caption).toHaveCount(0);

    const first = track.locator(".media-shelf__artwork").first();
    const start = (await first.boundingBox())!.x;
    await shelf.getByRole("button", { name: "Next books" }).click();
    await expect
      .poll(async () => Math.abs((await cover.boundingBox())!.x - start))
      .toBeLessThan(1);
    await shelf.getByRole("button", { name: "Previous books" }).click();
    await expect
      .poll(async () => Math.abs((await first.boundingBox())!.x - start))
      .toBeLessThan(1);
  },
);

test(
  "supports shelf keyboard navigation without persistent controls",
  { tag: "@desktop" },
  async ({ page }) => {
    const { shelf, track, viewport } = await openBookShelf(page);
    const controls = shelf.locator(".media-shelf__controls");
    await expect(controls).toHaveCSS("opacity", "0");
    await viewport.focus();
    await expect(controls).toHaveCSS("opacity", "1");
    await page.keyboard.press("Home");
    await expect
      .poll(() =>
        viewport.evaluate((element) => {
          const viewportRect = element.getBoundingClientRect();
          const firstItem = element.querySelector<HTMLElement>(
            '[data-media-item-index="0"]',
          )!;
          const firstRect = firstItem.getBoundingClientRect();

          return (
            firstRect.right > viewportRect.left &&
            firstRect.left < viewportRect.right
          );
        }),
      )
      .toBe(true);

    const beforeArrow = (await track.boundingBox())!.x;
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(async () => Math.abs((await track.boundingBox())!.x - beforeArrow))
      .toBeGreaterThan(100);

    const finalCatalogIndex =
      mediaShelves.find((candidate) => candidate.id === "books")!.items.length -
      1;
    await page.keyboard.press("End");
    await expect
      .poll(() =>
        viewport.evaluate((element, itemIndex) => {
          const viewportRect = element.getBoundingClientRect();
          const finalItem = element.querySelector<HTMLElement>(
            `[data-media-item-index="${itemIndex}"]`,
          )!;
          const finalRect = finalItem.getBoundingClientRect();

          return (
            finalRect.right > viewportRect.left &&
            finalRect.left < viewportRect.right
          );
        }, finalCatalogIndex),
      )
      .toBe(true);
  },
);

test(
  "disables post-release shelf inertia for reduced motion",
  { tag: "@desktop" },
  async ({ page }) => {
    const { box, track } = await openBookShelf(page);

    await page.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.45);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.34, box.y + box.height * 0.45, {
      steps: 3,
    });
    await page.mouse.up();

    await page.waitForTimeout(80);
    const settledPosition = (await track.boundingBox())!.x;
    await page.waitForTimeout(180);
    const stablePosition = (await track.boundingBox())!.x;

    expect(stablePosition).toBeCloseTo(settledPosition, 0);
  },
);
