import { expect, test } from "@playwright/test";

import { projects } from "@/config/projects";
import { particleVisualConfig } from "@/config/visual";

import {
  openPortfolio,
  scrollToSection,
  expectActiveParticleObstacle,
  expectNoHorizontalOverflow,
} from "./helpers";

test("supports fast reverse traversal after Skills", async ({ page }) => {
  // The full round trip waits for two scene transitions per project plus Skills.
  // Allow for software rendering while keeping each obstacle check bounded.
  test.slow();
  await openPortfolio(page);

  for (const project of projects) {
    await scrollToSection(page, project.slug);
    await expect(
      page.locator(`#${project.slug} .project-float-stage`),
    ).toBeInViewport();
    await expectActiveParticleObstacle(page, project.slug);
  }

  await scrollToSection(page, "skills-stage", 0.7);

  for (const project of [...projects].reverse()) {
    await scrollToSection(page, project.slug);
    await expect(
      page.locator(`#${project.slug} .project-float-stage`),
    ).toBeInViewport();
    await expectActiveParticleObstacle(page, project.slug);
  }
});

test("registers all three floating cards as particle obstacles", async ({
  page,
}) => {
  await openPortfolio(page);
  const project = projects[0];
  await scrollToSection(page, project.slug);

  await expect
    .poll(
      () =>
        page.evaluate((projectSlug) => {
          const ids = window.__portfolioSceneDiagnostics?.obstacleIds ?? [];
          return ids.filter((id) => id.startsWith(`${projectSlug}:`)).sort();
        }, project.slug),
      { timeout: 2_500 },
    )
    .toEqual([
      `${project.slug}:actions`,
      `${project.slug}:copy`,
      `${project.slug}:media`,
    ]);
});

