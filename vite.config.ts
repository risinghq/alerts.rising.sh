import path from "node:path";

import { cloudflare } from "@cloudflare/vite-plugin";
import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vite";

const here = (file: string) => path.join(import.meta.dirname, file);

/** The tests build the same Worker, so they take this plugin too. */
export const page = () =>
  solid({
    start: {
      app: here("src/page/app.tsx"),
      document: here("src/page/document.tsx"),
      devtools: false,
      // The page leaves whole, so that one copy can be shared and a crawler reads all of it.
      renderMode: "async",
    },
    ssr: true,
    serverFunctions: { devMiddleware: false },
  });

export default defineConfig({
  plugins: [cloudflare({ viteEnvironment: { name: "ssr" } }), page()],
  resolve: { dedupe: ["solid-js", "@solidjs/web"] },
  // The dependency scan cannot follow Solid's virtual modules, and a dependency
  // found on the first request reloads the Worker while it renders.
  environments: {
    ssr: {
      optimizeDeps: {
        entries: ["src/index.ts", "src/page/**/*.{ts,tsx}"],
        include: ["@solidjs/web/storage", "@solidjs/web/server-functions"],
      },
    },
  },
  // Browsers with light-dark(), so that the styles ship as written.
  build: { cssTarget: ["chrome123", "firefox120", "safari17.5"] },
});
