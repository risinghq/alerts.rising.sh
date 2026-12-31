import { api } from "./api";
import { watch } from "./watch";

export { Watch } from "./watch";

export default {
  fetch: api.fetch,
  async scheduled() {
    await watch().pass();
  },
} satisfies ExportedHandler<Env>;
