import { randomBytes } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

const port = 3100;
const baseURL = `http://localhost:${port}`;
const dataDir = "/tmp/agentic-invoice-e2e";

export default defineConfig({
  testDir: "./e2e",
  timeout: 240_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL,
    locale: "en-US",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `sh -c "rm -rf ${dataDir} && pnpm --filter @invoice/web build && pnpm --filter @invoice/web start -p ${port}"`,
    url: `${baseURL}/api/health`,
    timeout: 300_000,
    reuseExistingServer: false,
    env: {
      BETTER_AUTH_SECRET: randomBytes(32).toString("base64"),
      BETTER_AUTH_URL: baseURL,
      INVOICE_DB_PATH: `${dataDir}/app.db`,
      INVOICE_OBJECT_STORE_PATH: `${dataDir}/objects`,
    },
  },
});
