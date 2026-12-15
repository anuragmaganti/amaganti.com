import { test, expect } from "@playwright/test";
import { outroLinks } from "@/config/site";
import { openPortfolio, scrollToSection } from "./helpers";

test("reads the four chapters in either direction without overlapping copy", async ({
  page,
}) => {
  await openPortfolio(page, { reducedMotion: "no-preference" });
  const about = page.locator("#about-stage");
  expect(
    await about.evaluate((el) => el.clientHeight / innerHeight),
  ).toBeCloseTo(4.8, 1);
  for (const i of [0, 1, 2, 3, 2, 1, 0]) {
    await about.evaluate(
      (el, start) => {
        document.documentElement.style.cssText =
          "scroll-behavior:auto;scroll-snap-type:none";
        window.scrollTo(
          0,
          el.getBoundingClientRect().top + scrollY + el.clientHeight * start,
        );
      },
      0.22 + i * 0.18,
    );
    const copy = about.locator("p").nth(i);
    await expect(copy).toHaveCSS("opacity", "1");
    await expect(copy).toBeInViewport({ ratio: 1 });
    await expect(about.locator("p:visible")).toHaveCount(1);
  }
});
test("retargets contact sculptures and restores the portrait", async ({
  page,
}, info) => {
  await openPortfolio(page, { reducedMotion: "no-preference" });
  await scrollToSection(page, "outro", 1);
  const active = page.locator("[data-sculpture]");
  const touch = info.project.name === "mobile";
  const cycle = page.locator(".portrait-cycle");
  for (const item of outroLinks) {
    const link = page.getByRole("link", { name: item.label, exact: true });
    if (touch) await cycle.tap();
    else await link.hover();
    await expect(active).toHaveText(item.label);
    await expect(link).toHaveAttribute("href", item.href);
  }
  if (touch) await cycle.tap();
  else await page.mouse.move(10, 10);
  await expect(active).toHaveCount(0);
  await page.keyboard.press("Tab");
  const link = page.locator(".outro-contact-label").first();
  await link.focus();
  await expect(active).toHaveText("GitHub");
  await scrollToSection(page, "media-shelves-stage");
  await expect(active).toHaveCount(0);
  await scrollToSection(page, "outro", 1);
  await expect(active).toHaveCount(0);
  if (touch) await expect(cycle).toHaveText("");
});
