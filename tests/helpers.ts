import { expect, type Page } from "@playwright/test";

import { projects, type ProjectEntry } from "@/config/projects";
import {
  particleVisualConfig,
  themeConfig,
  type PortfolioTheme,
} from "@/config/visual";

export type { PortfolioTheme } from "@/config/visual";

// Keep a sample of each action layout even if the projects are reordered.
export const projectSamples: readonly ProjectEntry[] = projects.filter(
  (project, index) =>
    projects.findIndex((other) => "href" in other === "href" in project) ===
    index,
);

export const stableCheckpoints = [
  { id: "intro", progress: 0 },
  { id: "about-stage", progress: 0.3 },
  { id: "projects-stage", progress: 0.45 },
  ...projectSamples.map(({ slug }) => ({ id: slug, progress: 0 })),
  { id: "skills-stage", progress: 0.42 },
  { id: "media-shelves-stage", progress: 0 },
  { id: "outro", progress: 0.78 },
] as const;

export async function openPortfolio(
  page: Page,
  options: {
    particleBackend?: "auto" | "cpu" | "gpu";
    reducedMotion?: "no-preference" | "reduce";
    theme?: PortfolioTheme;
  } = {},
) {
  const theme = options.theme ?? "dark";

  await page.emulateMedia({
    colorScheme: theme,
    reducedMotion: options.reducedMotion ?? "reduce",
  });
  await page.addInitScript(
    ({ initialTheme, particleBackend, storageKey }) => {
      window.localStorage.setItem(storageKey, initialTheme);
      window.__portfolioParticleBackendPreference = particleBackend;
    },
    {
      initialTheme: theme,
      particleBackend: options.particleBackend ?? "auto",
      storageKey: themeConfig.storageKey,
    },
  );

  const pointCloudResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith(particleVisualConfig.headAsset.path) &&
      response.ok(),
  );

  await page.goto("/");
  await pointCloudResponse;
  await page.waitForFunction(() => document.fonts.status === "loaded");
  await page.waitForFunction(() =>
    Array.from(document.images).every(
      (image) => image.loading === "lazy" || image.complete,
    ),
  );
  await expect(page.locator(".scene-frame canvas")).toBeVisible();
  await page.waitForFunction(
    () => (window.__portfolioSceneDiagnostics?.frameCount ?? 0) > 0,
  );
}

export async function scrollToSection(
  page: Page,
  sectionId: string,
  localProgress = 0,
) {
  const targetScroll = await page
    .locator(`[data-portfolio-section-id="${sectionId}"]`)
    .evaluate((element, requestedProgress) => {
      const section = element as HTMLElement;
      const rect = section.getBoundingClientRect();
      const sectionTop = rect.top + window.scrollY;
      const travel = Math.max(rect.height - window.innerHeight, 0);
      const progress = Math.max(0, Math.min(1, requestedProgress));
      const target = sectionTop + travel * progress;

      document.documentElement.style.scrollBehavior = "auto";
      window.scrollTo(0, target);
      return target;
    }, localProgress);

  await page.waitForFunction(
    (target) => Math.abs(window.scrollY - target) < 2,
    targetScroll,
  );
  const sectionImages = page.locator(
    `[data-portfolio-section-id="${sectionId}"] img`,
  );
  if (await sectionImages.count()) {
    await expect
      .poll(() =>
        sectionImages.evaluateAll((images) =>
          images
            .filter((image) => {
              const rect = image.getBoundingClientRect();
              // A lazy cover outside its rail can still fall inside the page margins.
              const rail = image
                .closest(".media-shelf__viewport")
                ?.getBoundingClientRect();
              if (
                rail &&
                (rect.right <= rail.left || rect.left >= rail.right)
              ) {
                return false;
              }

              return (
                rect.right > 0 &&
                rect.left < window.innerWidth &&
                rect.bottom > 0 &&
                rect.top < window.innerHeight
              );
            })
            .every(
              (image) =>
                (image as HTMLImageElement).complete &&
                (image as HTMLImageElement).naturalWidth > 0,
            ),
        ),
      )
      .toBe(true);
  }

  // The DOM scroll is immediate, but the scene follows it with a spring.
  await page.waitForFunction(() => {
    const scene = window.__portfolioSceneDiagnostics;
    const shell = document.querySelector<HTMLElement>(".portfolio-shell");
    if (!scene || !shell) return false;
    const travel = Math.max(shell.scrollHeight - window.innerHeight, 1);
    return (
      Math.abs(scene.progress * travel + shell.getBoundingClientRect().top) < 2
    );
  });
}

export async function expectNoHorizontalOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));

  expect(dimensions.scrollWidth).toBeLessThanOrEqual(
    dimensions.clientWidth + 1,
  );
}

export async function expectActiveParticleObstacle(page: Page, id: string) {
  await expect
    .poll(
      () =>
        page.evaluate((obstacleId) => {
          const diagnostics = window.__portfolioSceneDiagnostics;
          const obstacleIndex =
            diagnostics?.obstacleIds.findIndex(
              (id) => id === obstacleId || id.startsWith(`${obstacleId}:`),
            ) ?? -1;

          if (!diagnostics || obstacleIndex < 0) {
            return 0;
          }

          return Math.min(
            diagnostics.obstacleFlow,
            diagnostics.obstacleStrengths[obstacleIndex] ?? 0,
          );
        }, id),
      { timeout: 2_500 },
    )
    .toBeGreaterThan(0.25);
}
