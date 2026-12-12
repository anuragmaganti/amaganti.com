import { expect, test } from "@playwright/test";

import { mediaShelves } from "@/config/media-shelves";

import {
  openPortfolio,
  scrollToSection,
  expectNoHorizontalOverflow,
} from "./helpers";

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
    await expect(shelfElement.locator(".media-shelf__caption")).toHaveCount(0);
    await expect(shelfElement.getByRole("button")).toHaveCount(native ? 0 : 2);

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
