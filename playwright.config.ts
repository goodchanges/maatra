import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3183";

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.pw.ts",
  timeout: 60_000,
  workers: 2,
  use: { baseURL, hasTouch: true },
  projects: [
    { name: "phone", use: { viewport: { width: 360, height: 740 } } },
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: "npm run start -- --hostname 127.0.0.1 --port 3183",
    url: baseURL,
    // Browser tests always use a stand-in, even if a local key is configured.
    env: { RETELL: "off", SARVAM_API_KEY: "" },
  },
});
