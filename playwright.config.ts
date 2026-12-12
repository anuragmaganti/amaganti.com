import { defineConfig } from "@playwright/test";

const isCI = Boolean(process.env.CI);
const baseURL = "http://127.0.0.1:3100";

export default defineConfig({
  testDir: "./tests",
  testIgnore: "**/unit/**",
  snapshotPathTemplate:
    "{testDir}/{testFilePath}-snapshots/{arg}-{projectName}{ext}",
  fullyParallel: true,
  forbidOnly: isCI,
  workers: isCI ? 2 : 3,
  reporter: isCI ? "github" : "list",
  use: {
    baseURL,
    colorScheme: "dark",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1 --port 3100",
    url: baseURL,
    timeout: 120_000,
  },
  projects: [
    {
      name: "desktop",
      grepInvert: /@mobile|@compact/,
      use: { viewport: { width: 1440, height: 900 } },
    },
    {
      name: "tablet",
      grepInvert: /@desktop|@mobile/,
      use: { viewport: { width: 768, height: 900 } },
    },
    {
      name: "mobile",
      grepInvert: /@desktop/,
      use: {
        hasTouch: true,
        isMobile: true,
        viewport: { width: 390, height: 844 },
      },
    },
  ],
});
