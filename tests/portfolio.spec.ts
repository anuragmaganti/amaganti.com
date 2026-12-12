import { expect, test } from "@playwright/test";

import { projects, type ProjectEntry } from "@/config/projects";
import { portfolioSections } from "@/config/sections";
import { outroLinks } from "@/config/site";
import { themeConfig } from "@/config/visual";

import { openPortfolio, scrollToSection } from "./helpers";

test("renders the registry in one accessible DOM order", async ({ page }) => {
  await openPortfolio(page);

  const renderedOrder = await page
    .locator("[data-portfolio-section-id]")
    .evaluateAll((elements) =>
      elements.map((element) =>
        element.getAttribute("data-portfolio-section-id"),
      ),
    );

  expect(renderedOrder).toEqual(portfolioSections.map((section) => section.id));
  await expect(page.locator("main#main-content")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
});

test("uses the configured default and persists explicit themes", async ({
  page,
}) => {
  const oppositeTheme = {
    dark: "light",
    light: "dark",
  } as const;
  const persistedTheme = oppositeTheme[themeConfig.defaultTheme];

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.evaluate(
    (storageKey) => window.localStorage.removeItem(storageKey),
    themeConfig.storageKey,
  );
  await page.reload();

  await expect(page.locator("html")).toHaveAttribute(
    "data-theme",
    themeConfig.defaultTheme,
  );
  await page.getByRole("button", { name: "Toggle color theme" }).click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-theme",
    persistedTheme,
  );
  await expect
    .poll(() =>
      page.evaluate(
        (storageKey) => localStorage.getItem(storageKey),
        themeConfig.storageKey,
      ),
    )
    .toBe(persistedTheme);

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute(
    "data-theme",
    persistedTheme,
  );

  await page.getByRole("button", { name: "Toggle color theme" }).click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-theme",
    themeConfig.defaultTheme,
  );
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute(
    "data-theme",
    themeConfig.defaultTheme,
  );
});

test("keeps project and contact destinations explicit", async ({ page }) => {
  const requested = new Set<string>();
  page.on("request", (request) => {
    if (request.resourceType() === "image") {
      requested.add(new URL(request.url()).pathname);
    }
  });
  await openPortfolio(page);

  for (const project of projects as readonly ProjectEntry[]) {
    const card = page.locator(`#${project.slug}`);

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

    if (project.video) {
      const video = card.getByLabel(project.video.label);
      const poster = project.video.posterSrc.src;

      await expect(video).toHaveAttribute("controls", "");
      await expect(video).toHaveAttribute("playsinline", "");
      await expect(video).toHaveAttribute("preload", "none");
      expect(requested.has(poster)).toBe(false);
      await expect(video.locator("source")).toHaveAttribute(
        "src",
        project.video.src,
      );
      await expect(video).not.toHaveAttribute("autoplay", "");

      await scrollToSection(page, project.slug);
      await expect(video).toHaveAttribute("poster", poster);
      await expect.poll(() => requested.has(poster)).toBe(true);
      await expect(video).toHaveAttribute("preload", "metadata");
    } else {
      await expect(card.locator("img")).toHaveAttribute("loading", "lazy");
    }
  }

  await scrollToSection(page, "outro", 0.9);
  for (const link of outroLinks) {
    await expect(page.getByRole("link", { name: link.label })).toHaveAttribute(
      "href",
      link.href,
    );
  }
});

test("keeps controls keyboard reachable and visibly focused", async ({
  page,
}) => {
  await openPortfolio(page);

  await page.keyboard.press("Tab");
  const themeToggle = page.getByRole("button", { name: "Toggle color theme" });
  await expect(themeToggle).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  await scrollToSection(page, projects[0].slug);
  for (const link of await page
    .locator(`#${projects[0].slug} .project-action`)
    .all()) {
    await link.focus();
    await expect(link).toBeFocused();
    await expect
      .poll(() =>
        link.evaluate((element) => getComputedStyle(element).outlineWidth),
      )
      .not.toBe("0px");
  }

  await scrollToSection(page, "outro", 0.9);
  for (const link of await page.locator(".outro-contact-label").all()) {
    await expect(link).toBeVisible();
    await link.focus();
    await expect(link).toBeFocused();
  }
});

test("honors reduced motion without removing content", async ({ page }) => {
  await openPortfolio(page, { reducedMotion: "reduce" });

  const motionStyles = await page.evaluate(() => ({
    actionTransition: getComputedStyle(
      document.querySelector(".project-action")!,
    ).transitionDuration,
    scrollBehavior: getComputedStyle(document.documentElement).scrollBehavior,
    scrollSnapType: getComputedStyle(document.documentElement).scrollSnapType,
  }));

  expect(motionStyles.actionTransition).toBe("0s");
  expect(motionStyles.scrollBehavior).toBe("auto");
  expect(motionStyles.scrollSnapType).toBe("none");
  await expect(page.getByRole("heading", { name: "About Me" })).toBeAttached();
  await expect(page.getByRole("heading", { name: "Projects" })).toBeAttached();
  await expect(page.getByRole("heading", { name: "Skills" })).toBeAttached();
});
