import { expect, type Locator, type Page } from "@playwright/test";

import type { SectionId } from "@/config/sections";

export async function openPortfolio(page: Page, backend?: "cpu" | "gpu") {
  if (backend) {
    await page.addInitScript((value) => {
      window.__portfolioParticleBackendPreference = value;
    }, backend);
  }
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Toggle color theme" }),
  ).toBeEnabled();
  await page.evaluate(() => document.fonts.ready);
}

// Use the section's actual scroll range. Wait for the resulting UI in the
// calling test rather than guessing how long the scroll spring will take.
export async function scrollToSection(page: Page, id: SectionId, fraction = 0) {
  const section = page.locator("#" + id);
  await section.evaluate((element, progress) => {
    const { top, height } = element.getBoundingClientRect();
    const start = top + scrollY;
    const end = Math.min(
      start + height,
      document.documentElement.scrollHeight - innerHeight,
    );
    document.documentElement.style.scrollSnapType = "none";
    window.scrollTo({
      top: start + (end - start) * progress,
      behavior: "instant",
    });
  }, fraction);
  return section;
}

export async function trackClicks(link: Locator) {
  await link.evaluate((a) => {
    a.addEventListener("click", (e) => {
      if (!e.defaultPrevented) a.dataset.followed = "true";
      e.preventDefault();
    });
  });
}
