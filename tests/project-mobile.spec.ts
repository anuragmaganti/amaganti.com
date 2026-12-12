import { expect, test } from "@playwright/test";

import { projects, type ProjectEntry } from "@/config/projects";

import {
  openPortfolio,
  scrollToSection,
  expectNoHorizontalOverflow,
} from "./helpers";

test(
  "keeps short-screen projects draggable in the page flow after resizing",
  { tag: "@mobile" },
  async ({ page }) => {
    await openPortfolio(page);
    for (const [width, height] of [
      [320, 568],
      [667, 375],
      [382, 580],
      [594, 368],
      [669, 867],
      [880, 440],
      [951, 585],
      [385, 571],
      [768, 1024],
      [1024, 768],
    ]) {
      const viewport = { width, height };
      await page.setViewportSize(viewport);
      await expectNoHorizontalOverflow(page);
      for (const project of projects) {
        const arena = page.locator(`#${project.slug} .project-float-arena`);
        await expect(
          arena.locator(".project-float-card[tabindex='0']"),
        ).toHaveCount(3);
        await expect(arena.locator(".project-float-card button")).toHaveCount(
          0,
        );
        await expect
          .poll(
            () =>
              arena.evaluate((arena) => {
                const bounds = arena.getBoundingClientRect();
                const cards = Array.from(
                  arena.querySelectorAll(".project-float-card"),
                  (el) => el.getBoundingClientRect(),
                );
                const actions = arena.querySelector(
                  ".project-float-card--actions",
                )!;
                const panel = actions.getBoundingClientRect();
                const controls = Array.from(
                  actions.querySelectorAll("a, button"),
                  (el) => el.getBoundingClientRect(),
                );
                function fitInside(boxes: DOMRect[], parent: DOMRect) {
                  return boxes.every(
                    (box, index) =>
                      box.left >= parent.left - 0.5 &&
                      box.right <= parent.right + 0.5 &&
                      box.top >= parent.top - 0.5 &&
                      box.bottom <= parent.bottom + 0.5 &&
                      boxes
                        .slice(index + 1)
                        .every(
                          (other) =>
                            box.right <= other.left + 0.5 ||
                            box.left >= other.right - 0.5 ||
                            box.bottom <= other.top + 0.5 ||
                            box.top >= other.bottom - 0.5,
                        ),
                  );
                }
                return (
                  fitInside(cards, bounds) &&
                  fitInside(controls, panel) &&
                  controls.every(
                    ({ width, height }) => Math.min(width, height) >= 44,
                  )
                );
              }),
            { message: project.slug + " at " + width },
          )
          .toBe(true);
      }
    }
  },
);

