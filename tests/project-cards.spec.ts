import { expect, test } from "@playwright/test";

import { projects } from "@/config/projects";

import {
  openPortfolio,
  scrollToSection,
  expectNoHorizontalOverflow,
  projectSamples,
} from "./helpers";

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
        await expect(source).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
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

test("runs project compositor effects only near the active stage", async ({
  page,
}) => {
  await openPortfolio(page, { reducedMotion: "no-preference" });
  const firstProject = projects[0];
  const firstArena = page.locator(`#${firstProject.slug} .project-float-arena`);

  await expect(firstArena).toHaveAttribute("data-active", "false");
  const actions = firstArena.locator(".project-float-card--actions");
  await expect(actions).toHaveCSS("will-change", "auto");
  await scrollToSection(page, firstProject.slug);
  await expect(firstArena).toHaveAttribute("data-active", "true");
  await expect(actions).toHaveCSS("will-change", "transform");
  await scrollToSection(page, "intro");
  await expect(actions).toHaveCSS("will-change", "auto");
});

test("fits every floating project card without a nested scroll trap", async ({
  page,
}) => {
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
      (page.viewportSize()?.width ?? Number.POSITIVE_INFINITY) <= 700 ? 0.9 : 1;

    for (const box of cardBoxes) {
      expect(box.left).toBeGreaterThanOrEqual(-2);
      expect(box.top).toBeGreaterThanOrEqual(-2);
      expect(box.right).toBeLessThanOrEqual(
        (page.viewportSize()?.width ?? 0) + 2,
      );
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

test(
  "dragging a project link with a mouse moves the card without following the link",
  { tag: "@desktop" },
  async ({ page }) => {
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
  },
);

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

test(
  "a missing video leaves its project screenshot and actions usable",
  { tag: "@desktop" },
  async ({ page }) => {
    const project = projects.find((entry) => "video" in entry)!;
    await page.route("**" + project.video.src, (route) =>
      route.fulfill({ status: 404 }),
    );
    await openPortfolio(page);
    await scrollToSection(page, project.slug);
    const stage = page.locator("#" + project.slug);
    const image = stage.getByRole("img", { name: project.imageAlt });
    await expect(image).toBeVisible();
    await expect
      .poll(() => image.evaluate((el) => (el as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
    await expect(stage.getByRole("link").first()).toBeVisible();
  },
);
