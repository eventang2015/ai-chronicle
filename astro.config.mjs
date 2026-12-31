import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import mdx from "@astrojs/mdx";
export default defineConfig({
  integrations: [react(), mdx()],
  devToolbar: { enabled: false },
  server: { port: 4321, host: "127.0.0.1" },
});
