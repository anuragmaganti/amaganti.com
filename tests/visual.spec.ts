import { expect, test } from "@playwright/test";

import {
  openPortfolio,
  projectSamples,
  scrollToSection,
  stableCheckpoints,
  type PortfolioTheme,
} from "./helpers";

const themes: readonly PortfolioTheme[] = ["dark", "light"];
const responsiveCheckpointIds = new Set([
  "about-stage",
  ...projectSamples.map(({ slug }) => slug),
  "media-shelves-stage",
  "outro",
]);

for (const theme of themes) {
  test(`captures the portfolio in ${theme} mode`, async ({
    page,
  }, testInfo) => {
    const desktop = testInfo.project.name === "desktop";
    await openPortfolio(page, { theme, particleBackend: "gpu" });

    for (const { id, progress } of stableCheckpoints) {
      if (!desktop && !responsiveCheckpointIds.has(id)) continue;
      await scrollToSection(
        page,
        id,
        !desktop && id === "outro" ? 1 : progress,
      );
      await expect(page).toHaveScreenshot(`${id}-${theme}.png`, {
        animations: "disabled",
        caret: "hide",
        maxDiffPixelRatio: 0.015,
      });
    }
  });
}
