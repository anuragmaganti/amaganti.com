import { expect, test as base, type Locator } from "@playwright/test";

import { mediaShelves } from "@/config/media-shelves";
import { projects } from "@/config/projects";
import { outroLinks } from "@/config/site";
import { particleVisualConfig } from "@/config/visual";

import { openPortfolio, scrollToSection, trackClicks } from "./helpers";

const example = projects.find((project) => "href" in project)!;

type Touch = (
  type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
  x?: number,
  y?: number,
) => Promise<void>;

// A real Chromium gesture lets the browser decide whether to scroll the page.
const test = base.extend<{ touch: Touch }>({
  touch: async ({ page }, run) => {
    const session = await page.context().newCDPSession(page);
    await run(async (type, x = 0, y = 0) => {
      await session.send("Input.dispatchTouchEvent", {
        type,
        touchPoints:
          type === "touchEnd" || type === "touchCancel" ? [] : [{ x, y }],
      });
    });
    await session.detach();
  },
});

test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});

async function center(target: Locator) {
  await expect(target).toBeInViewport();
  const { x, y, width, height } = (await target.boundingBox())!;
  return { x: x + width / 2, y: y + height / 2 };
}

async function swipe(touch: Touch, target: Locator, dx: number, dy: number) {
  const { x, y } = await center(target);
  await touch("touchStart", x, y);
  for (let i = 1; i <= 5; i++) {
    await touch("touchMove", x + (dx * i) / 5, y + (dy * i) / 5);
  }
  await touch("touchEnd");
}