test("loads and traverses without unexplained browser errors", async ({
  page,
}) => {
  const problems: string[] = [];

  page.on("console", (message) => {
    if (
      (message.type() === "error" || message.type() === "warning") &&
      !isExpectedDevelopmentWarning(message.text())
    ) {
      problems.push(`${message.type()}: ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));

  await openPortfolio(page, { reducedMotion: "no-preference" });
  await scrollToSection(page, "projects-stage", 0.45);
  await scrollToSection(page, projects.at(-1)!.slug);
  await scrollToSection(page, "skills-stage", 0.7);
  await scrollToSection(page, "outro", 0.78);

  await expect
    .poll(
      () =>
        page.evaluate(
          () => window.__portfolioSceneDiagnostics?.currentPhaseKey,
        ),
      { timeout: 2_500 },
    )
    .toBe("contact");

  const diagnostics = await page.evaluate(
    () => window.__portfolioSceneDiagnostics,
  );

  expect(problems).toEqual([]);
  expect(diagnostics?.frameCount).toBeGreaterThan(1);
});

test(
  "runs the GPU particle backend through project interactions",
  { tag: "@desktop" },
  async ({ page }) => {
    const problems: string[] = [];

    page.on("console", (message) => {
      if (
        (message.type() === "error" || message.type() === "warning") &&
        !isExpectedDevelopmentWarning(message.text())
      ) {
        problems.push(`${message.type()}: ${message.text()}`);
      }
    });
    page.on("pageerror", (error) =>
      problems.push(`pageerror: ${error.message}`),
    );

    await openPortfolio(page, {
      reducedMotion: "no-preference",
      particleBackend: "gpu",
    });
    await expect(page.locator(".scene-frame canvas")).toHaveAttribute(
      "data-particle-backend",
      "gpu",
    );
    await scrollToSection(page, projects[0].slug, 0.5);
    await expectActiveParticleObstacle(page, projects[0].slug);
    await page.mouse.move(240, 260);
    await page.mouse.click(240, 260);
    await expect
      .poll(
        () =>
          page.evaluate(
            () => window.__portfolioSceneDiagnostics?.pressureRippleCount ?? 0,
          ),
        { timeout: 2_000 },
      )
      .toBeGreaterThan(0);
    expect(problems).toEqual([]);
  },
);

test(
  "morphs About into Projects gradually after the compact reading window clears",
  { tag: "@compact" },
  async ({ page }) => {
    await openPortfolio(page, {
      reducedMotion: "no-preference",
      particleBackend: "gpu",
    });
    const transition = await page.evaluate(() => {
      const about = document.querySelector<HTMLElement>("#about-stage")!;
      const projects = document.querySelector<HTMLElement>("#projects-stage")!;
      const aboutStart = Number(about.dataset.timelineStart);
      const aboutEnd = Number(about.dataset.timelineEnd);
      const projectsStart = Number(projects.dataset.timelineStart);
      const projectsEnd = Number(projects.dataset.timelineEnd);
      return {
        start: aboutStart + (aboutEnd - aboutStart) * 0.82,
        end: projectsStart + (projectsEnd - projectsStart) * 0.25,
      };
    });

    for (const fraction of [0.15, 0.35, 0.5, 0.65, 0.85, 0.5, 0.15]) {
      const progress =
        transition.start + (transition.end - transition.start) * fraction;
      await page.evaluate((progress) => {
        const shell = document.querySelector<HTMLElement>(".portfolio-shell")!;
        document.documentElement.style.scrollBehavior = "auto";
        window.scrollTo(
          0,
          shell.offsetTop + (shell.scrollHeight - innerHeight) * progress,
        );
      }, progress);
      const expectedMix = fraction * fraction * (3 - 2 * fraction);
      await expect
        .poll(() =>
          page.evaluate((expectedMix) => {
            const scene = window.__portfolioSceneDiagnostics;
            return (
              scene?.currentPhaseKey === "about-title" &&
              scene.nextPhaseKey === "projects-hero" &&
              Math.abs(scene.mix - expectedMix) < 0.02
            );
          }, expectedMix),
        )
        .toBe(true);
      const copyOpacity = await page
        .locator(".content-stage-overlay__copy p")
        .evaluateAll((paragraphs) =>
          Math.max(
            ...paragraphs.map((paragraph) =>
              Number(getComputedStyle(paragraph).opacity),
            ),
          ),
        );
      expect(copyOpacity).toBeLessThan(0.01);
    }
  },
);

test(
  "reframes the scene after live resize and orientation changes",
  { tag: "@mobile" },
  async ({ page }) => {
    await openPortfolio(page);

    const initialFrameCount = await page.evaluate(
      () => window.__portfolioSceneDiagnostics?.frameCount ?? 0,
    );
    await page.setViewportSize({ width: 844, height: 390 });
    await scrollToSection(page, projects[0].slug);
    await expectNoHorizontalOverflow(page);
    await expectActiveParticleObstacle(page, projects[0].slug);
    await expect
      .poll(
        () =>
          page.evaluate(
            () => window.__portfolioSceneDiagnostics?.frameCount ?? 0,
          ),
        { timeout: 2_000 },
      )
      .toBeGreaterThan(initialFrameCount);

    await page.setViewportSize({ width: 390, height: 844 });
    await scrollToSection(page, "about-stage", 0.3);
    await expectNoHorizontalOverflow(page);
  },
);

test("gates hover to fine pointers and supports pressure ripples", async ({
  page,
}, testInfo) => {
  await openPortfolio(page, { reducedMotion: "no-preference" });

  if (testInfo.project.name === "mobile") {
    await page.locator("body").dispatchEvent("pointermove", {
      pointerType: "touch",
      clientX: 180,
      clientY: 320,
    });
    await page.waitForTimeout(180);

    const pointerPresence = await page.evaluate(
      () => window.__portfolioSceneDiagnostics?.pointerPresence ?? -1,
    );
    expect(pointerPresence).toBe(0);

    await page.touchscreen.tap(180, 320);
    await expect
      .poll(
        () =>
          page.evaluate(
            () => window.__portfolioSceneDiagnostics?.pressureRippleCount ?? 0,
          ),
        { timeout: 2_000 },
      )
      .toBeGreaterThan(0);
    return;
  }

  await page.mouse.move(240, 260);
  await expect
    .poll(
      () =>
        page.evaluate(
          () => window.__portfolioSceneDiagnostics?.pointerPresence ?? 0,
        ),
      { timeout: 2_000 },
    )
    .toBeGreaterThan(0.2);

  await page.mouse.click(240, 260);
  await expect
    .poll(
      () =>
        page.evaluate(
          () => window.__portfolioSceneDiagnostics?.pressureRippleCount ?? 0,
        ),
      { timeout: 2_000 },
    )
    .toBeGreaterThan(0);
});

function isExpectedDevelopmentWarning(message: string) {
  return (
    (message.includes("GL Driver Message") &&
      message.includes("GPU stall due to ReadPixels")) ||
    (message.includes("was detected as the Largest Contentful Paint") &&
      message.includes("/projects/") &&
      message.includes('loading="eager"'))
  );
}

test(
  "draws the same interactive particle scene when WebGL is unavailable",
  { tag: "@desktop" },
  async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
        value(this: HTMLCanvasElement, type: string, options: unknown) {
          return type.startsWith("webgl")
            ? null
            : Reflect.apply(original, this, [type, options]);
        },
      });
    });
    await openPortfolio(page, { reducedMotion: "no-preference" });
    const scene = page.locator(".scene-frame canvas");
    await expect(scene).toHaveAttribute("data-particle-backend", "canvas2d");
    const readPixels = () =>
      scene.evaluate((canvas: HTMLCanvasElement) => {
        const pixels = canvas
          .getContext("2d")!
          .getImageData(0, 0, canvas.width, canvas.height).data;
        let count = 0;
        for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 0) count++;
        return count;
      });
    const portrait = await readPixels();
    expect(portrait).toBeGreaterThan(500);
    await scrollToSection(page, projects[0].slug);
    await expectActiveParticleObstacle(page, projects[0].slug);
    const field = await readPixels();
    expect(field).toBeGreaterThan(500);
    expect(field).not.toEqual(portrait);
    expect(errors).toEqual([]);
  },
);

test(
  "the CPU renderer keeps responding when WebGL compute is disabled",
  { tag: "@mobile" },
  async ({ page }) => {
    await openPortfolio(page, {
      reducedMotion: "no-preference",
      particleBackend: "cpu",
    });
    const canvas = page.locator(".scene-frame canvas");
    await expect(canvas).toHaveAttribute("data-particle-backend", "cpu");
    await scrollToSection(page, projects[0].slug);
    await expectActiveParticleObstacle(page, projects[0].slug);
    const count = Number(await canvas.getAttribute("data-particle-count"));
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThanOrEqual(
      particleVisualConfig.density.maxTouchCpuPoints,
    );
    const initial = await page.evaluate(
      () => window.__portfolioSceneDiagnostics!.frameCount,
    );
    await page.touchscreen.tap(100, 110);
    await expect
      .poll(() =>
        page.evaluate(() => window.__portfolioSceneDiagnostics!.frameCount),
      )
      .toBeGreaterThan(initial);
    await expect
      .poll(() =>
        page.evaluate(
          () => window.__portfolioSceneDiagnostics!.pressureRippleCount,
        ),
      )
      .toBeGreaterThan(0);
  },
);
