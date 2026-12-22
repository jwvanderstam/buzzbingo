import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: await readD1Migrations("./migrations"),
          ADMIN_TOKEN: "test-admin-token-0123456789",
          SESSION_SECRET: "test-session-secret-0123456789",
        },
      },
    })),
  ],
  test: {
    setupFiles: ["./test/setup.ts"],
    // The brute-force tests send hundreds of parallel requests, which took 4.5 s on a slow CI runner.
    testTimeout: 30_000,
  },
});
