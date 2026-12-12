import { expect, type Page } from "@playwright/test";

import { openPortfolio, scrollToSection } from "./helpers";

export async function openBookShelf(
  page: Page,
  reducedMotion: "no-preference" | "reduce" = "reduce",
) {
  await openPortfolio(page, { reducedMotion });
  await scrollToSection(page, "media-shelves-stage");

  const shelf = page.locator('[data-media-shelf="books"]');
  const viewport = shelf.locator(".media-shelf__viewport");
  const track = viewport.locator(
    '.media-shelf__track:not([aria-hidden="true"])',
  );
  const box = await viewport.boundingBox();

  expect(box).not.toBeNull();
  if (!box) {
    throw new Error("Books shelf viewport is not measurable");
  }

  return { box, shelf, track, viewport };
}
