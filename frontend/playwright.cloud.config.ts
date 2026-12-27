import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: "cloud.spec.ts",
  workers: 1,
  use: {
    baseURL: "http://localhost:3000",
    channel: process.env.PW_CHANNEL || "chrome",
    trace: "off",
    screenshot: "off",
    video: "off",
    viewport: { width: 1440, height: 900 },
  },
});
