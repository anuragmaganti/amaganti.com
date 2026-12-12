import { expect, test, type Page } from "@playwright/test";

import { projects, type ProjectEntry } from "../config/projects";
import { openPortfolio, scrollToSection } from "./helpers";

const example = (projects as readonly ProjectEntry[]).find(
  (project) => project.href && project.githubHref,
)!;

async function startTouchTest(page: Page, slug = example.slug) {
  await openPortfolio(page);
  await scrollToSection(page, slug);
  const stage = page.locator("#" + slug);
  const session = await page.context().newCDPSession(page);
  const send = async (
    type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
    ...points: { x: number; y: number }[]
  ) => {
    await session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map((point, id) => ({ ...point, id })),
    });
  };

  const scroll = () => page.evaluate(() => window.scrollY);
  const center = async (selector: string) => {
    const box = (await stage.locator(selector).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  return {
    stage,
    center,
    scroll,
    send,
    drag: stage.locator("[data-dragging]"),
    close: () => session.detach(),
  };
}

test.describe("mobile project gestures", () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== "mobile");
  });

  test("the touch hint appears with the Projects title and clears before the cards", async ({
    page,
  }) => {
    await openPortfolio(page);
    const hint = page.locator("#projects-stage .transform-touch-hint");
    await scrollToSection(page, "projects-stage", 0.8);
    await expect(hint).toBeInViewport();
    await expect(hint).toHaveCSS("opacity", "1");
    await expect(hint).toHaveCSS("pointer-events", "none");
    await scrollToSection(page, projects[0].slug);
    await expect(hint).toHaveCSS("opacity", "0");
  });

  test("vertical and diagonal swipes stay native over text, images and links", async ({
    page,
  }) => {
    const { center, send, drag, scroll, close } = await startTouchTest(page);
    try {
      for (const selector of [
        ".project-card__summary",
        ".project-action--website",
        ".project-card__image",
      ]) {
        await scrollToSection(page, example.slug);
        const { x, y } = await center(selector);
        const before = await scroll();
        await send("touchStart", { x, y });
        for (let i = 1; i <= 5; i++)
          await send("touchMove", { x: x + 10 * i, y: y - 15 * i });
        // Pausing while reading must not take over an existing scroll.
        await page.waitForTimeout(300);
        await expect(drag).toHaveCount(0);
        await send("touchEnd");
        await expect.poll(scroll).toBeGreaterThan(before + 25);
      }
    } finally {
      await close();
    }
  });

  test("a hold picks up body text for vertical dragging, then releases the page", async ({
    page,
  }) => {
    const { stage, center, send, drag, scroll, close } =
      await startTouchTest(page);
    try {
      const copy = stage.locator(".project-float-card--copy");
      const { x, y } = await center(".project-proof:first-child dd");
      const before = await scroll();
      const top = (await copy.boundingBox())!.y;
      await send("touchStart", { x, y });
      await send("touchMove", { x: x + 2, y: y - 2 });
      await expect(copy).toHaveAttribute("data-dragging", "true");
      await send("touchMove", { x, y: y - 32 });
      await expect
        .poll(async () => (await copy.boundingBox())!.y)
        .toBeLessThan(top - 15);
      await send("touchEnd");
      await expect(drag).toHaveCount(0);
      expect(await scroll()).toBe(before);
      await send("touchStart", { x, y });
      await send("touchMove", { x, y: y - 80 });
      await send("touchEnd");
      await expect.poll(scroll).toBeGreaterThan(before + 25);
    } finally {
      await close();
    }
  });

  test("a sideways pull can turn a corner without scrolling", async ({
    page,
  }) => {
    const { stage, center, send, drag, scroll, close } =
      await startTouchTest(page);
    try {
      const media = stage.locator(".project-float-card--media");
      const { x, y } = await center(".project-card__image");
      const before = await scroll();
      await send("touchStart", { x, y });
      await send("touchMove", { x: x - 25, y: y + 2 });
      await expect(media).toHaveAttribute("data-dragging", "true");
      await send("touchMove", { x: x - 25, y: y + 60 });
      await expect
        .poll(async () => (await center(".project-card__image")).x)
        .toBeLessThan(x - 10);
      await expect
        .poll(async () => (await center(".project-card__image")).y)
        .toBeGreaterThan(y + 20);
      await send("touchCancel");
      await expect(drag).toHaveCount(0);
      expect(await scroll()).toBe(before);
    } finally {
      await close();
    }
  });

  test("dragging across an action never follows it, and the next tap still works", async ({
    page,
  }) => {
    const { stage, center, send, drag, scroll, close } =
      await startTouchTest(page);
    try {
      await stage.evaluate((el) => {
        el.addEventListener("click", (event) => {
          const a = (event.target as Element).closest("a");
          if (!a || event.defaultPrevented) return;
          event.preventDefault();
          el.dataset.followed = a.href;
        });
      });
      const { x, y } = await center(
        ".project-action--website .project-action__label",
      );
      const before = await scroll();
      const left = (await center(".project-float-card--actions")).x;
      await send("touchStart", { x, y });
      await send("touchMove", { x: x + 24, y: y - 1 });
      await expect(drag).toHaveAttribute("data-floating-card-role", "actions");
      await send("touchEnd");
      await expect
        .poll(async () => (await center(".project-float-card--actions")).x)
        .toBeGreaterThan(left + 8);
      await expect(drag).toHaveCount(0);
      expect(await scroll()).toBe(before);
      expect(await stage.getAttribute("data-followed")).toBeNull();

      const link = stage.locator(".project-action--website");
      const point = await center(".project-action--website");
      await send("touchStart", point);
      await send("touchMove", { x: point.x + 3, y: point.y + 2 });
      await send("touchEnd");
      await expect(stage).toHaveAttribute(
        "data-followed",
        await link.evaluate((el: HTMLAnchorElement) => el.href),
      );
      await stage.locator(".project-action--source").tap();
      await expect(stage).toHaveAttribute("data-followed", example.githubHref!);
    } finally {
      await close();
    }
  });

  test("a second finger or an interrupted press clears the hold timer and any drag", async ({
    page,
  }) => {
    const { center, send, drag, close } = await startTouchTest(page);
    try {
      const point = await center(".project-card__summary");
      await send("touchStart", point);
      await send("touchCancel");
      await page.waitForTimeout(300);
      await expect(drag).toHaveCount(0);

      await send("touchStart", point);
      await expect(drag).toHaveCount(1);
      await send("touchStart", point, { x: point.x + 70, y: point.y + 20 });
      await expect(drag).toHaveCount(0);
      await send("touchEnd");
    } finally {
      await close();
    }
  });

  test("holding a link or using the native video never picks up a card", async ({
    page,
  }) => {
    const video = (projects as readonly ProjectEntry[]).find(
      (project) => project.video,
    )!;
    const { stage, center, send, drag, close } = await startTouchTest(
      page,
      video.slug,
    );
    try {
      for (const selector of [".project-action--source", "video"]) {
        const { x, y } = await center(selector);
        await send("touchStart", { x, y });
        await page.waitForTimeout(320);
        await expect(drag).toHaveCount(0);
        await send("touchMove", { x: x - 35, y });
        await page.waitForTimeout(60);
        await expect(drag).toHaveCount(0);
        await send("touchCancel");
      }
      const media = stage.locator(".project-float-card--media");
      const box = (await media.boundingBox())!;
      const x = box.x + box.width + 12;
      const y = box.y + box.height / 2;
      await send("touchStart", { x, y });
      await expect(media).toHaveAttribute("data-dragging", "true");
      await send("touchMove", { x, y: y + 20 });
      await expect
        .poll(async () => (await media.boundingBox())!.y)
        .toBeGreaterThan(box.y + 10);
      await send("touchEnd");
    } finally {
      await close();
    }
  });
});
