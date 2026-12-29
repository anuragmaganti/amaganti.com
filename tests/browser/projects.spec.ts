import { expect, test } from "@playwright/test";

import { projects } from "@/config/projects";

import { openPortfolio, scrollToSection, trackClicks } from "./helpers";

test("drags a link without visiting it and still lets the next click through", async ({
  page,
}) => {
  await openPortfolio(page);
  const project = await scrollToSection(page, projects[0].slug);
  const card = project.locator('[data-floating-card-role="actions"]');
  const link = card.getByRole("link").first();
  await expect(link).toBeInViewport();
  await trackClicks(link);
  const { x, y, width, height } = (await link.boundingBox())!;
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width / 2 - 60, y + height / 2, { steps: 5 });
  await expect(card).toHaveAttribute("data-dragging", "true");
  await page.mouse.up();
  await expect
    .poll(async () => (await link.boundingBox())!.x)
    .toBeLessThan(x - 40);
  expect(await link.getAttribute("data-followed")).toBeNull();
  await link.click();
  await expect(link).toHaveAttribute("data-followed", "true");
});

test("project cards reactivate after scrolling back and can be moved with the keyboard", async ({
  page,
}) => {
  await openPortfolio(page);
  const previous = await scrollToSection(page, projects.at(-1)!.slug);
  const arena = previous.locator(".project-float-arena");
  await expect(arena).toHaveAttribute("data-active", "true");
  await scrollToSection(page, "skills-stage", 0.8);
  await expect(arena).toHaveAttribute("data-active", "false");
  await scrollToSection(page, projects.at(-1)!.slug);
  await expect(arena).toHaveAttribute("data-active", "true");
  const section = await scrollToSection(page, projects[0].slug);
  const card = section.locator('[data-floating-card-role="media"]');
  await expect(card).toBeInViewport();
  await card.focus();
  const left = async () => (await card.boundingBox())!.x;
  const before = await left();
  await page.keyboard.press("ArrowRight");
  await expect.poll(left).toBeGreaterThan(before + 4);
  const link = section.getByRole("link").first();
  await link.focus();
  await expect(link).toBeFocused();
  await expect(link).not.toHaveCSS("outline-width", "0px");
});

test("defers the project video and falls back to an image if loading fails", async ({
  page,
}) => {
  const project = projects.find((p) => "video" in p)!;
  const requests: string[] = [];
  page.on("request", (r) => requests.push(new URL(r.url()).pathname));
  await page.route("**" + project.video.src, (route) =>
    route.fulfill({ status: 404 }),
  );
  await openPortfolio(page);
  const video = page.getByLabel(project.video.label);
  await expect(video).toHaveAttribute("preload", "none");
  await expect(video).not.toHaveAttribute("autoplay", "");
  expect(requests).not.toContain(project.video.src);
  expect(requests).not.toContain(project.video.posterSrc.src);
  const section = await scrollToSection(page, project.slug);
  const image = section.getByRole("img", { name: project.imageAlt });
  await expect(image).toBeInViewport();
  await expect
    .poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);
  expect(requests).toContain(project.video.src);
  await expect(section.getByRole("link").first()).toBeInViewport();
});
