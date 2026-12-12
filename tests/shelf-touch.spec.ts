import { expect, test } from "@playwright/test";

import { mediaShelves } from "@/config/media-shelves";

import { scrollToSection, expectNoHorizontalOverflow } from "./helpers";
import { openBookShelf } from "./shelf-helpers";

test(
  "taps show a title without moving the shelf or covering the next heading",
  { tag: "@mobile" },
  async ({ page }) => {
    const { shelf, track, viewport } = await openBookShelf(page);
    const cover = track.locator(".media-shelf__cover").nth(1);
    const caption = shelf.locator(".media-shelf__caption");
    const start = await viewport.evaluate((el) => el.scrollLeft);
    await cover.tap();
    await expect(caption).toHaveText(mediaShelves[0].items[1].title);
    const box = (await caption.boundingBox())!;
    const movies = page.getByRole("heading", { name: "Movies", exact: true });
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    expect(box.y + box.height).toBeLessThan((await movies.boundingBox())!.y);
    await expect(cover).toHaveCSS("transform", "none");
    await cover.tap();
    await expect(caption).toHaveCount(0);
    await cover.tap();
    await expect(caption).toBeVisible();
    await movies.tap();
    await expect(caption).toHaveCount(0);
    expect(await viewport.evaluate((el) => el.scrollLeft)).toBe(start);
  },
);

test(
  "keeps short landscape shelves clear of the progress meter",
  { tag: "@mobile" },
  async ({ page }) => {
    await page.setViewportSize({ width: 594, height: 368 });
    await openBookShelf(page);
    const meterY = (await page.locator(".scroll-meter-shell").boundingBox())!.y;
    const movies = page.locator('[data-media-shelf="movies"]');
    const shows = page.locator('[data-media-shelf="tv-shows"]');
    await movies.getByRole("list").locator(".media-shelf__cover").nth(1).tap();
    const caption = (await movies
      .locator(".media-shelf__caption")
      .boundingBox())!;
    expect(caption.y + caption.height).toBeLessThan(meterY);
    expect((await shows.boundingBox())!.y).toBeGreaterThan(meterY);
    await scrollToSection(page, "media-shelves-stage", 0.5);
    await expect(movies.locator(".media-shelf__caption")).toHaveCount(0);
    // Tap the visible part directly so Playwright doesn't auto-scroll the title into view.
    const cover = (await shows
      .getByRole("list")
      .locator(".media-shelf__cover")
      .first()
      .boundingBox())!;
    expect(cover.y + cover.height).toBeGreaterThan(page.viewportSize()!.height);
    const scroll = await page.evaluate(() => window.scrollY);
    await page.touchscreen.tap(cover.x + cover.width / 2, cover.y + 15);
    const title = (await shows.locator(".media-shelf__caption").boundingBox())!;
    expect(title.y + title.height).toBeLessThan(meterY);
    expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
    await scrollToSection(page, "media-shelves-stage", 1);
    await expect(shows.locator(".media-shelf__caption")).toHaveCount(0);
    const last = (await shows.boundingBox())!;
    expect(last.y).toBeGreaterThan(0);
    expect(last.y + last.height).toBeLessThan(meterY);
    await expectNoHorizontalOverflow(page);
  },
);

test(
  "scrolls the native shelf with touch and leaves vertical gestures to the page",
  { tag: "@mobile" },
  async ({ page }) => {
    const { box, shelf, track, viewport } = await openBookShelf(
      page,
      "no-preference",
    );
    await expect(viewport).toHaveCSS("overflow-x", "auto");
    await track.locator(".media-shelf__cover").first().tap();
    await expect(shelf.locator(".media-shelf__caption")).toBeVisible();
    const startScroll = await viewport.evaluate((el) => el.scrollLeft);

    const session = await page.context().newCDPSession(page);
    const startX = box.x + box.width * 0.68;
    const y = box.y + box.height * 0.45;
    const beforeTouch = (await track.boundingBox())!.x;

    try {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ id: 1, x: startX, y }],
      });

      for (let step = 1; step <= 6; step += 1) {
        await session.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ id: 1, x: startX - step * 8, y }],
        });
      }

      await session.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    } finally {
      await session.detach();
    }

    await expect
      .poll(() => viewport.evaluate((el) => el.scrollLeft))
      .toBeGreaterThan(startScroll + 20);
    await expect(shelf.locator(".media-shelf__caption")).toHaveCount(0);
    expect((await track.boundingBox())!.x).toBeLessThan(beforeTouch - 20);
    await expect(track).toHaveCSS("transform", "none");

    const yBefore = await page.evaluate(() => scrollY);
    const vertical = await page.context().newCDPSession(page);
    try {
      await vertical.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: startX, y }],
      });
      for (let i = 1; i <= 6; i++) {
        await vertical.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x: startX, y: y - i * 10 }],
        });
      }
      await vertical.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    } finally {
      await vertical.detach();
    }
    await expect
      .poll(() => page.evaluate(() => scrollY))
      .toBeGreaterThan(yBefore + 20);
  },
);

test(
  "wraps the native shelf across both catalog boundaries with the keyboard",
  { tag: "@mobile" },
  async ({ page }) => {
    const { track, viewport } = await openBookShelf(page);
    await viewport.focus();
    const atItem = (index: number) =>
      viewport.evaluate((el, index) => {
        const catalog = el.querySelector<HTMLOListElement>(
          "ol:not([aria-hidden])",
        )!;
        const width = catalog.getBoundingClientRect().width;
        const target = (catalog.children[index] as HTMLElement).offsetLeft;
        return Math.abs(el.scrollLeft - width - target) < 2;
      }, index);

    const last = (await track.locator("li").count()) - 1;
    await page.keyboard.press("Home");
    await expect.poll(() => atItem(0)).toBe(true);
    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => atItem(last)).toBe(true);
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => atItem(0)).toBe(true);
    await page.keyboard.press("End");
    await expect.poll(() => atItem(last)).toBe(true);
  },
);
