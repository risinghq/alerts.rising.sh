import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

import { page } from "./vite.config";

export default defineConfig({
  plugins: [
    page(),
    cloudflareTest({
      config: "./cloudflare.config.ts",
      miniflare: {
        bindings: {
          RECIPIENT: "operator@example.org",
          TOKENS: JSON.stringify({
            bots: "bots-token",
            school: "school-token",
            ops: "ops-token",
            agents: "agents-token",
            cloudflare: "cloudflare-secret",
          }),
        },
      },
    }),
  ],
  // A test lives through hours, one pass for each minute.
  test: { include: ["test/**/*.test.ts"], testTimeout: 30_000 },
});
