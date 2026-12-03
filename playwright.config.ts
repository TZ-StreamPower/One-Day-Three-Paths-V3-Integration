import { defineConfig } from "@playwright/test";

// Browser tests run against the dev server (port 8080), reusing it if already running.
// Set E2E_BASE_URL=http://localhost:4173 to test the production build via `npm run preview`.
// Uses the system Chrome (no browser download); override with PW_CHANNEL=msedge etc.
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  retries: 0,
  workers: 3,
  reporter: [["list"]],
  use: {
    baseURL: process.env["E2E_BASE_URL"] ?? "http://localhost:8080",
    channel: process.env["PW_CHANNEL"] ?? "chrome",
    launchOptions: { args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--autoplay-policy=no-user-gesture-required"] },
    viewport: { width: 393, height: 852 },
    hasTouch: true,
  },
  ...(process.env["E2E_BASE_URL"]
    ? {}
    : { webServer: { command: "npm run dev", url: "http://localhost:8080", reuseExistingServer: true, timeout: 120_000 } }),
});
