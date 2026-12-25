import { defineConfig } from "@playwright/test";
const server = (port: number, env: Record<string, string>) => ({ command: `npx next start -p ${port} -H localhost`, url: `http://localhost:${port}/login`, reuseExistingServer: false, env: { VYORA_DATA_DIR: "memory", VYORA_INSECURE_COOKIE: "1", DATABASE_URL: "", GROQ_API_KEY: "", ...env } });
export default defineConfig({
  testDir: "e2e", timeout: 45_000, fullyParallel: true, workers: 3, reporter: "line",
  // Uses the Chrome already on this computer, so nothing extra is downloaded.
  use: { channel: "chrome", baseURL: "http://localhost:3210", permissions: ["microphone"], launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } },
  webServer: [
    server(3210, {}),
    server(3211, { GROQ_API_KEY: "test-key", GROQ_BASE_URL: "http://127.0.0.1:3212/openai/v1" }),
    { command: "node e2e/fake-ai.mjs", port: 3212, reuseExistingServer: false },
  ],
});
