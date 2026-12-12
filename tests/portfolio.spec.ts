import { expect, test, type Page } from "@playwright/test";

import { mediaShelves } from "../config/media-shelves";
import { projects, type ProjectEntry } from "../config/projects";
import { portfolioSections } from "../config/sections";
import { outroLinks } from "../config/site";
import { themeConfig } from "../config/visual";
import {
  expectActiveParticleObstacle,
  expectNoHorizontalOverflow,
  openPortfolio,
  projectSamples,
  scrollToSection,
} from "./helpers";

async function openBookShelf(
  page: Page,
  reducedMotion: "no-preference" | "reduce" = "reduce",
) {
  await openPortfolio(page, { reducedMotion });
  await scrollToSection(page, "media-shelves-stage");

  const shelf = page.locator('[data-media-shelf="books"]');
  const viewport = shelf.locator(".media-shelf__viewport");
  const track = viewport.locator('.media-shelf__track:not([aria-hidden="true"])');
  const box = await viewport.boundingBox();

  expect(box).not.toBeNull();
  if (!box) {
    throw new Error("Books shelf viewport is not measurable");
  }

  return { box, shelf, track, viewport };
}

test.describe("portfolio behavior contract", () => {
  test("renders the registry in one accessible DOM order", async ({ page }) => {
    await openPortfolio(page);

    const renderedOrder = await page
      .locator("[data-portfolio-section-id]")
      .evaluateAll((elements) =>
        elements.map((element) => element.getAttribute("data-portfolio-section-id")),
      );

    expect(renderedOrder).toEqual(portfolioSections.map((section) => section.id));
    await expect(page.locator("main#main-content")).toBeVisible();
    await expect(page.getByRole("link", { name: "Skip to content" })).toHaveCount(0);
  });

  test("renders three complete, responsive media shelves", async ({ page }) => {
    await openPortfolio(page);
    const nativeTrackWidths = () =>
      page
        .locator(".media-shelf__cycles .media-shelf__track")
        .evaluateAll((tracks) =>
          tracks.map((track) => track.getBoundingClientRect().width),
        );
    const reservedWidths = await nativeTrackWidths();
    await scrollToSection(page, "media-shelves-stage");

    const section = page.locator("#media-shelves-stage");
    const shelves = section.locator("[data-media-shelf]");
    const native =
      (await section.locator(".media-shelf__viewport--native").count()) > 0;
    if (native) expect(await nativeTrackWidths()).toEqual(reservedWidths);

    await expect(shelves).toHaveCount(mediaShelves.length);
    await expectNoHorizontalOverflow(page);

    const sectionGeometry = await section.evaluate((element) => {
      const stage = element.querySelector<HTMLElement>(".media-shelves-stage")!;
      const stageRect = stage.getBoundingClientRect();

      return {
        top: stageRect.top,
        bottom: stageRect.bottom,
        height: stageRect.height,
        viewportHeight: window.innerHeight,
      };
    });

    expect(sectionGeometry.top).toBeGreaterThanOrEqual(-1);
    expect(sectionGeometry.bottom).toBeLessThanOrEqual(
      sectionGeometry.viewportHeight + 1,
    );
    expect(
      sectionGeometry.height / sectionGeometry.viewportHeight,
    ).toBeGreaterThan(0.88);

    for (const shelf of mediaShelves) {
      const shelfElement = section.locator(`[data-media-shelf="${shelf.id}"]`);
      const viewport = shelfElement.locator(".media-shelf__viewport");
      const catalog = viewport.getByRole("list");
      await expect(catalog).toHaveCount(1);
      const items = catalog.locator(".media-shelf__item");
      const covers = items.locator(".media-shelf__cover");

      await expect(
        shelfElement.getByRole("heading", { name: shelf.label }),
      ).toBeVisible();
      await expect(items).toHaveCount(shelf.items.length);
      await expect(catalog.locator("img")).toHaveCount(shelf.items.length);
      await expect(covers).toHaveCount(shelf.items.length);
      await expect(covers.first()).toHaveAttribute("src", /^\/media-shelves\//);
      await expect(viewport).toHaveAttribute("tabindex", "0");
      await expect(shelfElement.locator(".media-shelf__caption")).toHaveCount(
        0,
      );
      await expect(shelfElement.getByRole("button")).toHaveCount(
        native ? 0 : 2,
      );

      const geometry = await shelfElement.evaluate((element) => {
        const shelfViewport = element.querySelector<HTMLElement>(
          ".media-shelf__viewport",
        )!;
        const catalog = shelfViewport.querySelector<HTMLElement>(
          '.media-shelf__track:not([aria-hidden="true"])',
        )!;
        const coverElements = Array.from(
          catalog.querySelectorAll<HTMLElement>(".media-shelf__cover"),
        );
        const trackItems = Array.from(
          catalog.querySelectorAll<HTMLElement>(".media-shelf__item"),
        );
        const measureGapSpread = (items: HTMLElement[]) => {
          const orderedItems = [...items].sort(
            (a, b) =>
              a.getBoundingClientRect().left - b.getBoundingClientRect().left,
          );
          const gaps = orderedItems
            .slice(1)
            .map((item, index) => {
              const previousRect = orderedItems[index].getBoundingClientRect();
              const itemRect = item.getBoundingClientRect();

              return itemRect.left - previousRect.right;
            })
            .filter((gap) => Math.abs(gap) < shelfViewport.clientWidth);

          return Math.max(...gaps) - Math.min(...gaps);
        };
        const shelfRect = element.getBoundingClientRect();
        const viewportRect = shelfViewport.getBoundingClientRect();
        const heading = element.querySelector("h3")!.getBoundingClientRect();
        const artwork = catalog.querySelector(".media-shelf__artwork")!;
        const surfaceRect = element
          .querySelector<HTMLElement>(".media-shelf__surface")!
          .getBoundingClientRect();
        const frontRect = element
          .querySelector<HTMLElement>(".media-shelf__front")!
          .getBoundingClientRect();
        const bottoms = coverElements.map(
          (cover) => cover.getBoundingClientRect().bottom,
        );
        const visibleCovers = Array.from(
          shelfViewport.querySelectorAll(".media-shelf__cover"),
        ).filter((cover) => {
          const coverRect = cover.getBoundingClientRect();
          const viewportRect = shelfViewport.getBoundingClientRect();

          return (
            coverRect.right > viewportRect.left &&
            coverRect.left < viewportRect.right
          );
        }).length;

        return {
          baselineSpread: Math.max(...bottoms) - Math.min(...bottoms),
          canOverflow: shelfViewport.scrollWidth > shelfViewport.clientWidth,
          coverDepthFraction:
            (Math.min(...bottoms) - surfaceRect.top) / surfaceRect.height,
          frontHeightRatio: frontRect.height / shelfRect.width,
          shelfWidthRatio: shelfRect.width / window.innerWidth,
          surfaceToFrontRatio: surfaceRect.height / frontRect.height,
          edgeDelta: Math.max(
            Math.abs(viewportRect.left - shelfRect.left),
            Math.abs(viewportRect.right - shelfRect.right),
          ),
          headingDelta: Math.abs(
            coverElements[0].getBoundingClientRect().left - heading.left,
          ),
          castsShadow: getComputedStyle(
            artwork,
            "::before",
          ).backgroundImage.includes("radial-gradient"),
          hasSoftEdgeMask:
            getComputedStyle(shelfViewport).maskImage !== "none" ||
            getComputedStyle(shelfViewport).webkitMaskImage !== "none",
          trackGapSpread: measureGapSpread(trackItems),
          visibleCovers,
        };
      });

      expect(geometry.baselineSpread).toBeLessThan(1);
      expect(geometry.canOverflow).toBe(true);
      expect(geometry.coverDepthFraction).toBeGreaterThan(0.22);
      expect(geometry.coverDepthFraction).toBeLessThan(0.28);
      expect(geometry.frontHeightRatio).toBeLessThan(0.035);
      expect(geometry.shelfWidthRatio).toBeGreaterThan(0.82);
      expect(geometry.surfaceToFrontRatio).toBeGreaterThan(0.75);
      expect(geometry.edgeDelta).toBeLessThan(1);
      expect(geometry.headingDelta).toBeLessThan(1);
      expect(geometry.castsShadow).toBe(true);
      expect(geometry.hasSoftEdgeMask).toBe(true);
      expect(geometry.trackGapSpread).toBeLessThanOrEqual(1);
      expect(geometry.visibleCovers).toBeGreaterThanOrEqual(2);
      expect(geometry.visibleCovers).toBeLessThan(shelf.items.length);
    }

    if (native) return; // Native shelves load their visible images and neighbors on demand.
    const catalogItemCount = mediaShelves.reduce(
      (total, shelf) => total + shelf.items.length,
      0,
    );

    await expect
      .poll(() =>
        page.evaluate(
          () =>
            new Set(
              performance
                .getEntriesByType("resource")
                .map((entry) => new URL(entry.name).pathname)
                .filter((pathname) => pathname.startsWith("/media-shelves/")),
            ).size,
        ),
      )
      .toBeGreaterThanOrEqual(catalogItemCount);
  });

  test("wraps a shelf seamlessly in both directions", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop");
    const { box, viewport } = await openBookShelf(page);

    const drag = async (from: number, to: number) => {
      await page.mouse.move(
        box.x + box.width * from,
        box.y + box.height * 0.45,
      );
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * to, box.y + box.height * 0.45, {
        steps: 5,
      });
      await page.mouse.up();
      await page.waitForTimeout(60);
    };
    const readLoopState = () =>
      viewport.evaluate((element) => {
        const viewportRect = element.getBoundingClientRect();
        const items = Array.from(
          element.querySelectorAll<HTMLElement>(".media-shelf__item"),
        );
        const visibleItems = items
          .map((item) => ({
            catalogIndex: Number(item.dataset.mediaItemIndex),
            rect: item.getBoundingClientRect(),
          }))
          .filter(
            ({ rect }) =>
              rect.right > viewportRect.left && rect.left < viewportRect.right,
          )
          .sort((first, second) => first.rect.left - second.rect.left);
        const consecutive = visibleItems.slice(1).every((item, index) => {
          const previous = visibleItems[index];

          return (
            item.catalogIndex === (previous.catalogIndex + 1) % items.length
          );
        });
        return {
          consecutive,
          loopedSlides: items.filter(
            (item) =>
              item.style.transform &&
              !item.style.transform.includes("translate3d(0px"),
          ).length,
          uncoveredEdge: Math.max(
            visibleItems[0].rect.left - viewportRect.left,
            viewportRect.right - visibleItems.at(-1)!.rect.right,
          ),
          visibleCount: visibleItems.length,
        };
      });

    let forwardLoopedSlides = 0;
    for (let index = 0; index < 6; index += 1) {
      await drag(0.72, 0.28);
      forwardLoopedSlides = Math.max(
        forwardLoopedSlides,
        (await readLoopState()).loopedSlides,
      );
    }
    await page.waitForTimeout(220);
    const forwardState = await readLoopState();

    let reverseLoopedSlides = 0;
    for (let index = 0; index < 6; index += 1) {
      await drag(0.28, 0.72);
      reverseLoopedSlides = Math.max(
        reverseLoopedSlides,
        (await readLoopState()).loopedSlides,
      );
    }
    await page.waitForTimeout(220);
    const reverseState = await readLoopState();

    for (const state of [forwardState, reverseState]) {
      expect(state.consecutive).toBe(true);
      expect(state.uncoveredEdge).toBeLessThan(1);
      expect(state.visibleCount).toBeGreaterThanOrEqual(2);
    }
    expect(forwardLoopedSlides).toBeGreaterThan(0);
    expect(reverseLoopedSlides).toBeGreaterThan(0);
  });

  test("continues a fast shelf drag with inertia without trapping vertical scroll", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop");
    const { box, track, viewport } = await openBookShelf(
      page,
      "no-preference",
    );

    await viewport.evaluate((element) => {
      const track = element.querySelector<HTMLElement>(
        ".media-shelf__track",
      )!;

      element.addEventListener(
        "pointerup",
        () => {
          const samples: number[] = [];
          const startedAt = performance.now();
          const sample = () => {
            samples.push(track.getBoundingClientRect().left);
            element.dataset.postReleaseSamples = JSON.stringify(samples);

            if (performance.now() - startedAt < 260) {
              window.requestAnimationFrame(sample);
            }
          };

          window.requestAnimationFrame(sample);
        },
        { once: true },
      );
    });
    const beforeDrag = (await track.boundingBox())!.x;
    await page.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.45);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.34, box.y + box.height * 0.45, {
      steps: 1,
    });
    await page.mouse.up();

    await page.waitForTimeout(320);
    const afterDrag = (await track.boundingBox())!.x;
    const postReleaseSamples = await viewport.evaluate((element) =>
      JSON.parse(element.dataset.postReleaseSamples ?? "[]") as number[],
    );
    const postReleaseDistance =
      Math.max(...postReleaseSamples) - Math.min(...postReleaseSamples);

    expect(Math.abs(afterDrag - beforeDrag)).toBeGreaterThan(20);
    expect(postReleaseSamples.length).toBeGreaterThan(2);
    expect(postReleaseDistance).toBeGreaterThan(4);

    const pageScrollBefore = await page.evaluate(() => window.scrollY);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 180);
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(pageScrollBefore + 20);
  });

  test("lets a slow shelf release coast without a low-speed dead zone", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop");
    const { box, track } = await openBookShelf(page, "no-preference");

    const startX = box.x + box.width * 0.62;
    const y = box.y + box.height * 0.45;

    await page.mouse.move(startX, y);
    await page.mouse.down();
    for (let step = 1; step <= 12; step += 1) {
      await page.waitForTimeout(70);
      await page.mouse.move(startX - step * 4, y);
    }
    await page.mouse.up();

    const releasePosition = (await track.boundingBox())!.x;
    await page.waitForTimeout(260);
    const coastPosition = (await track.boundingBox())!.x;

    expect(Math.abs(coastPosition - releasePosition)).toBeGreaterThan(1);
  });

  test("maps tiny shelf pointer and wheel deltas directly to the rail", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop");
    const { box, track } = await openBookShelf(page);

    const readTrackX = () =>
      track.evaluate((element) =>
        new DOMMatrix(getComputedStyle(element).transform).m41,
      );
    const startX = box.x + box.width * 0.6;
    const y = box.y + box.height * 0.45;

    await page.mouse.move(startX, y);
    await page.mouse.down();
    const pointerPositions: number[] = [];

    for (let step = 1; step <= 6; step += 1) {
      await page.mouse.move(startX - step * 2, y);
      pointerPositions.push(await readTrackX());
    }

    await page.mouse.up();

    for (let index = 1; index < pointerPositions.length; index += 1) {
      expect(pointerPositions[index]).toBeLessThan(
        pointerPositions[index - 1] - 1,
      );
    }

    const beforeWheel = await readTrackX();
    await page.mouse.wheel(2, 0);
    const afterWheel = await readTrackX();

    expect(afterWheel).toBeLessThan(beforeWheel - 1);
  });

  test("lifts a cover on hover and steps through the shelf in either direction", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop");
    const { shelf, track } = await openBookShelf(page, "no-preference");
    const cover = track.locator(".media-shelf__cover").nth(1);
    const caption = shelf.locator(".media-shelf__caption");
    const before = (await cover.boundingBox())!;
    await cover.hover();
    await expect(caption).toHaveText(mediaShelves[0].items[1].title);
    await expect
      .poll(async () => (await cover.boundingBox())!.y)
      .toBeLessThan(before.y - 4);
    await page.keyboard.press("Escape");
    await expect(caption).toHaveCount(0);

    const first = track.locator(".media-shelf__artwork").first();
    const start = (await first.boundingBox())!.x;
    await shelf.getByRole("button", { name: "Next books" }).click();
    await expect
      .poll(async () => Math.abs((await cover.boundingBox())!.x - start))
      .toBeLessThan(1);
    await shelf.getByRole("button", { name: "Previous books" }).click();
    await expect
      .poll(async () => Math.abs((await first.boundingBox())!.x - start))
      .toBeLessThan(1);
  });

  test("supports shelf keyboard navigation without persistent controls", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop");
    const { shelf, track, viewport } = await openBookShelf(page);
    const controls = shelf.locator(".media-shelf__controls");
    await expect(controls).toHaveCSS("opacity", "0");
    await viewport.focus();
    await expect(controls).toHaveCSS("opacity", "1");
    await page.keyboard.press("Home");
    await expect
      .poll(() =>
        viewport.evaluate((element) => {
          const viewportRect = element.getBoundingClientRect();
          const firstItem = element.querySelector<HTMLElement>(
            '[data-media-item-index="0"]',
          )!;
          const firstRect = firstItem.getBoundingClientRect();

          return (
            firstRect.right > viewportRect.left &&
            firstRect.left < viewportRect.right
          );
        }),
      )
      .toBe(true);

    const beforeArrow = (await track.boundingBox())!.x;
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(async () => Math.abs((await track.boundingBox())!.x - beforeArrow))
      .toBeGreaterThan(100);

    const finalCatalogIndex =
      mediaShelves.find((candidate) => candidate.id === "books")!.items.length -
      1;
    await page.keyboard.press("End");
    await expect
      .poll(() =>
        viewport.evaluate((element, itemIndex) => {
          const viewportRect = element.getBoundingClientRect();
          const finalItem = element.querySelector<HTMLElement>(
            `[data-media-item-index="${itemIndex}"]`,
          )!;
          const finalRect = finalItem.getBoundingClientRect();

          return (
            finalRect.right > viewportRect.left &&
            finalRect.left < viewportRect.right
          );
        }, finalCatalogIndex),
      )
      .toBe(true);
  });

  test("disables post-release shelf inertia for reduced motion", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop");
    const { box, track } = await openBookShelf(page);

    await page.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.45);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.34, box.y + box.height * 0.45, {
      steps: 3,
    });
    await page.mouse.up();

    await page.waitForTimeout(80);
    const settledPosition = (await track.boundingBox())!.x;
    await page.waitForTimeout(180);
    const stablePosition = (await track.boundingBox())!.x;

    expect(stablePosition).toBeCloseTo(settledPosition, 0);
  });

  test("taps show a title without moving the shelf or covering the next heading", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile");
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
  });

  test("keeps short landscape shelves clear of the progress meter", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile");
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
  });

  test("scrolls the native shelf with touch and leaves vertical gestures to the page", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile");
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

    await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBeGreaterThan(startScroll + 20);
    await expect(shelf.locator(".media-shelf__caption")).toHaveCount(0);
    expect((await track.boundingBox())!.x).toBeLessThan(beforeTouch - 20);
    await expect(track).toHaveCSS("transform", "none");

    const yBefore = await page.evaluate(() => scrollY);
    const vertical = await page.context().newCDPSession(page);
    try {
      await vertical.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: [{x: startX, y}]});
      for (let i = 1; i <= 6; i++) {
        await vertical.send("Input.dispatchTouchEvent", {type: "touchMove", touchPoints: [{x: startX, y: y - i * 10}]});
      }
      await vertical.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
    } finally {
      await vertical.detach();
    }
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(yBefore + 20);
  });

  for (const theme of ["dark", "light"] as const) {
    test(`keeps project cards borderless with distinct actions in ${theme} mode`, async ({
      page,
    }) => {
      await openPortfolio(page, { theme });
      for (const project of projectSamples) {
        await scrollToSection(page, project.slug);
        const arena = page.locator(`#${project.slug} .project-float-arena`);
        const links = arena.getByRole("link");
        await expect(links).toHaveCount(project.href ? 2 : 1);
        await expect(arena.locator(".project-action svg")).toHaveCount(
          project.href ? 2 : 1,
        );
        await expect(arena.locator("canvas")).toHaveCount(0);
        const panels = await arena
          .locator(".project-float-card")
          .evaluateAll((cards) =>
            cards.map((card) => getComputedStyle(card).backgroundColor),
          );
        expect(new Set(panels).size).toBe(1);
        expect(panels[0]).not.toBe("rgba(0, 0, 0, 0)");
        const outlined = await arena
          .locator(
            ".project-float-card, .project-card__media, .project-proof, .project-proofs, .project-action",
          )
          .evaluateAll((els) =>
            els
              .filter((el) => getComputedStyle(el).borderWidth !== "0px")
              .map((el) => el.className),
          );
        expect(outlined).toEqual([]);
        if (project.href) {
          const website = arena.getByRole("link", { name: project.linkLabel });
          const source = arena.getByRole("link", { name: "View Source" });
          await expect(website).not.toHaveCSS("background-color", panels[0]);
          await expect(website).not.toHaveCSS(
            "background-color",
            "rgba(0, 0, 0, 0)",
          );
          await expect(source).toHaveCSS(
            "background-color",
            "rgba(0, 0, 0, 0)",
          );
          if (await page.evaluate(() => matchMedia("(hover: hover)").matches)) {
            await source.hover();
            await expect(source).not.toHaveCSS(
              "background-color",
              "rgba(0, 0, 0, 0)",
            );
          }
        }
      }
    });
  }

  test("wraps the native shelf across both catalog boundaries with the keyboard", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile");
    const { track, viewport } = await openBookShelf(page);
    await viewport.focus();
    const atItem = (index: number) => viewport.evaluate((el, index) => {
      const catalog = el.querySelector<HTMLOListElement>('ol:not([aria-hidden])')!;
      const width = catalog.getBoundingClientRect().width;
      const target = (catalog.children[index] as HTMLElement).offsetLeft;
      return Math.abs(el.scrollLeft - width - target) < 2;
    }, index);

    const last = await track.locator("li").count() - 1;
    await page.keyboard.press("Home");
    await expect.poll(() => atItem(0)).toBe(true);
    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => atItem(last)).toBe(true);
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => atItem(0)).toBe(true);
    await page.keyboard.press("End");
    await expect.poll(() => atItem(last)).toBe(true);
  });

  test("keeps short-screen projects draggable in the page flow after resizing", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile");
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
        await expect(arena.locator(".project-float-card button")).toHaveCount(0);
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
                      boxes.slice(index + 1).every(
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
                  controls.every(({ width, height }) => Math.min(width, height) >= 44)
                );
              }),
            { message: project.slug + " at " + width },
          )
          .toBe(true);
      }
    }
  });

  test("uses the configured default and persists explicit themes", async ({ page }) => {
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

  test("runs project compositor effects only near the active stage", async ({
    page,
  }) => {
    await openPortfolio(page, { reducedMotion: "no-preference" });
    const firstProject = projects[0];
    const firstArena = page.locator(
      `#${firstProject.slug} .project-float-arena`,
    );

    await expect(firstArena).toHaveAttribute("data-active", "false");
    const actions = firstArena.locator(".project-float-card--actions");
    await expect(actions).toHaveCSS("will-change", "auto");
    await scrollToSection(page, firstProject.slug);
    await expect(firstArena).toHaveAttribute("data-active", "true");
    await expect(actions).toHaveCSS("will-change", "transform");
    await scrollToSection(page, "intro");
    await expect(actions).toHaveCSS("will-change", "auto");
  });

  test("keeps project and contact destinations explicit", async ({ page }) => {
    await openPortfolio(page);

    for (const project of projects as readonly ProjectEntry[]) {
      const card = page.locator(`#${project.slug}`);

      if (project.href && project.linkLabel) {
        await expect(card.getByRole("link", { name: project.linkLabel })).toHaveAttribute(
          "href",
          project.href,
        );
      }

      if (project.githubHref) {
        await expect(card.getByRole("link", { name: "View Source" })).toHaveAttribute(
          "href",
          project.githubHref,
        );
      }

      if (project.video) {
        const video = card.getByLabel(project.video.label);

        await expect(video).toHaveAttribute("controls", "");
        await expect(video).toHaveAttribute("playsinline", "");
        await expect(video).toHaveAttribute("preload", "none");
        await expect(video).toHaveAttribute("poster", project.video.posterSrc.src);
        await expect(video.locator("source")).toHaveAttribute(
          "src",
          project.video.src,
        );
        await expect(video).not.toHaveAttribute("autoplay", "");

        await scrollToSection(page, project.slug);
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

  test("fits every floating project card without a nested scroll trap", async ({ page }) => {
    await openPortfolio(page);

    for (const project of projects) {
      await scrollToSection(page, project.slug);
      const cards = page.locator(`#${project.slug} .project-float-card`);
      const copy = page.locator(`#${project.slug} .project-card__scroll`);
      const cardCount = await cards.count();
      const overflow = await copy.evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          overflowX: style.overflowX,
          overflowY: style.overflowY,
        };
      });

      expect(cardCount).toBe(3);
      const cardBoxes = await cards.evaluateAll((elements) =>
        elements.map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            left: rect.left,
            top: rect.top,
            right: rect.right,
            bottom: rect.bottom,
          };
        }),
      );
      const cardScales = await cards.evaluateAll((elements) =>
        elements.map((element) => {
          const matrix = new DOMMatrixReadOnly(
            getComputedStyle(element).transform,
          );
          return Math.hypot(matrix.a, matrix.b);
        }),
      );
      const expectedCardScale =
        (page.viewportSize()?.width ?? Number.POSITIVE_INFINITY) <= 700
          ? 0.9
          : 1;

      for (const box of cardBoxes) {
        expect(box.left).toBeGreaterThanOrEqual(-2);
        expect(box.top).toBeGreaterThanOrEqual(-2);
        expect(box.right).toBeLessThanOrEqual((page.viewportSize()?.width ?? 0) + 2);
        expect(box.bottom).toBeLessThanOrEqual(
          (page.viewportSize()?.height ?? 0) + 2,
        );
      }
      for (const cardScale of cardScales) {
        expect(cardScale).toBeCloseTo(expectedCardScale, 2);
      }
      expect(overflow.overflowX).not.toMatch(/auto|scroll/);
      expect(overflow.overflowY).not.toMatch(/auto|scroll/);
      await expectNoHorizontalOverflow(page);
    }
  });

  test("supports fast reverse traversal after Skills", async ({ page }) => {
    await openPortfolio(page);

    for (const project of projects) {
      await scrollToSection(page, project.slug);
      await expect(page.locator(`#${project.slug} .project-float-stage`)).toBeInViewport();
      await expectActiveParticleObstacle(page, project.slug);
    }

    await scrollToSection(page, "skills-stage", 0.7);

    for (const project of [...projects].reverse()) {
      await scrollToSection(page, project.slug);
      await expect(page.locator(`#${project.slug} .project-float-stage`)).toBeInViewport();
      await expectActiveParticleObstacle(page, project.slug);
    }
  });

  test("keeps overflowing skill labels inside the top fade mask", async (
    { page },
    testInfo,
  ) => {
    await openPortfolio(page, { theme: "light" });

    const geometry = await page.evaluate(() => {
      const rail = document.querySelector<HTMLElement>(".skills-stage__rail")!;
      const railRect = rail.getBoundingClientRect();
      const listRect = document.querySelector(".skills-stage__list")!.getBoundingClientRect();
      const style = getComputedStyle(rail);
      const maskWidth = Number.parseFloat(style.maskSize);
      const labels = Array.from(
        document.querySelectorAll<HTMLElement>(".skills-stage__item"),
      ).map((element) => {
        const range = document.createRange();

        range.selectNodeContents(element);
        return {
          label: element.textContent?.trim(),
          left: range.getBoundingClientRect().left,
          right: range.getBoundingClientRect().right,
        };
      });

      return {
        labels,
        maskRepeat: style.maskRepeat,
        maskLeft: railRect.left,
        maskRight: railRect.left + maskWidth,
        listRight: listRect.right,
      };
    });

    expect(geometry.maskRepeat).toBe("no-repeat");
    if (testInfo.project.name === "desktop") {
      expect(geometry.labels.some(({ right }) => right > geometry.listRight)).toBe(
        true,
      );
    }
    for (const label of geometry.labels) {
      expect(label.left, label.label).toBeGreaterThan(geometry.maskLeft + 1);
      expect(label.right, label.label).toBeLessThanOrEqual(
        geometry.maskRight + 1,
      );
    }
  });

  test("registers all three floating cards as particle obstacles", async ({ page }) => {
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

  test("dragging a project link with a mouse moves the card without following the link", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop");
    await openPortfolio(page);
    await scrollToSection(page, projects[0].slug);
    const card = page.locator(
      `#${projects[0].slug} .project-float-card--actions`,
    );
    const link = card.getByRole("link").first();
    await link.evaluate((a) => {
      a.addEventListener("click", (event) => {
        if (!event.defaultPrevented) a.dataset.followed = "true";
        event.preventDefault();
      });
    });
    const box = (await link.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 60, y, { steps: 5 });
    await expect(card).toHaveAttribute("data-dragging", "true");
    await page.mouse.up();
    await expect
      .poll(async () => (await link.boundingBox())!.x)
      .toBeLessThan(box.x - 40);
    expect(await link.getAttribute("data-followed")).toBeNull();
    await link.click();
    await expect(link).toHaveAttribute("data-followed", "true");
  });

  test("supports keyboard repositioning without persisting the layout", async ({
    page,
  }) => {
    await openPortfolio(page);
    const project = projects[0];
    await scrollToSection(page, project.slug);

    const mediaCard = page.locator(
      `#${project.slug} [data-floating-card-role="media"]`,
    );
    const initialX = Number(await mediaCard.getAttribute("data-physics-x"));

    await mediaCard.focus();
    await expect(mediaCard).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(async () => Number(await mediaCard.getAttribute("data-physics-x")))
      .toBeGreaterThan(initialX + 4);

    await page.reload();
    await scrollToSection(page, project.slug);
    const resetX = Number(await mediaCard.getAttribute("data-physics-x"));
    expect(resetX).toBeCloseTo(initialX, 0);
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

  test("runs the GPU particle backend through project interactions", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop");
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
            () =>
              window.__portfolioSceneDiagnostics?.pressureRippleCount ?? 0,
          ),
        { timeout: 2_000 },
      )
      .toBeGreaterThan(0);
    expect(problems).toEqual([]);
  });

  test("morphs About into Projects gradually after the compact reading window clears", async (
    { page },
    testInfo,
  ) => {
    test.skip(testInfo.project.name === "desktop");
    await openPortfolio(page, { reducedMotion: "no-preference", particleBackend: "gpu" });
    const transition = await page.evaluate(() => {
      const about = document.querySelector<HTMLElement>('#about-stage')!;
      const projects = document.querySelector<HTMLElement>('#projects-stage')!;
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
      const progress = transition.start + (transition.end - transition.start) * fraction;
      await page.evaluate((progress) => {
        const shell = document.querySelector<HTMLElement>('.portfolio-shell')!;
        document.documentElement.style.scrollBehavior = 'auto';
        window.scrollTo(0, shell.offsetTop + (shell.scrollHeight - innerHeight) * progress);
      }, progress);
      const expectedMix = fraction * fraction * (3 - 2 * fraction);
      await expect.poll(() => page.evaluate((expectedMix) => {
        const scene = window.__portfolioSceneDiagnostics;
        return scene?.currentPhaseKey === 'about-title' &&
          scene.nextPhaseKey === 'projects-hero' && Math.abs(scene.mix - expectedMix) < 0.02;
      }, expectedMix)).toBe(true);
      const copyOpacity = await page.locator('.content-stage-overlay__copy p').evaluateAll(
        (paragraphs) => Math.max(...paragraphs.map((paragraph) => Number(getComputedStyle(paragraph).opacity))),
      );
      expect(copyOpacity).toBeLessThan(0.01);
    }
  });

  test("reframes the scene after live resize and orientation changes", async (
    { page },
    testInfo,
  ) => {
    test.skip(testInfo.project.name !== "mobile");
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
    for (const link of await page.locator(`#${projects[0].slug} .project-action`).all()) {
      await link.focus();
      await expect(link).toBeFocused();
      await expect
        .poll(() => link.evaluate((element) => getComputedStyle(element).outlineWidth))
        .not.toBe("0px");
    }

    await scrollToSection(page, "outro", 0.9);
    for (const link of await page.locator(".outro-contact-label").all()) {
      await expect(link).toBeVisible();
      await link.focus();
      await expect(link).toBeFocused();
    }
  });

  test("gates hover to fine pointers and supports pressure ripples", async (
    { page },
    testInfo,
  ) => {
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
              () =>
                window.__portfolioSceneDiagnostics?.pressureRippleCount ?? 0,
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

test("touch can push a card to the wall, hold, reverse and resume scrolling", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile");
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
        type === "touchEnd" || type === "touchCancel" ? [] : [{ x, y, id: 1 }],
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
      for (let i = 1; i <= 8; i++)
        await touch("touchMove", x, y + ((end - y) * i) / 8);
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
    for (let i = 1; i <= 6; i++)
      await touch("touchMove", copy.x + 40, copy.y + 240 - i * 28);
    await touch("touchEnd");
    await expect
      .poll(() => page.evaluate(() => scrollY))
      .toBeGreaterThan(start + 40);
    await expect(arena.locator("[data-dragging]")).toHaveCount(0);
  } finally {
    await cdp.detach();
  }
});

test("keeps the current project in view through a fold and rotation", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile");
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
});

test("draws the same interactive particle scene when WebGL is unavailable", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop");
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
});

test("the theme switch leaves actions reachable and the video fills its card", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile");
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
          new KeyboardEvent("keydown", { key, shiftKey: true, bubbles: true }),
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
      return video.width >= media.width - 1 && video.height >= media.height - 1;
    }),
  ).toBe(true);
});
