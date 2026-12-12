import { defineConfig } from "@playwright/test";

// These tests exercise the engine and assets in Node, without starting Next.js.
export default defineConfig({
  testDir: ".",
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? "github" : "list",
  workers: 2,
});
