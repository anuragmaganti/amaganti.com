import { expect, test } from "@playwright/test";

import { mediaShelves } from "@/config/media-shelves";
import { skills } from "@/config/skills";

import { openPortfolio, scrollToSection } from "./helpers";

test("keeps the highlighted skill in view when scrolling forward and back", async ({
  page,
}) => {
  await openPortfolio(page);
  const list = page.locator(".skills-stage__list");
  for (const index of [0, skills.length - 1, 0]) {
    // The Skills list uses the sticky section's available travel.
    await page.locator("#skills-stage").evaluate((section, atEnd) => {
      const { top, height } = section.getBoundingClientRect();
      document.documentElement.style.scrollSnapType = "none";
      window.scrollTo({
        top: scrollY + top + (height - innerHeight) * (atEnd ? 0.94 : 0.06),
        behavior: "instant",
      });
    }, index > 0);
    const item = list.getByText(skills[index].label, { exact: true });
    await expect(item).toHaveCSS("opacity", "1");
    await expect(item).toBeInViewport({ ratio: 1 });
  }
});

test("shelves expose a single catalog each and wrap by keyboard in either direction", async ({
  page,
}) => {
  await openPortfolio(page);
  const section = await scrollToSection(page, "media-shelves-stage");
  for (const { label, items } of mediaShelves) {
    const shelf = section.getByRole("article", { name: label });
    await expect(shelf.getByRole("heading", { name: label })).toBeInViewport();
    await expect(shelf.getByRole("listitem")).toHaveCount(items.length);
  }
  const books = section.locator('[data-media-shelf="books"]');
  const viewport = books.locator(".media-shelf__viewport");
  const covers = books.locator(".media-shelf__cover");
  await covers.nth(1).hover();
  const caption = books.locator(".media-shelf__caption");
  await expect(caption).toHaveText(mediaShelves[0].items[1].title);
  await page.keyboard.press("Escape");
  await expect(caption).toHaveCount(0);
  await viewport.focus();
  await page.keyboard.press("Home");
  await expect(covers.first()).toBeInViewport();
  await page.keyboard.press("ArrowLeft");
  await expect(covers.last()).toBeInViewport();
  await page.keyboard.press("ArrowRight");
  await expect(covers.first()).toBeInViewport();
});

for (const hold of [0, 1000]) {
  test(
    hold
      ? "holding a shelf still stops its momentum"
      : "a slow drag coasts even if the browser processes the release late",
    async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await openPortfolio(page);
      const section = await scrollToSection(page, "media-shelves-stage");
      const viewport = section.locator(
        '[data-media-shelf="books"] .media-shelf__viewport',
      );
      const track = viewport.getByRole("list");
      const box = (await viewport.boundingBox())!;
      const left = async () => (await track.boundingBox())!.x;

      // Replay the same 40px drag with 600ms of input queue delay. Only the
      // pause between the last move and the release should damp the coast.
      const duration = 800;
      const history = duration + hold + 600;
      await page.waitForFunction((ms) => performance.now() > ms, history);
      const start = Date.now() - history;
      const session = await page.context().newCDPSession(page);
      const send = (
        type: "mousePressed" | "mouseMoved" | "mouseReleased",
        dx: number,
        time: number,
      ) =>
        session.send("Input.dispatchMouseEvent", {
          type,
          button: "left",
          buttons: type === "mouseReleased" ? 0 : 1,
          x: box.x + box.width / 2 - dx,
          y: box.y + box.height / 2,
          timestamp: (start + time) / 1000,
        });
      const before = await left();
      await send("mousePressed", 0, 0);
      for (let i = 1; i <= 10; i++) {
        await send("mouseMoved", 4 * i, (duration * i) / 10);
      }
      const release = await left();
      expect(before - release).toBeCloseTo(40, 0);
      await send("mouseReleased", 40, duration + hold);
      await session.detach();
      if (hold) {
        await page.evaluate(async () => {
          for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame);
        });
        expect(await left()).toBeCloseTo(release, 1);
      } else {
        await expect.poll(left).toBeLessThan(release - 1);
      }
    },
  );
}