test(
  "touch can push a card to the wall, hold, reverse and resume scrolling",
  { tag: "@mobile" },
  async ({ page }) => {
    await openPortfolio(page, { reducedMotion: "no-preference" });
    const cdp = await page.context().newCDPSession(page);
    const arena = page.locator(`#${projects[0].slug} .project-float-arena`);
    const media = arena.locator('[data-floating-card-role="media"]');
    const touch = (
      type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
      x = 0,
      y = 0,
    ) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints:
          type === "touchEnd" || type === "touchCancel"
            ? []
            : [{ x, y, id: 1 }],
      });

    try {
      for (const [width, height] of [
        [390, 844],
        [382, 580],
        [594, 368],
        [669, 867],
        [951, 585],
      ]) {
        await page.setViewportSize({ width, height });
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
        );
        await scrollToSection(page, projects[0].slug);
        const before = await page.evaluate(() => scrollY);
        const box = (await media.boundingBox())!;
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        const end = Math.min(height - 12, y + height * 0.55);
        await touch("touchStart", x, y);
        await expect(arena.locator("[data-dragging]")).toHaveCount(1);
        for (let i = 1; i <= 8; i++) {
          await touch("touchMove", x, y + ((end - y) * i) / 8);
        }
        await page.waitForTimeout(350);
        const held = await arena.evaluate(async (element) => {
          const cards = [...element.querySelectorAll(".project-float-card")];
          let gap = Infinity;
          let movement = 0;
          const start = cards.map((card) => card.getBoundingClientRect());
          for (let i = 0; i < 12; i++) {
            await new Promise(requestAnimationFrame);
            const boxes = cards.map((card) => card.getBoundingClientRect());
            boxes.forEach((box, index) => {
              movement = Math.max(
                movement,
                Math.abs(box.y - start[index].y),
                Math.abs(box.x - start[index].x),
              );
              for (const other of boxes.slice(index + 1)) {
                gap = Math.min(
                  gap,
                  Math.max(
                    other.x - box.right,
                    box.x - other.right,
                    other.y - box.bottom,
                    box.y - other.bottom,
                  ),
                );
              }
            });
          }
          return { gap, movement, y: start[0].y };
        });
        expect(held.gap).toBeGreaterThan(2);
        expect(held.movement).toBeLessThan(1);
        await touch("touchMove", x, end - 30);
        await expect
          .poll(async () => (await media.boundingBox())!.y)
          .toBeLessThan(held.y - 5);
        await touch(width === 382 ? "touchCancel" : "touchEnd");
        await expect(arena.locator("[data-dragging]")).toHaveCount(0);
        expect(await page.evaluate(() => scrollY)).toBe(before);
      }

      const copy = (await arena
        .locator(".project-float-card--copy")
        .boundingBox())!;
      const start = await page.evaluate(() => scrollY);
      await touch("touchStart", copy.x + 40, copy.y + 240);
      for (let i = 1; i <= 6; i++) {
        await touch("touchMove", copy.x + 40, copy.y + 240 - i * 28);
      }
      await touch("touchEnd");
      await expect
        .poll(() => page.evaluate(() => scrollY))
        .toBeGreaterThan(start + 40);
      await expect(arena.locator("[data-dragging]")).toHaveCount(0);
    } finally {
      await cdp.detach();
    }
  },
);

test(
  "keeps the current project in view through a fold and rotation",
  { tag: "@mobile" },
  async ({ page }) => {
    await openPortfolio(page);
    const section = page.locator("#" + projects[2].slug);
    await scrollToSection(page, projects[2].slug);
    for (const [width, height] of [
      [382, 580],
      [594, 368],
      [669, 867],
      [951, 585],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
          ),
      );
      await expect
        .poll(async () => Math.abs((await section.boundingBox())!.y), {
          message: "Project position at width " + width,
        })
        .toBeLessThan(5);
    }
  },
);

test(
  "the theme switch leaves actions reachable and the video fills its card",
  { tag: "@mobile" },
  async ({ page }) => {
    await page.setViewportSize({ width: 951, height: 585 });
    await openPortfolio(page);
    await scrollToSection(page, projects[0].slug);
    const actions = page.locator(
      `#${projects[0].slug} [data-floating-card-role="actions"]`,
    );
    await actions.evaluate((card) => {
      for (const key of ["ArrowRight", "ArrowDown"]) {
        for (let i = 0; i < 30; i++) {
          card.dispatchEvent(
            new KeyboardEvent("keydown", {
              key,
              shiftKey: true,
              bubbles: true,
            }),
          );
        }
      }
    });
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    await expect(actions).toBeInViewport();
    expect(
      await actions.evaluate((card) => {
        const r = card.getBoundingClientRect();
        return card.contains(
          document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
        );
      }),
    ).toBe(true);
    const videoProject = (projects as readonly ProjectEntry[]).find(
      (project) => project.video,
    )!;
    await scrollToSection(page, videoProject.slug);
    const videoCard = page.locator(
      `#${videoProject.slug} [data-floating-card-role="media"]`,
    );
    expect(
      await videoCard.evaluate((card) => {
        const media = card.getBoundingClientRect();
        const video = card.querySelector("video")!.getBoundingClientRect();
        return (
          video.width >= media.width - 1 && video.height >= media.height - 1
        );
      }),
    ).toBe(true);
  },
);