test("rotation keeps the current project anchored and all cards and tap targets clear", async ({
  page,
}) => {
  await openPortfolio(page);
  const current = await scrollToSection(page, example.slug);
  const arenas = page.locator(".project-float-arena");
  await expect(arenas).toHaveCount(projects.length);
  await expect(current.locator(".project-float-arena")).toHaveAttribute(
    "data-active",
    "true",
  );
  for (const [width, height] of [
    [320, 568],
    [594, 368],
    [768, 1024],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(async () => Math.abs((await current.boundingBox())!.y))
      .toBeLessThan(5);
    await expect
      .poll(
        () =>
          arenas.evaluateAll((arenas) => {
            function fits(parent: Element, selector: string, minSize: number) {
              const bounds = parent.getBoundingClientRect();
              const boxes = Array.from(
                parent.querySelectorAll(selector),
                (el) => el.getBoundingClientRect(),
              );
              return (
                boxes.length > 0 &&
                boxes.every(
                  (box, i) =>
                    Math.min(box.width, box.height) >= minSize &&
                    box.left >= bounds.left - 0.5 &&
                    box.right <= bounds.right + 0.5 &&
                    box.top >= bounds.top - 0.5 &&
                    box.bottom <= bounds.bottom + 0.5 &&
                    boxes
                      .slice(i + 1)
                      .every(
                        (other) =>
                          box.right <= other.left + 0.5 ||
                          box.left >= other.right - 0.5 ||
                          box.bottom <= other.top + 0.5 ||
                          box.top >= other.bottom - 0.5,
                      ),
                )
              );
            }
            return arenas
              .filter(
                (arena) =>
                  !fits(arena, ".project-float-card", 1) ||
                  !fits(
                    arena.querySelector('[data-floating-card-role="actions"]')!,
                    "a,button",
                    44,
                  ),
              )
              .map((arena) => arena.closest("section")?.id);
          }),
        { message: "Clipped or overlapping projects at width " + width },
      )
      .toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
});

test("a sideways pull can turn a corner and cancellation releases the page", async ({
  page,
  touch,
}) => {
  await openPortfolio(page);
  const stage = await scrollToSection(page, example.slug);
  const image = stage.locator(".project-card__image");
  const { x, y } = await center(image);
  const scroll = () => page.evaluate(() => scrollY);
  const before = await scroll();
  await touch("touchStart", x, y);
  await touch("touchMove", x - 25, y + 2);
  await expect(stage.locator("[data-dragging]")).toHaveAttribute(
    "data-floating-card-role",
    "media",
  );
  await touch("touchMove", x - 25, y + 60);
  await expect.poll(async () => (await center(image)).x).toBeLessThan(x - 10);
  await expect
    .poll(async () => (await center(image)).y)
    .toBeGreaterThan(y + 20);
  await touch("touchCancel");
  await expect(stage.locator("[data-dragging]")).toHaveCount(0);
  expect(await scroll()).toBe(before);
  await swipe(touch, image, 20, -80);
  await expect.poll(scroll).toBeGreaterThan(before + 25);
});

test("holding text picks up the card and an ordinary swipe scrolls over the same text", async ({
  page,
  touch,
}) => {
  await openPortfolio(page);
  const stage = await scrollToSection(page, example.slug);
  const text = stage.locator(".project-card__summary");
  const scroll = () => page.evaluate(() => scrollY);
  const before = await scroll();
  const { x, y } = await center(text);
  await touch("touchStart", x, y);
  await expect(stage.locator("[data-dragging]")).toHaveAttribute(
    "data-floating-card-role",
    "copy",
  );
  await touch("touchMove", x, y - 40);
  await expect.poll(async () => (await center(text)).y).toBeLessThan(y - 15);
  await touch("touchEnd");
  expect(await scroll()).toBe(before);
  await swipe(touch, text, 0, -80);
  await expect.poll(scroll).toBeGreaterThan(before + 25);
});

test("dragging a project link leaves it available for a deliberate tap", async ({
  page,
  touch,
}) => {
  await openPortfolio(page);
  const stage = await scrollToSection(page, example.slug);
  const link = stage.getByRole("link", { name: example.linkLabel });
  await trackClicks(link);
  const { x, y } = await center(link);
  await touch("touchStart", x, y);
  await touch("touchMove", x + 24, y);
  await expect(stage.locator("[data-dragging]")).toHaveAttribute(
    "data-floating-card-role",
    "actions",
  );
  await touch("touchEnd");
  await expect.poll(async () => (await center(link)).x).toBeGreaterThan(x + 8);
  expect(await link.getAttribute("data-followed")).toBeNull();
  await link.tap();
  await expect(link).toHaveAttribute("data-followed", "true");
});

test("tapping a book shows its title and swiping scrolls the intended axis", async ({
  page,
  touch,
}) => {
  await openPortfolio(page);
  const section = await scrollToSection(page, "media-shelves-stage");
  const shelf = section.locator('[data-media-shelf="books"]');
  const viewport = shelf.locator(".media-shelf__viewport");
  const caption = shelf.locator(".media-shelf__caption");
  await shelf.getByRole("list").locator(".media-shelf__cover").nth(1).tap();
  await expect(caption).toHaveText(mediaShelves[0].items[1].title);
  await expect(caption).toBeInViewport({ ratio: 1 });
  const scroll = () => page.evaluate(() => scrollY);
  const before = await scroll();
  const left = () => viewport.evaluate((el) => el.scrollLeft);
  const initial = await left();
  await swipe(touch, viewport, -80, 0);
  await expect.poll(left).toBeGreaterThan(initial + 20);
  await expect(caption).toHaveCount(0);
  expect(await scroll()).toBe(before);
  await swipe(touch, viewport, 0, -80);
  await expect.poll(scroll).toBeGreaterThan(before + 20);
});

test("the CPU renderer respects the touch budget and cycles back to the portrait", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openPortfolio(page, "cpu");
  const canvas = page.locator(".scene-frame canvas");
  await expect(canvas).toHaveAttribute("data-particle-backend", "cpu");
  await expect(canvas).toHaveAttribute("data-particle-count", /^[1-9]\d*$/);
  expect(
    Number(await canvas.getAttribute("data-particle-count")),
  ).toBeLessThanOrEqual(particleVisualConfig.density.maxTouchCpuPoints);
  const contact = await scrollToSection(page, "outro", 1);
  const cycle = contact.locator(".portrait-cycle");
  const active = contact.locator("[data-sculpture]");
  for (const item of outroLinks) {
    await cycle.tap();
    await expect(active).toHaveText(item.label);
  }
  await cycle.tap();
  await expect(active).toHaveCount(0);
});
