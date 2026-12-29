import { expect, test } from "@playwright/test";
import sharp from "sharp";

import {
  chapterSpan,
  contentSectionsById,
  storyStart,
} from "@/config/content-sections";
import { projects, type ProjectEntry } from "@/config/projects";
import { outroLinks, siteConfig } from "@/config/site";
import { particleVisualConfig, themeConfig } from "@/config/visual";

import { openPortfolio, scrollToSection } from "./helpers";

const toggle = { name: "Toggle color theme" };

test.describe("prerendered page", () => {
  test.use({ javaScriptEnabled: false });

  test("includes project links and disables the theme toggle before hydration", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(siteConfig.tabTitle);
    await expect(page.getByRole("button", toggle)).toBeDisabled();
    for (const project of projects as readonly ProjectEntry[]) {
      const card = page.locator("#" + project.slug);
      await expect(
        card.getByRole("heading", { name: project.title }),
      ).toBeAttached();
      if (project.href && project.linkLabel) {
        await expect(
          card.getByRole("link", { name: project.linkLabel }),
        ).toHaveAttribute("href", project.href);
      }
      if (project.githubHref) {
        await expect(
          card.getByRole("link", { name: "View Source" }),
        ).toHaveAttribute("href", project.githubHref);
      }
    }
  });
});

test("persists both theme choices through reloads with mouse and keyboard", async ({
  page,
}) => {
  const { defaultTheme, storageKey } = themeConfig;
  const opposite = defaultTheme === "light" ? "dark" : "light";
  const root = page.locator("html");
  const button = page.getByRole("button", toggle);
  async function expectSavedTheme(theme: string) {
    await expect(root).toHaveAttribute("data-theme", theme);
    expect(
      await page.evaluate((key) => localStorage.getItem(key), storageKey),
    ).toBe(theme);
    await page.reload();
    await expect(button).toBeEnabled();
    await expect(root).toHaveAttribute("data-theme", theme);
  }

  await page.goto("/");
  await expect(root).toHaveAttribute("data-theme", defaultTheme);
  await button.click();
  await expectSavedTheme(opposite);
  await page.keyboard.press("Tab");
  await expect(button).toBeFocused();
  await page.keyboard.press("Enter");
  await expectSavedTheme(defaultTheme);
});

test("draws the portrait on the GPU and keeps chapter text separate in both directions", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(
    ({ storageKey }) => localStorage.setItem(storageKey, "dark"),
    themeConfig,
  );
  const scan = page.waitForResponse((response) =>
    response.url().endsWith(particleVisualConfig.headAsset.path),
  );
  await openPortfolio(page, "gpu");
  expect((await scan).ok()).toBe(true);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const canvas = page.locator(".scene-frame canvas");
  await expect(canvas).toHaveAttribute("data-particle-backend", "gpu");

  // In dark mode the right half of the intro contains just the scan.
  // Inspect painted pixels so an empty canvas can't pass by mounting.
  const { width, height } = page.viewportSize()!;
  await expect
    .poll(async () => {
      const image = await page.screenshot({
        clip: {
          x: width / 2,
          y: height * 0.1,
          width: width * 0.45,
          height: height * 0.8,
        },
      });
      const pixels = await sharp(image).greyscale().raw().toBuffer();
      return pixels.filter((value) => value > 120).length;
    })
    .toBeGreaterThan(500);

  const chapters = contentSectionsById["about-me"].paragraphs.map((_, i) => i);
  for (const i of [...chapters, ...chapters.slice(0, -1).reverse()]) {
    const section = await scrollToSection(
      page,
      "about-stage",
      storyStart + chapterSpan * (i + 0.7),
    );
    const copy = section.locator("p").nth(i);
    await expect(copy).toHaveCSS("opacity", "1");
    await expect(copy).toBeInViewport({ ratio: 1 });
    await expect(section.locator("p:visible")).toHaveCount(1);
  }
  await scrollToSection(page, "projects-stage", 0.25);
  await expect(page.locator("#about-stage p:visible")).toHaveCount(0);
  expect(await page.pageErrors()).toEqual([]);
  expect(
    (await page.consoleMessages())
      .filter((message) => message.type() === "error")
      .map((message) => message.text()),
  ).toEqual([]);
});

test("the Canvas fallback paints distinct portrait and project frames without WebGL", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, type: string, options: unknown) {
        return type.startsWith("webgl")
          ? null
          : Reflect.apply(get, this, [type, options]);
      },
    });
  });
  await openPortfolio(page);
  const canvas = page.locator(".scene-frame canvas");
  await expect(canvas).toHaveAttribute("data-particle-backend", "canvas2d");
  const painted = () =>
    canvas.evaluate((c: HTMLCanvasElement) => {
      const pixels = c
        .getContext("2d")!
        .getImageData(0, 0, c.width, c.height).data;
      let count = 0;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) count++;
      return count;
    });
  await expect.poll(painted).toBeGreaterThan(500);
  const portrait = await painted();
  await scrollToSection(page, projects[0].slug);
  await expect
    .poll(async () => Math.abs((await painted()) - portrait))
    .toBeGreaterThan(500);
  expect(await painted()).toBeGreaterThan(500);
});

test("contact links follow hover and keyboard focus and clear on reverse scroll", async ({
  page,
}) => {
  await openPortfolio(page);
  const contact = await scrollToSection(page, "outro", 1);
  const active = contact.locator("[data-sculpture]");
  for (const item of outroLinks) {
    const link = contact.getByRole("link", { name: item.label, exact: true });
    await expect(link).toHaveAttribute("href", item.href);
    await link.hover();
    await expect(active).toHaveText(item.label);
  }
  await page.mouse.move(10, 10);
  await expect(active).toHaveCount(0);
  await page.keyboard.press("Tab");
  await contact.getByRole("link").first().focus();
  await expect(active).toHaveText(outroLinks[0].label);
  await scrollToSection(page, "media-shelves-stage");
  await expect(active).toHaveCount(0);
});
