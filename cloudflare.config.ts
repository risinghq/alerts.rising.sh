import { bindings, defineConfig, exports, triggers } from "cf/config";

import * as entrypoint from "./src/index" with { type: "cf-worker" };

const sender = "alerts@notify.rising.sh";

export default defineConfig({
  worker: {
    name: "alerts",
    compatibilityDate: "2026-12-01",
    // A probe asks an address the way a visitor does, never from one Worker to another.
    compatibilityFlags: ["global_fetch_strictly_public"],
    entrypoint,
    domains: ["alerts.rising.sh", "status.rising.sh"],
    workersDev: false,
    observability: { enabled: true, redactQueryString: true, issues: { enabled: true } },
    triggers: [triggers.scheduled({ schedule: "* * * * *" })],
    exports: { Watch: exports.durableObject({ storage: "sqlite" }) },
    env: {
      MAIL: bindings.sendEmail({ allowedSenderAddresses: [sender] }),
      SENDER: bindings.text(sender),
      RECIPIENT: bindings.secret(),
      TOKENS: bindings.secret(),
    },
  },
});
